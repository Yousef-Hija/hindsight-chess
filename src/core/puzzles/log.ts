/** Every puzzle that was tried, and what the list of them says. */
import { daysBetween } from '../training/schedule';
import type { RatedPuzzle } from './pack';
import { performance } from './rating';
import { THEME_IDS } from './themes';

export type Mode = 'rated' | 'set' | 'mix' | 'daily' | 'again' | 'sprint' | 'survival' | 'battle';
/** Solved, solved with a hint, or not solved at the first try. */
export type Outcome = 'good' | 'help' | 'bad';

export interface Solve {
  /** Time and puzzle, which is also its key in the database. */
  key: string;
  id: string;
  at: number;
  mode: Mode;
  result: Outcome;
  /** Thinking time in milliseconds. */
  ms: number;
  rating: number;
  spread: number;
  /** By their numbers. */
  themes: number[];
  opening: string | null;
  fen: string;
  moves: string;
  /** Own rating afterwards, when it counted. */
  after?: number;
  /** For puzzles of the day: which day. */
  day?: number;
}

export const solveOf = (p: RatedPuzzle, mode: Mode, result: Outcome, ms: number, at: number, extra: { after?: number; day?: number } = {}): Solve => ({
  key: `${at}-${p.id}`, id: p.id, at, mode, result, ms, rating: p.rating, spread: p.spread, themes: p.themes.map((t) => THEME_IDS.indexOf(t)),
  opening: p.opening, fen: p.fen, moves: p.moves.join(' '), ...extra,
});

/** The puzzle again, from what was written down about it. */
export const puzzleOf = (s: Solve): RatedPuzzle => ({
  id: s.id, fen: s.fen, moves: s.moves.split(' '), rating: s.rating, spread: s.spread, themes: s.themes.flatMap((t) => THEME_IDS[t] ?? []), opening: s.opening,
});

/** The puzzle rating after every puzzle that counted for it. */
export const ratingPoints = (log: readonly Solve[]): { at: number; value: number }[] => log.flatMap((s) => (s.after === undefined ? [] : [{ at: s.at, value: s.after }]));

export interface ThemeResult {
  theme: string;
  n: number;
  /** Solved without help. */
  solved: number;
  /** The level at which someone would do this well. */
  level: number;
  /** Median thinking time in milliseconds. */
  ms: number;
}

export const median = (list: readonly number[]): number => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const resultOf = (theme: string, solves: readonly Solve[], own: number): ThemeResult => ({
  theme,
  n: solves.length,
  solved: solves.filter((s) => s.result === 'good').length,
  level: performance(solves.map((s) => ({ rating: s.rating, score: s.result === 'good' ? 1 : 0 })), own),
  ms: median(solves.map((s) => s.ms)),
});

/** What counts for a theme: the latest results, because everyone improves. */
const RECENT = 60;

export function themeResults(log: readonly Solve[], own: number): Map<string, ThemeResult> {
  const by = new Map<number, Solve[]>();
  for (let i = log.length - 1; i >= 0; i--) {
    for (const t of log[i].themes) {
      const list = by.get(t);
      if (!list) by.set(t, [log[i]]);
      else if (list.length < RECENT) list.push(log[i]);
    }
  }
  return new Map([...by].flatMap(([t, solves]) => (THEME_IDS[t] ? [[THEME_IDS[t], resultOf(THEME_IDS[t], solves, own)] as const] : [])));
}

/** The latest attempt at every puzzle, by its id. */
export function latest(log: readonly Solve[]): Map<string, Solve> {
  const out = new Map<string, Solve>();
  for (const s of log) out.set(s.id, s);
  return out;
}

/** Puzzles that went wrong and were not solved since. The ones that waited longest come first. */
export const missed = (log: readonly Solve[]): Solve[] => [...latest(log).values()].filter((s) => s.result === 'bad').sort((a, b) => a.at - b.at);

export interface DayCount {
  /** 0 is today. */
  ago: number;
  n: number;
  solved: number;
}

/** Puzzles per day, oldest first. */
export function perDay(log: readonly Solve[], now: number, days: number): DayCount[] {
  const out: DayCount[] = Array.from({ length: days }, (_, i) => ({ ago: days - 1 - i, n: 0, solved: 0 }));
  for (let i = log.length - 1; i >= 0; i--) {
    const ago = daysBetween(log[i].at, now);
    if (ago >= days) break;
    const day = out[days - 1 - Math.max(0, ago)];
    day.n++;
    if (log[i].result === 'good') day.solved++;
  }
  return out;
}
