/** Numbers behind spaced repetition and the dashboard. */
import type { SkillArea } from '@/core/review/types';

export const SRS = {
  /** Days until a puzzle comes back after the first and the second time it is solved. */
  firstDays: 1,
  secondDays: 4,
  /** After that the gap is multiplied by the puzzle's ease every time. */
  ease: 2.3,
  easeMin: 1.3,
  /** What needing help, or failing, takes off the ease. */
  helpCost: 0.15,
  failCost: 0.2,
  /** Solved with help: the gap grows only this much. */
  helpGrowth: 1.2,
  maxDays: 365,
  /** A failed puzzle is due again after this many minutes. */
  retryMinutes: 10,
  /** A gap this long counts as learned. */
  learnedDays: 21,
  /** Puzzles in one training session. */
  session: 10,
} as const;

/**
 * Usual accuracy in each area for a player with a given overall accuracy: at + slope * (overall - from).
 * Measured on 140 sides of real games with scripts/corpus/areas.ts. Openings score higher than middlegames
 * for everybody, so a weakness is a gap to this line and not the lowest number.
 */
export const USUAL: Record<SkillArea, { at: number; from: number; slope: number }> = {
  opening: { at: 87.7, from: 78.7, slope: 0.39 },
  middlegame: { at: 79.1, from: 80.4, slope: 1.13 },
  endgame: { at: 83.8, from: 82.1, slope: 0.89 },
  tactics: { at: 83.2, from: 79.2, slope: 1.42 },
  defense: { at: 78.7, from: 78.6, slope: 0.96 },
};
/** An area needs this many moves before the dashboard judges it. */
export const AREA_MIN_MOVES = 20;
