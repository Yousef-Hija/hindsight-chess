/** Labels a move. Rules run in a fixed priority order and each leaves a trace of what it checked. */
import { BRILLIANT, byRating, EXPECTED, GREAT, LOSS, MISS, RECHECK, TRICKY } from '@/config/classification';
import type { LabelId } from '@/config/labels';
import { applyMove, capturedBy, captureValue, legalMoves, parseFen, positionKey, uciToMove, winnablePieces } from '../chess/position';
import { mateFor } from '../engine/uci';
import type { ColorChar, GameMove } from '../types';
import { expectedPoints, kFor } from './expected';
import { findSacrifice } from './sacrifice';
import type { EngineLine, PositionEval, SacrificeInfo, Score, TraceEntry, TracePart, TrapCheck } from './types';

/** Everything known about a game before labelling. */
export interface GameFacts {
  fens: readonly string[];
  moves: readonly GameMove[];
  positions: readonly PositionEval[];
  /** Positions found in the opening book. */
  theory: readonly boolean[];
  /** Name of the known opening reached at each position, when it has one. */
  openings: readonly (string | null)[];
  ratings: Record<ColorChar, number | null>;
}

/** Facts read off the board alone, which never change as evaluations deepen. */
export interface StaticFacts {
  legal: number;
  sacrifice: SacrificeInfo | null;
  /** Takes back on the square where the opponent just took. */
  recapture: boolean;
  /** Net pawns the opponent can win at once after the move. */
  hangs: number;
}

export function staticFacts(g: Pick<GameFacts, 'fens' | 'moves' | 'theory'>, index: number): StaticFacts {
  const move = g.moves[index];
  const pos = parseFen(g.fens[index]);
  const m = uciToMove(move.uci);
  const last = index > 0 ? g.moves[index - 1] : null;
  const takes = capturedBy(pos, m) !== 0;
  return {
    legal: legalMoves(pos).length,
    sacrifice: g.theory[index + 1] ? null : findSacrifice(pos, m, index > 0 ? parseFen(g.fens[index - 1]) : null, BRILLIANT.minOffer),
    recapture: takes && last !== null && last.san.includes('x') && last.uci.slice(2, 4) === move.uci.slice(2, 4) && captureValue(pos, m) >= 0,
    hangs: winnablePieces(applyMove(pos, m), 2)[0]?.gain ?? 0,
  };
}

export interface MoveFacts extends StaticFacts {
  index: number;
  color: ColorChar;
  uci: string;
  san: string;
  rating: number;
  k: number;
  theory: boolean;
  opening: string | null;
  best: EngineLine | null;
  /** Place of the move among the engine's lines, or -1 when outside them. */
  rank: number;
  /** Scores exactly level with the engine's first choice. */
  tie: boolean;
  before: number;
  after: number;
  second: number | null;
  loss: number;
  /** Moves to mate for the player: positive when mating, negative when being mated. */
  mateBefore: number | null;
  mateAfter: number | null;
  score: Score;
  /** L of the opponent's last move, and E for this player before it. */
  opponentLoss: number;
  beforeError: number | null;
  likelihood: number | null;
  /** Stands in for the likelihood when Maia did not run: a very shallow search already plays the move. */
  glance: boolean | null;
  trap: TrapCheck | null;
  /** How far the searches before and after the move disagree about it. */
  disagreement: number;
}

const DRAW: Score = { final: 0.5 };

/** The game ended here by repetition or the 50-move rule, which the engine can't see from one position. */
function endedAsDraw(fens: readonly string[], ply: number): boolean {
  if (ply !== fens.length - 1) return false;
  if (Number(fens[ply].split(' ')[4]) >= 100) return true;
  const key = positionKey(fens[ply]);
  return fens.filter((f) => positionKey(f) === key).length >= 3;
}

const same = (a: Score, b: Score): boolean => a.cp === b.cp && a.mate === b.mate && a.final === b.final;

export interface MoveExtras {
  /** Facts for the opponent's move just before. */
  previous?: Pick<MoveFacts, 'theory' | 'loss'> | null;
  likelihood?: number | null;
  glance?: boolean | null;
  trap?: TrapCheck | null;
}

