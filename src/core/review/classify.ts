/** Labels a move. Rules run in a fixed priority order and each leaves a trace of what it checked. */
import { BOOK, BRILLIANT, byRating, EXPECTED, GREAT, LOSS, MISS, RECHECK, TRICKY } from '@/config/classification';
import type { LabelId } from '@/config/labels';
import {
  applyMove, capturedBy, captureValue, inCheck, KING, legalMoves, parseFen, PAWN, positionKey, rankOf, toFen, typeOf, uciToMove, winnablePieces, type Move, type Position,
} from '../chess/position';
import { mateFor } from '../engine/uci';
import type { ColorChar, GameMove } from '../types';
import { expectedPoints, kFor, moveAccuracy } from './expected';
import { findSacrifice } from './sacrifice';
import { threatened } from './threat';
import type { Aim, EngineLine, PositionEval, SacrificeInfo, Score, ThreatInfo, TraceEntry, TracePart, TrapCheck } from './types';

/** Everything known about a game before labelling. */
export interface GameFacts {
  fens: readonly string[];
  moves: readonly GameMove[];
  positions: readonly PositionEval[];
  /** Positions that are opening theory. */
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
  /** A piece goes back without taking anything or giving check. */
  retreat: boolean;
  /** Net pawns the opponent can win at once after the move. */
  hangs: number;
  /** For a move that gives check: what else it attacks, in pawns. The engine can't be asked, as nobody may pass while in check. */
  checkThreat: number | null;
}

/** What a move that gives check also attacks, or null when it gives none. */
function checkThreat(pos: Position, m: Move): number | null {
  const after = applyMove(pos, m);
  return inCheck(after) ? (winnablePieces({ ...after, turn: pos.turn, ep: -1 }, 1)[0]?.gain ?? 0) : null;
}

