/** Accuracy, grades, areas and the rating estimate. */
import { AREAS, GRADE_MIN_MOVES, GRADES, MOMENTS, RATING, TIME_PRESSURE, type Curve } from '@/config/classification';
import { LABEL_ORDER, type LabelId } from '@/config/labels';
import type { ColorChar, GameRecord } from '../types';
import { expectedPoints } from './expected';
import type { AreaScore, MoveReview, PositionEval, SideReport, SkillArea } from './types';

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** Accuracy of several moves: the average of 2A - 100, which runs from +100 for a perfect move to -100 for one that throws everything away. */
export const gameAccuracy = (accuracies: readonly number[]): number => (accuracies.length ? Math.max(0, 2 * mean(accuracies) - 100) : 0);

/** Goes by the whole number that is shown beside it, so the same number never gets two grades. */
export const gradeFor = (accuracy: number): string => GRADES.find(([, from]) => Math.round(accuracy) >= from)![0];

/** Moves with a choice. An only legal move says nothing about the player. */
const chosen = (moves: readonly MoveReview[]): MoveReview[] => moves.filter((m) => m.label !== 'forced');

/** Accuracy over some of a player's moves: a whole game, a phase, or the moves of one kind. */
export function accuracyOf(moves: readonly MoveReview[]): number {
  const counted = chosen(moves);
  return moves.length && !counted.length ? 100 : gameAccuracy(counted.map((m) => m.accuracy));
}

/** Which of a player's moves count for each area. */
export function movesByArea(all: readonly MoveReview[]): Record<SkillArea, MoveReview[]> {
  const mine = chosen(all);
  return {
    opening: mine.filter((m) => m.phase === 'opening'),
    middlegame: mine.filter((m) => m.phase === 'middlegame'),
    endgame: mine.filter((m) => m.phase === 'endgame'),
    tactics: mine.filter((m) => m.tactical),
    defense: mine.filter((m) => m.defensive),
  };
}

function areaScore(moves: readonly MoveReview[]): AreaScore {
  if (moves.length < GRADE_MIN_MOVES) return { accuracy: null, grade: null, moves: moves.length };
  const accuracy = accuracyOf(moves);
  return { accuracy, grade: gradeFor(accuracy), moves: moves.length };
}

/** Imported from Chess.com, or from a file that says the game was played there. */
export const playedOnChesscom = (g: Pick<GameRecord, 'source' | 'url' | 'headers'>): boolean =>
  g.source === 'chesscom' || [g.headers.Site, g.url].some((s) => /(^|[/.])chess\.com\b/i.test(s ?? ''));

/** The height of a curve at x, or the x at which it has a height when `back` is set. */
function along(curve: Curve, at: number, back = false): number {
  const [x, y] = back ? [1, 0] : [0, 1];
  const next = curve.findIndex((p) => at < p[x]);
  const i = next < 0 ? curve.length - 1 : Math.max(1, next);
  const [from, to] = [curve[i - 1], curve[i]];
  const share = Math.min(1, Math.max(0, (at - from[x]) / (to[x] - from[x])));
  return from[y] + share * (to[y] - from[y]);
}

/**
 * The player's own rating, moved by how far this game was from a usual one at that rating. Without a known rating it is the
 * rating for which this accuracy is usual. Short games say little, so they move it less.
 */
export function estimateRating(accuracy: number, judged: number, known: number | null, onChesscom = false): number | null {
  if (judged < RATING.minMoves) return null;
  const usual = onChesscom ? RATING.usual.chesscom : RATING.usual.other;
  const own = known ?? RATING.typical;
  const change = known === null
    ? along(usual, accuracy, true) - own
    : RATING.reach * Math.tanh((RATING.perPoint * (accuracy - along(usual, own))) / RATING.reach);
  const estimate = own + (judged / (judged + RATING.priorMoves)) * change;
  return Math.round(Math.min(RATING.max, Math.max(RATING.min, estimate)) / 50) * 50;
}

function sideReport(game: GameRecord, color: ColorChar, moves: readonly MoveReview[]): SideReport {
  const mine = moves.filter((m) => m.color === color);
  const counts = Object.fromEntries(LABEL_ORDER.map((l) => [l, 0])) as Record<LabelId, number>;
  for (const m of mine) counts[m.label]++;
  const accuracy = accuracyOf(mine);
  const judged = mine.filter((m) => m.label !== 'book' && m.label !== 'forced');
  const areas = Object.fromEntries(Object.entries(movesByArea(mine)).map(([id, part]) => [id, areaScore(part)])) as Record<SkillArea, AreaScore>;
  return {
    color, accuracy, averageLoss: mine.length ? mean(mine.map((m) => m.loss)) : 0, counts, areas,
    estimatedRating: estimateRating(accuracy, judged.length, (color === 'w' ? game.white : game.black).rating, playedOnChesscom(game)),
  };
}

export const sidesOf = (game: GameRecord, moves: readonly MoveReview[]): Record<ColorChar, SideReport> => ({
  w: sideReport(game, 'w', moves), b: sideReport(game, 'b', moves),
});

/** A position where one or two moves win something the rest don't. */
export function isTactical(before: PositionEval, color: ColorChar, k: number, winsMaterial: boolean): boolean {
  const [first, , third] = before.lines;
  if (!first || before.lines.length < 3) return false;
  const gap = expectedPoints(first.score, color, k) - expectedPoints(third.score, color, k);
  return gap >= AREAS.tacticGap && (winsMaterial || first.score.mate !== undefined);
}

export const isDefensive = (eBefore: number, threatened: boolean): boolean =>
  eBefore >= AREAS.lostBelow && (threatened || eBefore <= AREAS.worseThan);

/** Clock before each move and whether it was low, for games that carry clocks. */
export function timePressure(game: GameRecord, index: number): boolean {
  const { base, speed } = game.timeControl;
  if (base === null || speed === 'correspondence') return false;
  const left = index >= 2 ? game.moves[index - 2].clock : base;
  if (left === undefined) return false;
  return left < Math.min(TIME_PRESSURE.maxSeconds, Math.max(TIME_PRESSURE.minSeconds, base * TIME_PRESSURE.share));
}

/** The rarer a label, the more it is worth a stop. */
const WEIGHT: Partial<Record<LabelId, number>> = { brilliant: 1, tricky: 0.55, great: 0.5, miss: 0.45, blunder: 0.45, mistake: 0.2 };

/** How much a move matters to the story of the game. */
function weightOf(m: MoveReview): number {
  // Errors in a game that was already decided matter less.
  const decided = m.before < 0.08 || (m.after > 0.92 && m.label !== 'brilliant');
  return (WEIGHT[m.label]! + m.loss) * (decided ? 0.4 : 1);
}

/** The moves most worth stopping at, in the order they were played. */
export const keyMoments = (moves: readonly MoveReview[], max: number = MOMENTS.max): number[] =>
  moves.filter((m) => WEIGHT[m.label] !== undefined).map((m) => ({ index: m.index, weight: weightOf(m) }))
    .sort((a, b) => b.weight - a.weight).slice(0, max).map((m) => m.index).sort((a, b) => a - b);