export function moveFacts(g: GameFacts, index: number, fixed: StaticFacts, { previous, likelihood, glance, trap }: MoveExtras = {}): MoveFacts {
  const move = g.moves[index];
  const before = g.positions[index];
  const after = g.positions[index + 1];
  const color = g.fens[index].split(' ')[1] as ColorChar;
  const rating = g.ratings[color] ?? EXPECTED.defaultRating;
  const k = kFor(rating);
  const e = (s: Score) => expectedPoints(s, color, k);
  const best = before.lines[0] ?? null;
  const rank = before.lines.findIndex((l) => l.pv[0] === move.uci);

  const child = endedAsDraw(g.fens, index + 1) ? DRAW : after.score;
  // A move the engine also listed is compared inside that one search. Others use the search after the move.
  const listed = rank >= 0 && child.final === undefined && before.depth >= after.depth - 1;
  const played = listed ? before.lines[rank].score : child;
  const bestScore = best?.score ?? before.score;
  const eBest = Math.max(e(bestScore), rank === 0 ? e(played) : 0);
  const ePlayed = e(played);
  const others = before.lines.filter((l) => l.pv[0] !== move.uci);
  return {
    ...fixed,
    index, color, uci: move.uci, san: move.san, rating, k,
    theory: g.theory[index + 1],
    opening: g.openings[index + 1],
    best, rank,
    // Any checkmate is as good as the engine's own.
    tie: (rank > 0 && best !== null && same(best.score, before.lines[rank].score)) || (child.final !== undefined && ePlayed === 1),
    before: eBest,
    after: ePlayed,
    second: others.length ? e(others[0].score) : null,
    loss: rank === 0 && child.final === undefined ? 0 : Math.max(0, eBest - ePlayed),
    mateBefore: mateFor(bestScore, color),
    mateAfter: child.final !== undefined ? (e(child) === 1 ? 0 : null) : mateFor(child, color),
    score: child,
    opponentLoss: previous && !previous.theory ? previous.loss : 0,
    beforeError: index > 0 ? e(g.positions[index - 1].score) : null,
    likelihood: likelihood ?? null,
    glance: glance ?? null,
    trap: trap ?? null,
    disagreement: rank >= 0 && child.final === undefined ? Math.abs(e(before.lines[rank].score) - e(child)) : 0,
  };
}

// ---- rules -----------------------------------------------------------------------------------

const n = (v: number): string => String(Number(v.toFixed(3)));
const E = (v: number): string => v.toFixed(2);
const percent = (v: number): string => `${Math.round(v * 100)}%`;
const part = (text: string, ok: boolean, any?: boolean): TracePart => (any ? { text, ok, any } : { text, ok });

/** Every plain part must hold, and one of the alternatives if there are any. */
const entry = (label: LabelId, parts: TracePart[]): TraceEntry => {
  const alternatives = parts.filter((p) => p.any);
  return { label, parts, passed: parts.every((p) => p.any || p.ok) && (!alternatives.length || alternatives.some((p) => p.ok)) };
};

type Rule = (f: MoveFacts) => TraceEntry;

const book: Rule = (f) =>
  entry('book', [part(f.theory ? `The position is known theory${f.opening ? `: ${f.opening}` : ''}` : 'The position is not in the opening book', f.theory)]);

const forced: Rule = (f) => entry('forced', [part(`${f.legal} legal ${f.legal === 1 ? 'move' : 'moves'}, needs exactly 1`, f.legal === 1)]);

const netOffer = (s: SacrificeInfo): number => s.offered - s.regained;
const offerNeeded = (s: SacrificeInfo): number => (s.piece === 'queen' ? BRILLIANT.minQueenOffer : BRILLIANT.minOffer);

const brilliant: Rule = (f) => {
  const s = f.sacrifice;
  if (!s) return entry('brilliant', [part(`No piece worth ${BRILLIANT.minOffer} or more is left for the opponent to take`, false)]);
  const maxLoss = byRating(BRILLIANT.maxLoss, f.rating);
  const minAfter = byRating(BRILLIANT.minAfter, f.rating);
  const first = f.rank === 0 || f.tie;
  const maxWithout = first ? byRating(BRILLIANT.maxWithout, f.rating) : BRILLIANT.maxWithoutNear;
  const voluntary = s.offered - s.unavoidable;
  return entry('brilliant', [
    part(`Offers the ${s.piece} on ${s.square}: ${netOffer(s)} net, needs ${offerNeeded(s)}${s.regained ? ` (${s.regained} is won straight back)` : ''}`, netOffer(s) >= offerNeeded(s)),
    part(`${voluntary} of it could have been kept, needs ${BRILLIANT.minVoluntary}`, voluntary >= BRILLIANT.minVoluntary),
    part(s.fresh ? 'The offer is new' : 'The same piece was already on offer a move ago', s.fresh),
    part(`L ${n(f.loss)}, limit ${n(maxLoss)} at ${f.rating}`, f.loss <= maxLoss),
    part(`E afterwards ${E(f.after)}, needs ${E(minAfter)}`, f.after >= minAfter),
    part(f.second === null ? 'There was no other move' : `E of the best other move ${E(f.second)}, limit ${E(maxWithout)}${first ? '' : ' unless this is the best move'}`, f.second !== null && f.second <= maxWithout),
  ]);
};

