/** What the reader did with puzzles: every attempt, the own puzzle rating, finished drills and saved mixes. */
import { create } from 'zustand';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { solveOf, type Mode, type Outcome, type Solve } from '@/core/puzzles/log';
import { newRating, rate, type Rating } from '@/core/puzzles/rating';
import { getDb } from '@/db/db';
import { reread } from './reread';

/** A finished sprint, survival or battle. */
export interface DrillRun {
  id: string;
  at: number;
  mode: 'sprint' | 'survival' | 'battle';
  /** Seconds on the clock, or 0 without one. */
  seconds: number;
  score: number;
  misses: number;
  /** Rating of the hardest puzzle solved. */
  best: number;
  /** Longest row without a mistake. */
  row: number;
  /** How long it took, in milliseconds. */
  ms: number;
  /** For battles: the other side and its score. */
  against?: { name: string; score: number };
}

/** A set put together by the reader. */
export interface Mix {
  id: string;
  name: string;
  themes: string[];
  opening: string | null;
  from: number;
  to: number;
  /** How many puzzles, or 0 for no end. */
  count: number;
  /** Seconds per puzzle, or 0 for no limit. */
  seconds: number;
  at: number;
}

interface PracticeState {
  loaded: boolean;
  /** Oldest first. */
  log: Solve[];
  rating: Rating;
  /** The reader has a starting level, by choice or from their games. */
  placed: boolean;
  runs: DrillRun[];
  mixes: Mix[];
  load: () => Promise<void>;
  /** Reads everything again, after storage was changed from outside. */
  reload: () => Promise<void>;
  /** Writes down an attempt. Rated ones move the rating, and the change comes back. */
  record: (p: RatedPuzzle, mode: Mode, result: Outcome, ms: number, day?: number) => number | null;
  place: (value: number, deviation?: number) => void;
  addRun: (run: DrillRun) => void;
  saveMix: (mix: Mix) => void;
  dropMix: (id: string) => void;
  /** Takes over what another device or another tab has changed. `meta` is the rating. */
  take: (store: 'solves' | 'runs' | 'mixes' | 'meta', keys: string[]) => Promise<void>;
}

export interface StoredRating {
  rating: Rating;
  placed: boolean;
}

/** Where the rating is kept. */
export const RATING_KEY = 'puzzle-rating';

const byTime = (a: { at: number }, b: { at: number }): number => a.at - b.at;
const keep = (rating: Rating, placed: boolean) => void getDb().then((db) => db.put<StoredRating>('meta', RATING_KEY, { rating, placed }));

export const usePractice = create<PracticeState>((set, get) => ({
  loaded: false,
  log: [],
  rating: newRating(),
  placed: false,
  runs: [],
  mixes: [],
  load: async () => {
    if (get().loaded) return;
    const db = await getDb();
    const [log, runs, mixes, stored] = await Promise.all([db.all<Solve>('solves'), db.all<DrillRun>('runs'), db.all<Mix>('mixes'), db.get<StoredRating>('meta', RATING_KEY)]);
    set((s) => {
      if (s.loaded) return s;
      // Keep anything added while storage was opening.
      const have = new Set(s.log.map((x) => x.key));
      return {
        loaded: true, log: [...log.filter((x) => !have.has(x.key)), ...s.log].sort(byTime), runs: [...runs, ...s.runs].sort(byTime),
        mixes: mixes.sort(byTime), ...(stored && !s.placed ? stored : {}),
      };
    });
  },
  reload: () => {
    set({ loaded: false, log: [], rating: newRating(), placed: false, runs: [], mixes: [] });
    return get().load();
  },
  record: (p, mode, result, ms, day) => {
    const at = Date.now();
    const before = get().rating;
    const rated = mode === 'rated';
    const rating = rated ? rate(before, p, result === 'good' ? 1 : 0, at) : before;
    const solve = solveOf(p, mode, result, Math.round(ms), at, { ...(rated ? { after: Math.round(rating.value) } : {}), ...(day === undefined ? {} : { day }) });
    set((s) => ({ log: [...s.log, solve], rating, placed: s.placed || rated }));
    if (rated) keep(rating, true);
    void getDb().then((db) => db.put('solves', solve.key, solve));
    return rated ? Math.round(rating.value) - Math.round(before.value) : null;
  },
  place: (value, deviation) => {
    const rating = { ...newRating(value, deviation), at: Date.now(), n: get().rating.n };
    set({ rating, placed: true });
    keep(rating, true);
  },
  addRun: (run) => {
    set((s) => ({ runs: [...s.runs, run] }));
    void getDb().then((db) => db.put('runs', run.id, run));
  },
  saveMix: (mix) => {
    set((s) => ({ mixes: [...s.mixes.filter((m) => m.id !== mix.id), mix].sort(byTime) }));
    void getDb().then((db) => db.put('mixes', mix.id, mix));
  },
  dropMix: (id) => {
    set((s) => ({ mixes: s.mixes.filter((m) => m.id !== id) }));
    void getDb().then((db) => db.delete('mixes', [id]));
  },
  take: async (store, keys) => {
    await get().load();
    switch (store) {
      case 'solves': return set({ log: (await reread('solves', keys, () => get().log, (s) => s.key)).sort(byTime) });
      case 'runs': return set({ runs: (await reread('runs', keys, () => get().runs, (r) => r.id)).sort(byTime) });
      case 'mixes': return set({ mixes: (await reread('mixes', keys, () => get().mixes, (m) => m.id)).sort(byTime) });
      case 'meta': {
        const before = get().rating;
        const stored = await (await getDb()).get<StoredRating>('meta', RATING_KEY);
        if (get().rating === before) set(stored ?? { rating: newRating(), placed: false });
      }
    }
  },
}));
