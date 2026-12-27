/** One puzzle for every day, the same for everyone. Mondays are easy, Sundays are hard. */
import { daysBetween } from '../training/schedule';
import type { Outcome, Solve } from './log';

/** A Monday. */
const FIRST = new Date(2026, 10, 30).getTime();

export const dayNumber = (at: number): number => daysBetween(FIRST, at);
export const dateOf = (day: number): Date => new Date(2026, 10, 30 + day);

/** The puzzle of a day, going round once all have been used. */
export const dailyId = (days: readonly string[], day: number): string => days[((day % days.length) + days.length) % days.length];

/** First attempt at each day's puzzle, by day number. */
export function dailyResults(log: readonly Solve[]): Map<number, { result: Outcome; onTime: boolean }> {
  const out = new Map<number, { result: Outcome; onTime: boolean }>();
  for (const s of log) if (s.mode === 'daily' && s.day !== undefined && !out.has(s.day)) out.set(s.day, { result: s.result, onTime: dayNumber(s.at) === s.day });
  return out;
}

/** Days in a row on which the puzzle of the day was solved on its day, up to today or yesterday. */
export function dailyStreak(results: ReadonlyMap<number, { result: Outcome; onTime: boolean }>, today: number): number {
  const ok = (d: number) => { const r = results.get(d); return r !== undefined && r.onTime && r.result !== 'bad'; };
  let n = 0;
  for (let d = ok(today) ? today : today - 1; ok(d); d--) n++;
  return n;
}