/** The most obvious a Great move may be. */
const obviousLimit = (f: Pick<MoveFacts, 'san'>): number => (f.san.includes('x') ? GREAT.maxObviousCapture : GREAT.maxObvious);

const great: Rule = (f) => {
  const second = f.second ?? 1;
  const gap = f.after - second;
  const saves = second <= GREAT.losing && f.after >= GREAT.level;
  const wins = second <= GREAT.levelTop && f.after >= GREAT.winning;
  return entry('great', [
    part(f.rank === 0 || f.tie ? "It is the engine's first choice" : `L ${n(f.loss)}, limit ${n(GREAT.maxLoss)}`, f.rank === 0 || f.tie || f.loss <= GREAT.maxLoss),
    part(`Only good move: the next best is ${E(gap)} worse, needs ${E(GREAT.onlyGap)}`, gap >= GREAT.onlyGap, true),
    part(`Turns a loss into a level game: ${E(second)} to ${E(f.after)}, needs ${E(GREAT.losing)} or less to ${E(GREAT.level)} or more`, saves, true),
    part(`Turns a level game into a win: ${E(second)} to ${E(f.after)}, needs ${E(GREAT.levelTop)} or less to ${E(GREAT.winning)} or more`, wins, true),
    part(`E afterwards ${E(f.after)}, needs ${E(GREAT.minAfter)}`, f.after >= GREAT.minAfter),
    part(`E of the next best move ${E(second)}, limit ${E(GREAT.maxSecond)}`, second <= GREAT.maxSecond),
    part(f.recapture ? 'It simply takes back' : 'It is not a plain recapture', !f.recapture),
    f.likelihood === null && f.glance !== null
      ? part(f.glance ? `A depth ${TRICKY.shallowDepth} search already finds it` : `A depth ${TRICKY.shallowDepth} search prefers another move`, !f.glance)
      : part(f.likelihood === null ? 'No estimate of how obvious it was' : `${percent(f.likelihood)} of players at this level find it, limit ${percent(obviousLimit(f))}${f.san.includes('x') ? ' for a capture' : ''}`, f.likelihood === null || f.likelihood <= obviousLimit(f)),
  ]);
};

const miss: Rule = (f) => {
  const mateIn = Math.round(byRating(MISS.mateIn, f.rating));
  const punish = f.opponentLoss >= MISS.opponentError && f.loss >= MISS.minLoss && f.beforeError !== null && f.after >= f.beforeError - MISS.slack;
  const hadMate = f.mateBefore !== null && f.mateBefore > 0 && f.mateBefore <= mateIn;
  const keptMate = f.mateAfter !== null && f.mateAfter >= 0;
  const mate = hadMate && !keptMate && f.loss >= MISS.mateMinLoss && f.after >= MISS.levelFrom;
  const win = f.before >= MISS.winning && f.after >= MISS.levelFrom && f.after <= MISS.levelTo && f.hangs === 0;
  return entry('miss', [
    part(`Error not punished: the opponent had just lost ${n(f.opponentLoss)} and this gives back ${n(f.loss)}, needs ${n(MISS.opponentError)} and ${n(MISS.minLoss)}${f.beforeError === null ? '' : `, ending no worse than ${E(f.beforeError)} (E ${E(f.after)})`}`, punish, true),
    part(hadMate ? `Mate in ${f.mateBefore} was there${keptMate ? ' and is still there' : `, L ${n(f.loss)}, needs ${n(MISS.mateMinLoss)}`}` : `No forced mate within ${mateIn} moves`, mate, true),
    part(`Win let go: E ${E(f.before)} to ${E(f.after)}, needs ${E(MISS.winning)} to between ${E(MISS.levelFrom)} and ${E(MISS.levelTo)}${f.hangs ? ', but the move itself loses material' : ''}`, win, true),
  ]);
};

