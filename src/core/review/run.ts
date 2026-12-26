/** Runs a whole review: evaluate every position, look again at the sharp moments, then label the moves. */
import { RECHECK, RULES_VERSION, THREAT, TRICKY } from '@/config/classification';
import { ENGINE, PACE, PRESETS } from '@/config/engine';
import type { LabelId } from '@/config/labels';
import type { DepthPreset } from '@/store/settings';
import { applyMove, nullMove, parseFen, toFen, uciToMove } from '../chess/position';
import { gameFens, sanOf } from '../chess/replay';
import type { EvalCache } from '../engine/cache';
import type { MaiaPredictor } from '../maia/predictor';
import type { OpeningBook } from '../openings/book';
import type { ColorChar, GameRecord } from '../types';
import { evaluateAll, type Searcher, type Want } from './analyze';
import { aimsInstead, classify, couldBeTricky, moveFacts, needsRecheck, staticFacts, type GameFacts, type MoveFacts, type StaticFacts } from './classify';
import { expectedPoints, kFor } from './expected';
import { detectPhases } from './phase';
import { ProgressTracker, searchCost, type ReviewProgress, type ReviewStage } from './progress';
import { isDefensive, isTactical, keyMoments, sidesOf, timePressure } from './scores';
import { isThreat, materialSwing } from './threat';
import { buildTrap, holdingReplies, naturalFromPolicy, naturalFromSearch, type NaturalReply } from './trap';
import type { GameReview, MoveReview, PositionEval, Score, ThreatInfo, TrapCheck } from './types';

export interface ReviewDeps {
  pool: Searcher;
  cache: EvalCache;
  book: OpeningBook;
  /** Null, or failing to load, switches natural replies to the shallow search. */
  maia: MaiaPredictor | null;
}

export interface ReviewOptions {
  preset: DepthPreset;
  signal?: AbortSignal;
  onProgress?: (p: ReviewProgress) => void;
  onPosition?: (index: number, e: PositionEval) => void;
  now?: () => number;
}

/**
 * Which depth each position needs. Moves inside opening theory are not judged, so positions with theory
 * on both sides only get a quick look for the graph.
 */
export function planPositions(fens: readonly string[], theory: readonly boolean[], preset: DepthPreset): Want[] {
  const { depth, capMs } = PRESETS[preset];
  return fens.map((fen, i) => {
    const from = i < fens.length - 1 && !theory[i + 1];
    const into = i > 0 && !theory[i];
    const last = i === fens.length - 1;
    return { fen, depth: from || into || last ? depth : ENGINE.bookDepth, multipv: ENGINE.multipv, capMs };
  });
}

const other = (c: ColorChar): ColorChar => (c === 'w' ? 'b' : 'w');

class ReviewRun {
  private readonly fens: string[];
  private readonly theory: boolean[];
  private readonly openings: (string | null)[];
  private readonly ratings: Record<ColorChar, number | null>;
  private positions: PositionEval[] = [];
  private statics: StaticFacts[] = [];
  private facts: MoveFacts[] = [];
  private readonly deep = new Set<number>();
  private readonly traps = new Map<number, TrapCheck>();
  private readonly natural = new Map<number, NaturalReply[]>();
  /** What the waiting side threatens in each position. Null until it was looked for. */
  private threats: Map<number, ThreatInfo> | null = null;
  private readonly tracker: ProgressTracker;
  private readonly threatWork: number;
  /** Moves judged while the first pass still runs, and the positions they send back for a second look. */
  private readonly early: MoveFacts[] = [];
  private readonly foreseen = new Set<number>();
  private maiaWorks: boolean;

  constructor(private readonly game: GameRecord, private readonly deps: ReviewDeps, private readonly options: ReviewOptions) {
    this.fens = gameFens(game);
    const entries = this.fens.map((f) => deps.book.lookup(f));
    this.theory = entries.map((e) => e?.theory ?? false);
    this.openings = entries.map((e) => (e?.opening ? `${e.opening.eco} ${e.opening.name}` : null));
    this.ratings = { w: game.white.rating, b: game.black.rating };
    this.maiaWorks = deps.maia !== null;
    this.threatWork = this.fens.length * searchCost(ENGINE.threatDepth, 1);
    this.tracker = new ProgressTracker({ replies: this.threatWork + 4 * searchCost(PRESETS[options.preset].depth, 1) }, (p) => options.onProgress?.(p), deps.pool.size, options.now);
    this.expectRechecks();
  }

