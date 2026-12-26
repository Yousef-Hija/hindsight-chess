/** Spaced repetition: a solved puzzle comes back after a growing gap, a failed one the same day. */
import { SRS } from '@/config/training';

export type Grade = 'again' | 'hard' | 'good';

export interface Schedule {
  /** When to show the puzzle next, in milliseconds. */
  due: number;
  /** Current gap in days. 0 while the puzzle is new or was just failed. */
  interval: number;
  /** How fast the gap grows. */
  ease: number;
  /** Times solved in a row. */
  streak: number;
  /** Answers given in total, and how many of them failed. */
  seen: number;
  lapses: number;
  last: number | null;
}

const DAY = 86_400_000;

export const newSchedule = (now: number): Schedule => ({ due: now, interval: 0, ease: SRS.ease, streak: 0, seen: 0, lapses: 0, last: null });

/** Local midnight at the start of the day `days` after `now`, so "tomorrow" starts when tomorrow does. */
export function dayAfter(now: number, days: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Whole days between two moments on the local calendar. */
export const daysBetween = (from: number, to: number): number => Math.round((dayAfter(to, 0) - dayAfter(from, 0)) / DAY);

export function schedule(s: Schedule, grade: Grade, now: number): Schedule {
  const seen = s.seen + 1;
  if (grade === 'again')
    return { due: now + SRS.retryMinutes * 60_000, interval: 0, ease: Math.max(SRS.easeMin, s.ease - SRS.failCost), streak: 0, seen, lapses: s.lapses + 1, last: now };
  // Remembering for longer than planned is worth something: half of the extra time counts.
  const waited = s.last === null || !s.interval ? s.interval : Math.max(s.interval, (s.interval + daysBetween(s.last, now)) / 2);
  const streak = s.streak + 1;
  const ease = grade === 'hard' ? Math.max(SRS.easeMin, s.ease - SRS.helpCost) : s.ease;
  const next = grade === 'hard' ? waited * SRS.helpGrowth : streak === 1 ? SRS.firstDays : streak === 2 ? SRS.secondDays : waited * s.ease;
  const interval = Math.min(SRS.maxDays, Math.max(1, Math.round(Math.max(next, grade === 'good' ? s.interval : 0))));
  return { due: dayAfter(now, interval), interval, ease, streak, seen, lapses: s.lapses, last: now };
}

export const isNew = (s: Schedule): boolean => s.seen === 0;
export const isDue = (s: Schedule, now: number): boolean => s.seen > 0 && s.due <= now;
export const isLearned = (s: Schedule): boolean => s.interval >= SRS.learnedDays;

/** "in 4 days", for the note under a solved puzzle. */
export function comesBack(s: Schedule, now: number): string {
  const days = daysBetween(now, s.due);
  if (days <= 0) return 'later today';
  if (days === 1) return 'tomorrow';
  if (days < 14) return `in ${days} days`;
  if (days < 60) return `in ${Math.round(days / 7)} weeks`;
  return days < 350 ? `in ${Math.round(days / 30)} months` : 'in a year';
}
