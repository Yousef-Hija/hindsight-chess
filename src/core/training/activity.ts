import type { Theme } from '../coach/ideas';
import type { Puzzle } from './puzzles';
import { daysBetween, type Grade } from './schedule';

/** One answered puzzle. */
export interface Answer {
  id: string;
  puzzleId: string;
  kind: Puzzle['kind'];
  theme: Theme;
  grade: Grade;
  at: number;
}

export interface Activity {
  today: number;
  week: number;
  /** Days in a row with at least one answer, up to today or yesterday. */
  streak: number;
}

export function activity(log: readonly { at: number }[], now: number): Activity {
  const days = new Set(log.map((a) => daysBetween(a.at, now)));
  let streak = 0;
  // A streak is still alive on a day that has not been used yet.
  for (let d = days.has(0) ? 0 : 1; days.has(d); d++) streak++;
  return {
    today: log.filter((a) => daysBetween(a.at, now) === 0).length,
    week: log.filter((a) => daysBetween(a.at, now) < 7).length,
    streak,
  };
}

/** How many puzzles come due on each of the next days. Overdue ones count for today. */
export function forecast(puzzles: readonly Puzzle[], now: number, days = 7): number[] {
  const out = Array<number>(days).fill(0);
  for (const p of puzzles) {
    if (!p.schedule.seen) continue;
    const d = Math.max(0, daysBetween(now, p.schedule.due));
    if (d < days) out[d]++;
  }
  return out;
}
