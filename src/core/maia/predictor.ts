import type { MoveProbability } from './encode';

export type MaiaLevel = 1100 | 1500 | 1900;
export const MAIA_LEVELS: readonly MaiaLevel[] = [1100, 1500, 1900];

export interface MaiaPredictor {
  /** Move probabilities for a player of this rating, given the game so far (oldest position first). */
  predict(fens: readonly string[], rating: number): Promise<MoveProbability[]>;
}

export const nearestLevel = (rating: number): MaiaLevel =>
  MAIA_LEVELS.reduce((a, b) => (Math.abs(b - rating) < Math.abs(a - rating) ? b : a));
