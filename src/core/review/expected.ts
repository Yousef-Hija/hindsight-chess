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

/** Move accuracy (0 to 100) from the expected points it lost. */
export const moveAccuracy = (loss: number): number =>
  Math.min(100, Math.max(0, ACCURACY.a * Math.exp(-ACCURACY.b * 100 * loss) - ACCURACY.c));
