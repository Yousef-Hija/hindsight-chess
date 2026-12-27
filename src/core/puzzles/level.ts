/** How hard a puzzle is, in words and as a range of Elo points. */

export type LevelId = 'beginner' | 'easy' | 'medium' | 'hard' | 'veryHard' | 'expert';

export interface Level {
  id: LevelId;
  name: string;
  from: number;
  to: number;
}

export const LEVELS: readonly Level[] = [
  { id: 'beginner', name: 'Beginner', from: 400, to: 799 },
  { id: 'easy', name: 'Easy', from: 800, to: 1199 },
  { id: 'medium', name: 'Medium', from: 1200, to: 1599 },
  { id: 'hard', name: 'Hard', from: 1600, to: 1999 },
  { id: 'veryHard', name: 'Very hard', from: 2000, to: 2399 },
  { id: 'expert', name: 'Expert', from: 2400, to: 3200 },
];

export const levelOf = (rating: number): Level => LEVELS.findLast((l) => rating >= l.from) ?? LEVELS[0];
/** 1 for the easiest level. */
export const levelStep = (rating: number): number => LEVELS.indexOf(levelOf(rating)) + 1;

const STEP = 50;

/** The range a puzzle belongs to: its rating, give or take how unsure that is. Never narrower than 100 points. */
export function eloRange(rating: number, spread: number): [from: number, to: number] {
  const from = Math.round((rating - spread) / STEP) * STEP;
  const to = Math.round((rating + spread) / STEP) * STEP;
  if (to - from >= 100) return [from, to];
  const middle = Math.round(rating / STEP) * STEP;
  return [middle - STEP, middle + STEP];
}

export const rangeText = ([from, to]: readonly [number, number]): string => `${from}–${to}`;
/** "Medium, 1400–1550 Elo" */
export const levelText = (rating: number, spread: number): string => `${levelOf(rating).name}, ${rangeText(eloRange(rating, spread))} Elo`;
