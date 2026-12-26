/** How the computer opponent picks moves at a chosen strength. */
import type { MoveProbability } from '../maia/encode';
import { nearestLevel, type MaiaLevel } from '../maia/predictor';

export const MIN_STRENGTH = 400;
/** Anything at or above this plays without a limit. */
export const FULL_STRENGTH = 3200;

export type Strength =
  /** Samples from Maia, which learned from human games, so weaker levels err the way people do. */
  | { kind: 'maia'; level: MaiaLevel; temperature: number; floor: number }
  | { kind: 'limited'; elo: number }
  | { kind: 'full' };

export function strengthFor(rating: number): Strength {
  if (rating >= FULL_STRENGTH) return { kind: 'full' };
  if (rating >= 2000) return { kind: 'limited', elo: Math.min(3190, rating) };
  const level = nearestLevel(rating);
  // Below Maia's lowest level the choice gets steadily looser. Between levels it tightens or loosens a little.
  if (rating < 1100) return { kind: 'maia', level, temperature: 1 + (1100 - rating) / 700, floor: 0.002 };
  return { kind: 'maia', level, temperature: 1 - (rating - level) / 1000, floor: 0.01 };
}

/** Draws a move from the policy. Moves under the floor are left out so odd ones stay rare. */
export function sampleMove(moves: readonly MoveProbability[], temperature: number, floor: number, random: () => number): string {
  const kept = moves.filter((m, i) => i === 0 || m.prob >= floor);
  const weights = kept.map((m) => m.prob ** (1 / temperature));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < kept.length; i++) {
    r -= weights[i];
    if (r <= 0) return kept[i].uci;
  }
  return kept[0].uci;
}

/** A pause before the computer moves, in ms: longer with more time on the clock, short in the opening. */
export function thinkTime(o: { remainingMs: number | null; incrementMs: number; ply: number; random: () => number }): number {
  const spread = 0.45 + o.random() * 1.1;
  if (o.remainingMs === null) return 450 + 500 * spread;
  const budget = o.remainingMs / 45 + o.incrementMs * 0.7;
  const early = o.ply < 10 ? 0.4 : 1;
  return Math.min(6000, Math.max(120, Math.min(o.remainingMs * 0.2, budget * spread * early)));
}

export const strengthName = (rating: number): string => (rating >= FULL_STRENGTH ? 'Full strength' : String(rating));