  private fixed(i: number): StaticFacts {
    return (this.statics[i] ??= staticFacts({ fens: this.fens, moves: this.game.moves, theory: this.theory }, i));
  }

  /** Guesses the second pass from the moves whose positions are already known, and from the usual share for the rest. */
  private expectRechecks(done?: number): void {
    if (done !== undefined)
      for (const i of [done - 1, done, done + 1]) {
        if (this.early[i] || i < 0 || i >= this.game.moves.length || !this.positions[i] || !this.positions[i + 1] || (i > 0 && !this.positions[i - 1])) continue;
        const f = (this.early[i] = moveFacts(this.gameFacts, i, this.fixed(i), { previous: this.early[i - 1] }));
        if (needsRecheck(f, classify(f).label)) this.foreseen.add(i).add(i + 1);
      }
    const unknown = this.theory.filter((t, i) => i > 0 && !t && !this.early[i - 1]).length;
    const cost = searchCost(PRESETS[this.options.preset].recheck);
    this.tracker.expect('recheck', cost * (this.foreseen.size + PACE.recheckShare * unknown + PACE.secondRound * (this.deps.pool.size ?? 1)));
  }

  private async search(stage: ReviewStage, wants: Want[], onDone?: (i: number, e: PositionEval) => void, later = 0): Promise<PositionEval[]> {
    if (!wants.length) return [];
    const costs = wants.map((w) => searchCost(w.depth, w.multipv));
    this.tracker.begin(stage, costs, later);
    return evaluateAll(wants, this.deps, {
      signal: this.options.signal,
      onDone: (i, e, cached) => {
        onDone?.(i, e);
        this.tracker.tick(costs[i], cached);
      },
    });
  }

  private get gameFacts(): GameFacts {
    return { fens: this.fens, moves: this.game.moves, positions: this.positions, theory: this.theory, openings: this.openings, ratings: this.ratings };
  }

  private updateFacts(): void {
    const g = this.gameFacts;
    this.facts = [];
    for (let i = 0; i < this.game.moves.length; i++)
      this.facts.push(moveFacts(g, i, this.fixed(i), { previous: this.facts[i - 1], trap: this.traps.get(i), threat: this.threatAfter(i) }));
  }

  /** What a move threatens. The last one is left out, as the review has no answer to keep it with. */
  private threatAfter(i: number): ThreatInfo | null | undefined {
    return this.threats ? ((i + 1 < this.game.moves.length ? this.threats.get(i + 1) : null) ?? null) : undefined;
  }

  private labels(): LabelId[] {
    return this.facts.map((f) => classify(f).label);
  }

  /** Runs Maia, and stops asking after the first failure so a missing network can't stall a review. */
  private async policy(ply: number, rating: number) {
    if (!this.maiaWorks) return null;
    try {
      return await this.deps.maia!.predict(this.fens.slice(0, ply + 1), rating);
    } catch {
      this.maiaWorks = false;
      return null;
    }
  }

  /** What a position looks like at first glance. Stands in for Maia. */
  private shallow(fens: string[]): Promise<PositionEval[]> {
    return evaluateAll(fens.map((fen) => ({ fen, depth: TRICKY.shallowDepth, multipv: 8 })), this.deps, { signal: this.options.signal });
  }

