/** Accuracy, grades, areas and the rating estimate. */
import { ACCURACY, AREAS, GRADE_MIN_MOVES, GRADES, MOMENTS, RATING, TIME_PRESSURE } from '@/config/classification';
import { LABEL_ORDER, type LabelId } from '@/config/labels';
import type { ColorChar, GameRecord } from '../types';
import { expectedPoints } from './expected';
import type { AreaScore, MoveReview, PositionEval, SideReport, SkillArea } from './types';

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

function deviation(v: readonly number[]): number {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
}

/** One weight per move: how much the game swung around it. */
export function volatilityWeights(positions: readonly PositionEval[]): number[] {
  const values = positions.map((p) => expectedPoints(p.score, 'w') * 100);
  const moves = positions.length - 1;
  const size = Math.min(ACCURACY.windowMax, Math.max(ACCURACY.windowMin, Math.floor(moves / 10)));
  return Array.from({ length: moves }, (_, i) => {
    // The window ends with the position after the move, except near the start where it can't reach back.
    const end = Math.min(positions.length, Math.max(size, i + 2));
    return Math.min(ACCURACY.weightMax, Math.max(ACCURACY.weightMin, deviation(values.slice(end - size, end))));
  });
}

/** Average of the volatility-weighted mean and the harmonic mean. The harmonic mean punishes single disasters. */
export function gameAccuracy(accuracies: readonly number[], weights: readonly number[]): number {
  if (!accuracies.length) return 0;
  const weighted = accuracies.reduce((s, a, i) => s + a * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
  const harmonic = accuracies.length / accuracies.reduce((s, a) => s + 1 / Math.max(1, a), 0);
  return (weighted + harmonic) / 2;
}

/** Goes by the whole number that is shown beside it, so the same number never gets two grades. */
export const gradeFor = (accuracy: number): string => GRADES.find(([, from]) => Math.round(accuracy) >= from)![0];

/** Accuracy over some of a player's moves. Parts of a game are scored like the whole, or its accuracy could be below that of every phase. */
export const accuracyOf = (moves: readonly MoveReview[], weights: readonly number[]): number =>
  gameAccuracy(moves.map((m) => m.accuracy), moves.map((m) => weights[m.index]));

/** Which of a player's moves count for each area. */
export const movesByArea = (mine: readonly MoveReview[]): Record<SkillArea, MoveReview[]> => ({
  opening: mine.filter((m) => m.phase === 'opening'),
  middlegame: mine.filter((m) => m.phase === 'middlegame'),
  endgame: mine.filter((m) => m.phase === 'endgame'),
  tactics: mine.filter((m) => m.tactical),
  defense: mine.filter((m) => m.defensive),
});

function areaScore(moves: readonly MoveReview[], weights: readonly number[]): AreaScore {
  if (moves.length < GRADE_MIN_MOVES) return { accuracy: null, grade: null, moves: moves.length };
  const accuracy = accuracyOf(moves, weights);
  return { accuracy, grade: gradeFor(accuracy), moves: moves.length };
}

/** Imported from Chess.com, or from a file that says the game was played there. */
export const playedOnChesscom = (g: Pick<GameRecord, 'source' | 'url' | 'headers'>): boolean =>
  g.source === 'chesscom' || [g.headers.Site, g.url].some((s) => /(^|[/.])chess\.com\b/i.test(s ?? ''));

/**
 * The player's own rating, moved by how far this game was from a typical one of theirs. The fitted curve in the config
 * turns accuracies into ratings. Short games say little, so they move it less.
 */
export function estimateRating(accuracy: number, judged: number, known: number | null, onChesscom = false): number | null {
  if (judged < RATING.minMoves) return null;
  const c = RATING.curve;
  let i = c.findIndex(([a]) => accuracy < a);
  i = i < 0 ? c.length - 1 : Math.max(1, i);
  const [[a0, r0], [a1, r1]] = [c[i - 1], c[i]];
  const played = Math.min(c.at(-1)![1], Math.max(c[0][1], r0 + ((accuracy - a0) / (a1 - a0)) * (r1 - r0)));
  const own = known ?? RATING.typical;
  const usual = onChesscom ? RATING.chesscom.at + RATING.chesscom.slope * own : own;
  const estimate = own + (judged / (judged + RATING.priorMoves)) * (played - usual);
  return Math.round(Math.min(RATING.max, Math.max(RATING.min, estimate)) / 50) * 50;
}

function sideReport(game: GameRecord, color: ColorChar, moves: readonly MoveReview[], positions: readonly PositionEval[]): SideReport {
  const weights = volatilityWeights(positions);
  const mine = moves.filter((m) => m.color === color);
  const counts = Object.fromEntries(LABEL_ORDER.map((l) => [l, 0])) as Record<LabelId, number>;
  for (const m of mine) counts[m.label]++;
  const accuracy = accuracyOf(mine, weights);
  const judged = mine.filter((m) => m.label !== 'book' && m.label !== 'forced');
  const areas = Object.fromEntries(Object.entries(movesByArea(mine)).map(([id, part]) => [id, areaScore(part, weights)])) as Record<SkillArea, AreaScore>;
  return {
    color, accuracy, averageLoss: mine.length ? mean(mine.map((m) => m.loss)) : 0, counts, areas,
    estimatedRating: estimateRating(accuracy, judged.length, (color === 'w' ? game.white : game.black).rating, playedOnChesscom(game)),
  };
}

export const sidesOf = (game: GameRecord, moves: readonly MoveReview[], positions: readonly PositionEval[]): Record<ColorChar, SideReport> => ({
  w: sideReport(game, 'w', moves, positions), b: sideReport(game, 'b', moves, positions),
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

const WEIGHT: Partial<Record<LabelId, number>> = { brilliant: 1, great: 0.55, tricky: 0.5, miss: 0.45, blunder: 0.45, mistake: 0.2 };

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
