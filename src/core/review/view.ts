/** Small derived views of a review, shared by the panels, the coach and the exports. */
import { ERROR_LABELS, SERIOUS_ERRORS, type LabelId } from '@/config/labels';
import { moveNumber } from '../chess/replay';
import type { ColorChar, GameRecord } from '../types';
import type { GameReview, MoveReview, Phase, Score } from './types';

export const PHASE_NAMES: Record<Phase, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };

/** "14... Qxb2" for the move at `index`. */
export const moveName = (review: GameReview, index: number): string => `${moveNumber(review.positions[index].fen)} ${review.moves[index].san}`;

export interface ReviewPoint {
  score: Score;
  name: string;
  label?: LabelId;
  key: boolean;
}

/** One point per position. Key moments carry a dot. */
export function graphPoints(review: GameReview): ReviewPoint[] {
  const key = new Set(review.moments);
  return review.positions.map((p, ply) => ({
    // The move knows about repetitions and the 50-move rule, the position alone does not.
    score: ply ? review.moves[ply - 1].score : p.score,
    name: ply ? moveName(review, ply - 1) : 'Start',
    label: ply ? review.moves[ply - 1].label : undefined,
    key: ply > 0 && key.has(ply - 1),
  }));
}

/** Score to show for the position after `ply` half-moves. */
export const scoreAt = (review: GameReview, ply: number): Score => (ply ? review.moves[ply - 1].score : review.positions[0].score);

export function phaseStarts(review: GameReview): { ply: number; name: string }[] {
  const out: { ply: number; name: string }[] = [];
  review.moves.forEach((m, i) => {
    if (!i || review.moves[i - 1].phase !== m.phase) out.push({ ply: i, name: PHASE_NAMES[m.phase] });
  });
  return out;
}

/** Plies (positions after the move) of every move with this label by one side. */
export const labelPlies = (review: GameReview, label: LabelId, color: ColorChar): number[] =>
  review.moves.filter((m) => m.label === label && m.color === color).map((m) => m.index + 1);

/** Moves worth trying again: the serious errors, or the inaccuracies when there were no serious ones. */
export function retryable(review: GameReview, color: ColorChar): number[] {
  const mine = review.moves.filter((m) => m.color === color && m.bestUci && m.bestUci !== m.uci);
  const serious = mine.filter((m) => SERIOUS_ERRORS.has(m.label));
  return (serious.length ? serious : mine.filter((m) => ERROR_LABELS.has(m.label))).map((m) => m.index);
}

/** Errors made with little time left, with the clock before the move. */
export function pressureErrors(game: GameRecord, review: GameReview): { move: MoveReview; left: number | null }[] {
  return review.moves
    .filter((m) => m.timePressure && ERROR_LABELS.has(m.label))
    .map((move) => ({ move, left: game.moves[move.index - 2]?.clock ?? null }));
}

/** Whose errors matter to the reader: their own side when known, otherwise the side that erred more. */
export function studentSide(game: GameRecord, review: GameReview): ColorChar {
  if (game.userColor) return game.userColor;
  return review.sides.w.accuracy <= review.sides.b.accuracy ? 'w' : 'b';
}