  /** Looks at how the opponent could answer each move that cost a little. */
  private async updateTraps(): Promise<void> {
    const cfg = PRESETS[this.options.preset];
    const open: { f: MoveFacts; e: PositionEval; replies: NaturalReply[]; wants: Want[]; ucis: string[] }[] = [];
    for (const f of this.facts) {
      const e = this.positions[f.index + 1];
      if (!couldBeTricky(f) || !e.lines.length) {
        this.traps.delete(f.index);
        continue;
      }
      const side = other(f.color);
      const rating = this.ratings[side];
      const k = kFor(rating);
      const holds = holdingReplies(e, side, k);
      if (holds.manyHold) {
        this.traps.set(f.index, { holds: holds.ucis.map((u) => sanOf(e.fen, u)), manyHold: true, replies: [], fallFor: null, holdFor: null });
        continue;
      }
      let replies = this.natural.get(f.index);
      if (!replies) {
        const policy = await this.policy(f.index + 1, rating ?? 1500);
        if (policy) replies = naturalFromPolicy(e.fen, policy, f.uci);
        else replies = naturalFromSearch((await this.shallow([e.fen]))[0], side, k, f.uci);
        this.natural.set(f.index, replies);
      }
      // Replies that hold need no refutation. The rest are checked one move further on.
      const ucis = replies.map((r) => r.uci).filter((u) => !holds.ucis.includes(u));
      const depth = (this.deep.has(f.index + 1) ? cfg.recheck : cfg.depth) - 1;
      const pos = parseFen(e.fen);
      open.push({ f, e, replies, ucis, wants: ucis.map((u) => ({ fen: toFen(applyMove(pos, uciToMove(u))), depth, multipv: 1, capMs: cfg.capMs })) });
    }
    const results = await this.search('replies', open.flatMap((o) => o.wants), undefined, this.threatWork);
    let at = 0;
    for (const o of open) {
      const evals = new Map(o.ucis.map((u) => [u, results[at++]]));
      const side = other(o.f.color);
      this.traps.set(o.f.index, buildTrap(o.e, side, kFor(this.ratings[side]), o.replies, evals));
    }
  }

  /** What the waiting side threatens in some positions: let it move again and see what it wins. `score` is how things stand. */
  private async threatsIn(positions: { fen: string; score: Score }[]): Promise<(ThreatInfo | null)[]> {
    const passed = positions.map((p) => nullMove(parseFen(p.fen)));
    const wants = passed.flatMap((p): Want[] => (p ? [{ fen: toFen(p), depth: ENGINE.threatDepth, multipv: 1, capMs: 2000 }] : []));
    const evals = await this.search('replies', wants);
    let at = 0;
    return positions.map(({ fen, score }, i) => {
      if (!passed[i]) return null;
      const e = evals[at++];
      const line = e.lines[0];
      if (!line) return null;
      const side = e.fen.split(' ')[1] as ColorChar;
      const k = kFor(this.ratings[side]);
      const gain = expectedPoints(line.score, side, k) - expectedPoints(score, side, k);
      if (gain < THREAT.minGain || !isThreat(fen, line.pv, line.score)) return null;
      return { uci: line.pv[0], san: sanOf(e.fen, line.pv[0]), pv: line.pv, gain, score: line.score };
    });
  }

  private async findThreats(): Promise<void> {
    const plies = this.fens.flatMap((_, ply) => (this.theory[ply] || !this.positions[ply].lines.length ? [] : [ply]));
    const found = await this.threatsIn(plies.map((ply) => ({ fen: this.fens[ply], score: this.positions[ply].score })));
    this.threats = new Map(plies.flatMap((ply, i) => (found[i] ? [[ply, found[i]] as const] : [])));
  }

  /** The last questions about a tricky move, asked only when everything else fits: would others play it, and does the best move do the same? */
  private async finishTraps(): Promise<void> {
    const open = this.facts.filter((f) => f.best && classify(f).label === 'tricky');
    if (!open.length) return;
    const after = open.map((f) => ({ fen: toFen(applyMove(parseFen(this.fens[f.index]), uciToMove(f.best!.pv[0]))), score: f.best!.score }));
    const threats = await this.threatsIn(after);
    for (const [i, f] of open.entries()) {
      const policy = await this.policy(f.index, this.ratings[f.color] ?? 1500);
      const found = policy && (policy.find((p) => p.uci === f.uci)?.prob ?? 0);
      this.traps.set(f.index, { ...f.trap!, found, instead: aimsInstead(this.gameFacts, f, threats[i]) });
    }
  }

