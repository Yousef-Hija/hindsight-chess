import { ACCURACY, byRating, EXPECTED } from '@/config/classification';
import type { ColorChar } from '../types';
import type { Score } from './types';

/** The curve steepness for a player of this rating. */
export const kFor = (rating: number | null | undefined): number => EXPECTED.k * byRating(EXPECTED.kFactor, rating ?? EXPECTED.defaultRating);

/** Expected points (0 to 1) for `side`. Mates count as the full point, finished games as their result. */
export function expectedPoints(score: Score, side: ColorChar, k: number = EXPECTED.k): number {
  let white: number;
  if (score.final !== undefined) white = score.final;
  else if (score.mate !== undefined) white = score.mate > 0 ? 1 : 0;
  else white = 1 / (1 + Math.exp(-k * (score.cp ?? 0)));
  return side === 'w' ? white : 1 - white;
}

export interface AccuracyCurve {
  half: number;
  power: number;
  decay: number;
}

/** Expected points on the curve that accuracy is counted with: flat around equality, steepest one to three pawns ahead or behind. */
export function accuracyPoints(score: Score, side: ColorChar, { half, power }: AccuracyCurve = ACCURACY): number {
  if (score.cp === undefined) return expectedPoints(score, side);
  const lead = Math.abs(score.cp / 100) ** power;
  const edge = lead / (lead + half ** power) / 2;
  return (score.cp > 0) === (side === 'w') ? 0.5 + edge : 0.5 - edge;
}

/** Accuracy of a move (0 to 100), from the score with best play and the score after it. */
export const moveAccuracy = (best: Score, played: Score, side: ColorChar, curve: AccuracyCurve = ACCURACY): number =>
  100 * Math.exp(-curve.decay * Math.max(0, accuracyPoints(best, side, curve) - accuracyPoints(played, side, curve)));
