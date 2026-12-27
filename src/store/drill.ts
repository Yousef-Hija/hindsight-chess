/** Sprint, survival and battle: puzzles in a row, with three lives, a clock, and sometimes an opponent. */
import { create } from 'zustand';
import { playMove } from '@/audio/sound';
import { climb, DRILL, ladderFor, longestRow, newSeed, tally, type Beat } from '@/core/puzzles/drill';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { shelf } from '@/workers/puzzles';
import { usePractice, type DrillRun } from './practice';
import { navigate, redirect, type Route } from './route';

export interface Rival {
  name: string;
  /** Null for people. */
  rating: number | null;
  colors: [string, string];
  beats: Beat[];
}

export interface DrillPlan {
  mode: DrillRun['mode'];
  /** 0 without a clock. */
  seconds: number;
  seed: number;
  /** The opponent once the ladder is known: bots play it as it comes. */
  rival: ((ladder: RatedPuzzle[], seed: number) => Rival) | null;
  back: Route;
}

export interface Tried {
  puzzle: RatedPuzzle;
  ok: boolean;
  ms: number;
}

interface DrillState {
  plan: DrillPlan | null;
  status: 'loading' | 'count' | 'running' | 'over' | 'failed';
  error: string | null;
  ladder: RatedPuzzle[];
  at: number;
  /** 3, 2, 1 before it starts. */
  count: number;
  rival: Rival | null;
  tried: Tried[];
  beats: Beat[];
  /** On the clock of performance.now(). */
  startedAt: number;
  /** How long it took. */
  ms: number;
  /** Best score in this kind of drill before this run. */
  record: number;
  start: (plan: Omit<DrillPlan, 'seed'> & { seed?: number }) => void;
  answer: (ok: boolean, ms: number) => void;
  next: () => void;
  /** The clock ran out, or the reader has had enough. */
  stop: () => void;
  close: () => void;
}

/** Runs count for the same record when they have the same mode and clock. */
export const bestOf = (runs: readonly DrillRun[], mode: DrillRun['mode'], seconds: number): number =>
  Math.max(0, ...runs.filter((r) => r.seconds === seconds && (mode === 'survival' ? r.mode === 'survival' : r.mode !== 'survival')).map((r) => r.score));

let timer: ReturnType<typeof setTimeout> | undefined;

export const useDrill = create<DrillState>((set, get) => {
  const countdown = (plan: DrillPlan, left: number) => {
    if (get().plan !== plan) return;
    if (left === 0) {
      playMove('start');
      return set({ status: 'running', count: 0, startedAt: performance.now() });
    }
    playMove('tick');
    set({ status: 'count', count: left });
    timer = setTimeout(() => countdown(plan, left - 1), 800);
  };
  const end = () => {
    const { plan, status, startedAt, beats, tried, rival } = get();
    if (!plan || status !== 'running') return;
    const ms = Math.min(performance.now() - startedAt, plan.seconds ? plan.seconds * 1000 : Infinity);
    const own = tally(beats, Infinity);
    set({ status: 'over', ms });
    playMove('end');
    const now = Date.now();
    usePractice.getState().addRun({
      id: `${now}-${plan.seed}`, at: now, mode: plan.mode, seconds: plan.seconds, score: own.score, misses: own.misses, row: longestRow(beats), ms: Math.round(ms),
      best: Math.max(0, ...tried.filter((t) => t.ok).map((t) => t.puzzle.rating)), ...(rival ? { against: { name: rival.name, score: tally(rival.beats, Infinity).score } } : {}),
    });
  };
  return {
    plan: null, status: 'loading', error: null, ladder: [], at: 0, count: 3, rival: null, tried: [], beats: [], startedAt: 0, ms: 0, record: 0,
    start: (wanted) => {
      clearTimeout(timer);
      const plan: DrillPlan = { ...wanted, seed: wanted.seed ?? newSeed() };
      set({ plan, status: 'loading', error: null, ladder: [], at: 0, count: 3, rival: null, tried: [], beats: [], ms: 0 });
      navigate({ screen: 'drill' });
      void (async () => {
        try {
          await usePractice.getState().load();
          const { ladders } = await shelf.index();
          const ladder = climb(await shelf.read(ladderFor(plan.seed, ladders)), plan.seed);
          if (get().plan !== plan) return;
          set({ ladder, rival: plan.rival?.(ladder, plan.seed) ?? null, record: bestOf(usePractice.getState().runs, plan.mode, plan.seconds) });
          countdown(plan, 3);
        } catch (e) {
          if (get().plan === plan) set({ status: 'failed', error: e instanceof Error ? e.message : 'The puzzles could not be loaded' });
        }
      })();
    },
    answer: (ok, ms) => {
      const { plan, status, ladder, at, tried, beats, startedAt } = get();
      if (!plan || status !== 'running' || tried.length > at) return;
      const puzzle = ladder[at];
      set({ tried: [...tried, { puzzle, ok, ms }], beats: [...beats, { at: Math.round(performance.now() - startedAt), ok }] });
      usePractice.getState().record(puzzle, plan.mode, ok ? 'good' : 'bad', ms);
      if (tally(get().beats, Infinity).misses >= DRILL.lives || at + 1 >= ladder.length) end();
    },
    next: () => set((s) => (s.status === 'running' && s.tried.length > s.at ? { at: s.at + 1 } : s)),
    stop: end,
    close: () => {
      clearTimeout(timer);
      const back = get().plan?.back ?? { screen: 'puzzles' as const };
      set({ plan: null, status: 'loading', ladder: [], tried: [], beats: [], rival: null, at: 0 });
      redirect(back);
    },
  };
});