  async run(): Promise<GameReview> {
    const { game, options, deps } = this;
    const cfg = PRESETS[options.preset];
    this.positions = await this.search('evaluate', planPositions(this.fens, this.theory, options.preset), (i, e) => {
      this.positions[i] = e;
      this.expectRechecks(i);
      options.onPosition?.(i, e);
    });

    for (let round = 0; ; round++) {
      this.updateFacts();
      await this.updateTraps();
      this.updateFacts();
      if (round === RECHECK.rounds) break;
      const labels = this.labels();
      const again = new Set<number>();
      this.facts.forEach((f, i) => {
        if (needsRecheck(f, labels[i])) for (const ply of [i, i + 1]) if (!this.deep.has(ply) && this.positions[ply].lines.length) again.add(ply);
      });
      if (!again.size) break;
      const plies = [...again].sort((a, b) => a - b);
      const wants = plies.map((p): Want => ({ fen: this.fens[p], depth: cfg.recheck, multipv: ENGINE.multipv, capMs: cfg.recheckCapMs }));
      const later = round ? 0 : PACE.secondRound * (deps.pool.size ?? 1) * searchCost(cfg.recheck);
      const deeper = await this.search('recheck', wants, undefined, later);
      plies.forEach((p, i) => {
        this.deep.add(p);
        this.positions[p] = deeper[i];
        options.onPosition?.(p, deeper[i]);
      });
    }
    await this.findThreats();
    this.updateFacts();
    await this.finishTraps();
    this.updateFacts();
    const labels = this.labels();
    const accepted = await this.acceptedLines(labels);
    this.tracker.begin('finish', []);

    const phases = detectPhases(this.fens, this.theory);
    const moves = this.facts.map((f, i) => this.moveReview(f, labels[i], phases[i], accepted.get(i)));
    const opening = deps.book.identify(this.fens);
    return {
      gameId: game.id, rules: RULES_VERSION, preset: options.preset, depth: cfg.depth, engine: ENGINE.name, at: Date.now(), opening,
      positions: this.positions, moves,
      sides: sidesOf(game, moves),
      moments: keyMoments(moves),
    };
  }

  /** For each Brilliant move: what happens when the opponent takes the bait. */
  private async acceptedLines(labels: LabelId[]): Promise<Map<number, string[]>> {
    const cfg = PRESETS[this.options.preset];
    const at = this.facts.filter((f, i) => labels[i] === 'brilliant' && f.sacrifice).map((f) => f.index);
    const wants = at.map((i): Want => ({
      fen: toFen(applyMove(parseFen(this.fens[i + 1]), uciToMove(this.facts[i].sacrifice!.accept))), depth: cfg.depth, multipv: 1, capMs: cfg.capMs,
    }));
    const evals = await this.search('replies', wants);
    return new Map(at.map((i, j) => [i, [this.facts[i].sacrifice!.accept, ...(evals[j].lines[0]?.pv ?? [])]]));
  }

  private moveReview(f: MoveFacts, label: LabelId, phase: MoveReview['phase'], accepted?: string[]): MoveReview {
    const i = f.index;
    const before = this.positions[i];
    const after = this.positions[i + 1];
    const threat = this.threats?.get(i);
    const trap = this.traps.get(i);
    const next = this.facts[i + 1];
    const quiet = label === 'book' || label === 'forced';
    return {
      index: i, color: f.color, san: f.san, uci: f.uci, label,
      before: f.before, after: f.after, second: f.second, loss: quiet ? 0 : f.loss,
      accuracy: quiet ? 100 : f.accuracy,
      score: f.score, bestScore: f.best?.score ?? before.score,
      bestUci: f.best?.pv[0] ?? null, bestSan: f.best ? sanOf(before.fen, f.best.pv[0]) : null, bestLine: f.best?.pv ?? [],
      reply: after.lines[0]?.pv ?? [], phase,
      tactical: !f.theory && isTactical(before, f.color, f.k, materialSwing(before.fen, f.best?.pv ?? []) >= 2),
      defensive: !f.theory && isDefensive(f.before, threat !== undefined),
      timePressure: timePressure(this.game, i),
      ...(f.opening ? { opening: f.opening.slice(4) } : {}),
      ...(trap ? { trap: { ...trap, sprung: next ? next.loss >= TRICKY.trapLoss : null } } : {}),
      ...(f.sacrifice ? { sacrifice: { ...f.sacrifice, ...(accepted ? { line: accepted } : {}) } } : {}),
      ...(threat ? { threat } : {}),
    };
  }
}

export const reviewGame = (game: GameRecord, deps: ReviewDeps, options: ReviewOptions): Promise<GameReview> => new ReviewRun(game, deps, options).run();