export function staticFacts(g: Pick<GameFacts, 'fens' | 'moves' | 'theory'>, index: number): StaticFacts {
  const move = g.moves[index];
  const pos = parseFen(g.fens[index]);
  const m = uciToMove(move.uci);
  const last = index > 0 ? g.moves[index - 1] : null;
  const takes = capturedBy(pos, m) !== 0;
  const piece = typeOf(pos.board[m.from]);
  const check = checkThreat(pos, m);
  const back = pos.turn === 0 ? rankOf(m.to) < rankOf(m.from) : rankOf(m.to) > rankOf(m.from);
  return {
    legal: legalMoves(pos).length,
    sacrifice: g.theory[index + 1] ? null : findSacrifice(pos, m, index > 0 ? parseFen(g.fens[index - 1]) : null, BRILLIANT.minOffer),
    recapture: takes && last !== null && last.san.includes('x') && last.uci.slice(2, 4) === move.uci.slice(2, 4) && captureValue(pos, m) >= 0,
    retreat: back && !takes && check === null && piece !== PAWN && piece !== KING,
    hangs: winnablePieces(applyMove(pos, m), 2)[0]?.gain ?? 0,
    checkThreat: check,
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
  accuracy: number;
  /** Moves to mate for the player: positive when mating, negative when being mated. */
  mateBefore: number | null;
  mateAfter: number | null;
  score: Score;
  /** L of the opponent's last move, and E for this player before it. */
  opponentLoss: number;
  beforeError: number | null;
  trap: TrapCheck | null;
  /** What the move threatens next: mate, or pawns' worth of material. Undefined as long as nobody has looked. */
  threat: 'mate' | number | null | undefined;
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
  trap?: TrapCheck | null;
  /** The threat found after the move, or null when there was none. */
  threat?: ThreatInfo | null;
}

export function moveFacts(g: GameFacts, index: number, fixed: StaticFacts, { previous, trap, threat }: MoveExtras = {}): MoveFacts {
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
  // The first choice loses nothing: the search that chose it is taken at its word, even when the one after the move sees further.
  // Only repeating the position can cost something. Every other move is judged by the score after it.
  const first = rank === 0 && child.final === undefined;
  const played = first && before.depth >= after.depth - 1 ? before.lines[0].score : child;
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
    loss: first ? 0 : Math.max(0, eBest - ePlayed),
    accuracy: first ? 100 : moveAccuracy(bestScore, played, color),
    mateBefore: mateFor(bestScore, color),
    mateAfter: child.final !== undefined ? (e(child) === 1 ? 0 : null) : mateFor(child, color),
    score: child,
    opponentLoss: previous && !previous.theory ? previous.loss : 0,
    beforeError: index > 0 ? e(g.positions[index - 1].score) : null,
    trap: trap ?? null,
    threat: fixed.checkThreat ?? (threat && threatened(g.fens[index + 1], threat.pv, threat.score)),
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
  entry('book', [part(
    f.theory ? `The position is known theory${f.opening ? `: ${f.opening}` : ''}`
      : f.opening ? `${f.opening} has a name, but a move on the way there loses more than ${n(BOOK.maxLoss)}` : 'The position is not in the opening book', f.theory)]);

const forced: Rule = (f) => entry('forced', [part(`${f.legal} legal ${f.legal === 1 ? 'move' : 'moves'}, needs exactly 1`, f.legal === 1)]);

/** How much of what is won straight back counts against the offer. */
const regainedShare = (s: SacrificeInfo, f: Pick<MoveFacts, 'uci' | 'rating'>): number => (s.square === f.uci.slice(2, 4) ? byRating(BRILLIANT.regainedShare, f.rating) : 1);
const netOffer = (s: SacrificeInfo, f: Pick<MoveFacts, 'uci' | 'rating'>): number => s.offered - regainedShare(s, f) * s.regained;
const offerNeeded = (s: SacrificeInfo): number => (s.piece === 'queen' ? BRILLIANT.minQueenOffer : BRILLIANT.minOffer);
/** Material is given up for real: enough of it, by choice, and not already on offer a move ago. */
const givesUp = (s: SacrificeInfo | null, f: Pick<MoveFacts, 'uci' | 'rating'>): boolean =>
  s !== null && s.fresh && netOffer(s, f) >= offerNeeded(s) && s.offered - s.unavoidable >= BRILLIANT.minVoluntary;
/** E of the best other move that still leaves something to win. */
const withoutLimit = (first: boolean, rating: number): number => byRating(first ? BRILLIANT.maxWithout : BRILLIANT.maxWithoutNear, rating);

const brilliant: Rule = (f) => {
  const s = f.sacrifice;
  if (!s) return entry('brilliant', [part(`No piece worth ${BRILLIANT.minOffer} or more is left for the opponent to take`, false)]);
  const maxLoss = byRating(BRILLIANT.maxLoss, f.rating);
  const minAfter = byRating(BRILLIANT.minAfter, f.rating);
  const first = f.rank === 0 || f.tie;
  const maxWithout = withoutLimit(first, f.rating);
  const voluntary = s.offered - s.unavoidable;
  const net = netOffer(s, f);
  return entry('brilliant', [
    part(`Offers the ${s.piece} on ${s.square}: ${Number(net.toFixed(1))} net, needs ${offerNeeded(s)}${s.regained ? ` (${s.regained} is won straight back, ${percent(regainedShare(s, f))} of it counts at ${f.rating})` : ''}`, net >= offerNeeded(s)),
    part(`${voluntary} of it could have been kept, needs ${BRILLIANT.minVoluntary}`, voluntary >= BRILLIANT.minVoluntary),
    part(s.fresh ? 'The offer is new' : 'The same piece was already on offer a move ago', s.fresh),
    part(`L ${n(f.loss)}, limit ${n(maxLoss)} at ${f.rating}`, f.loss <= maxLoss),
    part(`E afterwards ${E(f.after)}, needs ${E(minAfter)}`, f.after >= minAfter),
    part(f.second === null ? 'There was no other move' : `E of the best other move ${E(f.second)}, limit ${E(maxWithout)}${first ? '' : ' unless this is the best move'}`, f.second !== null && f.second <= maxWithout),
  ]);
};

const great: Rule = (f) => {
  const second = f.second ?? 1;
  const gap = f.after - second;
  const onlyGap = byRating(GREAT.onlyGap, f.rating);
  const saves = second <= GREAT.losing && f.after >= GREAT.level;
  const wins = second <= GREAT.levelTop && f.after >= GREAT.winning;
  return entry('great', [
    part(f.rank === 0 || f.tie ? "It is the engine's first choice" : `L ${n(f.loss)}, limit ${n(GREAT.maxLoss)}`, f.rank === 0 || f.tie || f.loss <= GREAT.maxLoss),
    part(`Only good move: the next best is ${E(gap)} worse, needs ${E(onlyGap)} at ${f.rating}`, gap >= onlyGap, true),
    part(`Turns a loss into a level game: ${E(second)} to ${E(f.after)}, needs ${E(GREAT.losing)} or less to ${E(GREAT.level)} or more`, saves, true),
    part(`Turns a level game into a win: ${E(second)} to ${E(f.after)}, needs ${E(GREAT.levelTop)} or less to ${E(GREAT.winning)} or more`, wins, true),
    part(`E afterwards ${E(f.after)}, needs ${E(GREAT.minAfter)}`, f.after >= GREAT.minAfter),
    part(`E of the next best move ${E(second)}, limit ${E(GREAT.maxSecond)}`, second <= GREAT.maxSecond),
    part(f.recapture ? 'It simply takes back' : 'It is not a plain recapture', !f.recapture),
  ]);
};

const miss: Rule = (f) => {
  const mateIn = Math.round(byRating(MISS.mateIn, f.rating));
  const punish = f.opponentLoss >= MISS.opponentError && f.loss >= MISS.minLoss && f.before >= MISS.minChance && f.beforeError !== null && f.after >= f.beforeError - MISS.slack;
  const hadMate = f.mateBefore !== null && f.mateBefore > 0 && f.mateBefore <= mateIn;
  const keptMate = f.mateAfter !== null && f.mateAfter >= 0;
  const mate = hadMate && !keptMate && f.loss >= MISS.mateMinLoss && f.after >= MISS.levelFrom;
  const win = f.before >= MISS.winning && f.after >= MISS.levelFrom && f.after <= MISS.levelTo && f.hangs === 0;
  return entry('miss', [
    part(`Error not punished: the opponent had just lost ${n(f.opponentLoss)} and this gives back ${n(f.loss)}, needs ${n(MISS.opponentError)} and ${n(MISS.minLoss)}. The chance was E ${E(f.before)}, needs ${E(MISS.minChance)}${f.beforeError === null ? '' : `, ending no worse than ${E(f.beforeError)} (E ${E(f.after)})`}`, punish, true),
    part(hadMate ? `Mate in ${f.mateBefore} was there${keptMate ? ' and is still there' : `, L ${n(f.loss)}, needs ${n(MISS.mateMinLoss)}`}` : `No forced mate within ${mateIn} moves`, mate, true),
    part(`Win let go: E ${E(f.before)} to ${E(f.after)}, needs ${E(MISS.winning)} to between ${E(MISS.levelFrom)} and ${E(MISS.levelTo)}${f.hangs ? ', but the move itself loses material' : ''}`, win, true),
  ]);
};

/** What a trick can be built on. Attacking a mere pawn is none. */
const aimsOf = (gives: boolean, threat: MoveFacts['threat']): Aim[] => [
  ...(gives ? ['sacrifice' as const] : []),
  ...(threat === 'mate' ? ['mate' as const] : (threat ?? 0) >= TRICKY.minThreat ? ['material' as const] : []),
];

/** The same for the engine's first choice, which a tricky move must differ from. `threat` is what was found after it. */
export function aimsInstead(g: Pick<GameFacts, 'fens'>, f: MoveFacts, threat: ThreatInfo | null): Aim[] {
  if (!f.best) return [];
  const pos = parseFen(g.fens[f.index]);
  const uci = f.best.pv[0];
  const m = uciToMove(uci);
  const sacrifice = findSacrifice(pos, m, f.index > 0 ? parseFen(g.fens[f.index - 1]) : null, BRILLIANT.minOffer);
  return aimsOf(givesUp(sacrifice, { uci, rating: f.rating }), checkThreat(pos, m) ?? (threat && threatened(toFen(applyMove(pos, m)), threat.pv, threat.score)));
}

const tricky: Rule = (f) => {
  const range = part(`L ${n(f.loss)}, needs ${n(TRICKY.minLoss)} to ${n(TRICKY.maxLoss)}`, f.loss >= TRICKY.minLoss && f.loss <= TRICKY.maxLoss);
  const plain = part(f.recapture ? 'It simply takes back' : f.retreat ? 'It is a retreat' : 'It is neither a plain recapture nor a retreat', !f.recapture && !f.retreat);
  const t = f.trap;
  if (!t) return entry('tricky', [range, plain, part('Replies were not checked', false)]);
  const aims = aimsOf(givesUp(f.sacrifice, f), f.threat);
  const wants: Record<Aim, string> = { sacrifice: `offers the ${f.sacrifice?.piece}`, mate: 'threatens mate', material: `threatens to win ${f.threat} in material` };
  const traps = t.replies.filter((r) => r.loss >= TRICKY.trapLoss);
  const worst = [...t.replies].sort((a, b) => b.loss - a.loss)[0];
  const first = t.replies.find((r) => r.first);
  return entry('tricky', [
    range, plain,
    ...(f.threat === undefined ? []
      : [part(aims.length ? `It ${aims.map((a) => wants[a]).join(' and ')}` : `It offers no piece, and threatens neither mate nor to win ${TRICKY.minThreat} in material`, aims.length > 0)]),
    ...(t.instead ? [part(aims.some((a) => !t.instead!.includes(a)) ? 'The best move has another point' : 'The best move does the same', aims.some((a) => !t.instead!.includes(a)))] : []),
    ...(t.found == null ? [] : [part(`${percent(t.found)} of players around ${f.rating} would play it, limit ${percent(TRICKY.maxFound)}`, t.found <= TRICKY.maxFound)]),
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

const best: Rule = (f) => {
  const place = f.rank === 0 ? "It is the engine's first choice" : f.tie ? "It scores the same as the engine's first choice" : f.rank > 0 ? `It is the engine's choice number ${f.rank + 1}` : "It is not among the engine's top choices";
  const mating = f.best?.score.mate !== undefined || f.score.mate !== undefined;
  return entry('best', [
    part(place, f.rank === 0 || f.tie, true),
    part(mating ? `L ${n(f.loss)}, but a mate is on the board, so only the quickest is best` : `L ${n(f.loss)}, as good as the first choice below ${n(LOSS.best)}`, !mating && f.loss < LOSS.best, true),
  ]);
};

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
    givesUp(s, f) &&
    f.loss <= byRating(BRILLIANT.maxLoss, f.rating) + RECHECK.brilliantSlack &&
    f.after >= byRating(BRILLIANT.minAfter, f.rating) - RECHECK.brilliantSlack &&
    f.second !== null && f.second <= withoutLimit(true, f.rating) + RECHECK.brilliantSlack
  );
}

export function couldBeGreat(f: MoveFacts): boolean {
  if (f.recapture || f.legal < 2 || f.second === null || f.loss > RECHECK.greatSlack) return false;
  const slack = RECHECK.greatSlack;
  return (
    f.before >= GREAT.minAfter - slack && f.second <= GREAT.maxSecond + slack &&
    (f.before - f.second >= byRating(GREAT.onlyGap, f.rating) - slack ||
      (f.second <= GREAT.losing + slack / 2 && f.before >= GREAT.level - slack / 2) ||
      (f.second <= GREAT.levelTop + slack / 2 && f.before >= GREAT.winning - slack / 2))
  );
}

/** Worth asking how the opponent would reply. Limits are a little wider than the rule's own. */
export const couldBeTricky = (f: MoveFacts): boolean =>
  !f.theory && f.legal > 1 && !f.recapture && !f.retreat && f.loss >= TRICKY.minLoss - 0.01 && f.loss <= TRICKY.maxLoss + 0.02;

const near = (v: number, edge: number): boolean => Math.abs(v - edge) < RECHECK.nearBoundary;

export function needsRecheck(f: MoveFacts, label: LabelId): boolean {
  if (f.theory || f.legal === 1) return false;
  return (
    label === 'brilliant' || label === 'great' || label === 'tricky' || label === 'miss' || label === 'blunder' ||
    couldBeBrilliant(f) || couldBeGreat(f) || near(f.loss, LOSS.inaccuracy) || near(f.loss, LOSS.mistake) || f.disagreement >= RECHECK.disagreement
  );
}