const tricky: Rule = (f) => {
  const inRange = f.loss >= TRICKY.minLoss && f.loss <= TRICKY.maxLoss;
  const range = part(`L ${n(f.loss)}, needs ${n(TRICKY.minLoss)} to ${n(TRICKY.maxLoss)}`, inRange);
  const t = f.trap;
  if (!t) return entry('tricky', [range, part(inRange ? 'Three or more replies hold, or no natural reply goes wrong' : 'Replies were not checked', false)]);
  const traps = t.replies.filter((r) => r.loss >= TRICKY.trapLoss);
  const worst = [...t.replies].sort((a, b) => b.loss - a.loss)[0];
  const first = t.replies.find((r) => r.first);
  return entry('tricky', [
    range,
    part(t.manyHold ? `${t.holds.length} or more replies hold, limit ${TRICKY.maxHolds}` : `${t.holds.length} ${t.holds.length === 1 ? 'reply holds' : 'replies hold'} (${t.holds.join(', ')}), limit ${TRICKY.maxHolds}`, !t.manyHold && t.holds.length <= TRICKY.maxHolds),
    part(worst ? `Natural reply ${worst.san} costs ${n(worst.loss)}, needs ${n(TRICKY.trapLoss)}` : 'No natural reply stands out', traps.length > 0),
    ...(t.fallFor === null
      ? [part(first && first.loss >= TRICKY.trapLoss ? `At first glance ${first.san} looks best, and it is a trap` : `At first glance ${first?.san ?? 'nothing'} looks best, and it is no trap`, first !== undefined && first.loss >= TRICKY.trapLoss)]
      : [
          part(`${percent(t.fallFor)} of players at that level go wrong, needs ${percent(TRICKY.minFallFor)}`, t.fallFor >= TRICKY.minFallFor),
          part(`${percent(t.holdFor ?? 0)} see a reply that holds, which must not be more than go wrong`, (t.holdFor ?? 0) <= t.fallFor),
        ]),
  ]);
};

const best: Rule = (f) =>
  entry('best', [part(f.rank === 0 ? "It is the engine's first choice" : f.tie ? "It scores the same as the engine's first choice" : f.rank > 0 ? `It is the engine's choice number ${f.rank + 1}` : "It is not among the engine's top choices", f.rank === 0 || f.tie)]);

const band = (label: LabelId, from: number, to: number): Rule => (f) =>
  entry(label, [part(to === Infinity ? `L ${n(f.loss)}, above ${n(from)}` : `L ${n(f.loss)}, needs ${n(from)} to ${n(to)}`, f.loss >= from && (f.loss <= to))]);

/** In priority order. The first rule that passes gives the label. */
export const RULES: readonly Rule[] = [
  book, forced, brilliant, great, miss, tricky, best,
  band('excellent', 0, LOSS.excellent),
  band('good', LOSS.excellent, LOSS.good),
  band('inaccuracy', LOSS.good, LOSS.inaccuracy),
  band('mistake', LOSS.inaccuracy, LOSS.mistake),
  band('blunder', LOSS.mistake, Infinity),
];

export function classify(f: MoveFacts): { label: LabelId; trace: TraceEntry[] } {
  const trace = RULES.map((rule) => rule(f));
  // The loss bands cover every value, so one rule always passes.
  return { label: trace.find((t) => t.passed)!.label, trace };
}

// ---- what deserves a second, deeper look -------------------------------------------------------

export function couldBeBrilliant(f: MoveFacts): boolean {
  const s = f.sacrifice;
  return (
    s !== null && s.fresh && netOffer(s) >= offerNeeded(s) && s.offered - s.unavoidable >= BRILLIANT.minVoluntary &&
    f.loss <= byRating(BRILLIANT.maxLoss, f.rating) + RECHECK.brilliantSlack &&
    f.after >= byRating(BRILLIANT.minAfter, f.rating) - RECHECK.brilliantSlack &&
    f.second !== null && f.second <= byRating(BRILLIANT.maxWithout, f.rating) + RECHECK.brilliantSlack
  );
}

export function couldBeGreat(f: MoveFacts): boolean {
  if (f.recapture || f.legal < 2 || f.second === null || f.loss > RECHECK.greatSlack) return false;
  // How obvious a move is does not change with depth, so a known obvious move needs no second look.
  if (f.glance || (f.likelihood !== null && f.likelihood > obviousLimit(f))) return false;
  const slack = RECHECK.greatSlack;
  return (
    f.before >= GREAT.minAfter - slack && f.second <= GREAT.maxSecond + slack &&
    (f.before - f.second >= GREAT.onlyGap - slack ||
      (f.second <= GREAT.losing + slack / 2 && f.before >= GREAT.level - slack / 2) ||
      (f.second <= GREAT.levelTop + slack / 2 && f.before >= GREAT.winning - slack / 2))
  );
}

/** Worth asking how the opponent would reply. Limits are a little wider than the rule's own. */
export const couldBeTricky = (f: MoveFacts): boolean => !f.theory && f.legal > 1 && f.loss >= TRICKY.minLoss - 0.01 && f.loss <= TRICKY.maxLoss + 0.02;

const near = (v: number, edge: number): boolean => Math.abs(v - edge) < RECHECK.nearBoundary;

export function needsRecheck(f: MoveFacts, label: LabelId): boolean {
  if (f.theory || f.legal === 1) return false;
  return (
    label === 'brilliant' || label === 'great' || label === 'tricky' || label === 'miss' || label === 'blunder' ||
    couldBeBrilliant(f) || couldBeGreat(f) || near(f.loss, LOSS.inaccuracy) || near(f.loss, LOSS.mistake) || f.disagreement >= RECHECK.disagreement
  );
}
