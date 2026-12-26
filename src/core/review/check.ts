import { LABELS } from '@/config/labels';
import type { GameReview } from './types';

/** Whether a review from storage or a file is complete and fits a game with this many moves. */
export function isWhole(r: GameReview, moves: number): boolean {
  try {
    return r.moves.length === moves && r.positions.length === moves + 1 && Array.isArray(r.moments) && Boolean(r.sides.w.areas && r.sides.b.areas)
      && r.moves.every((m) => m.label in LABELS && Boolean(m.score)) && r.positions.every((p) => typeof p.fen === 'string' && Array.isArray(p.lines) && Boolean(p.score));
  } catch {
    return false;
  }
}
