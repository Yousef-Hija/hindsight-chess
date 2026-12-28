/** The reader's training plan: this week's tasks, the weeks before, the time there is, and the rating to aim for. */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { gather, type PlanData } from '@/core/plan/gather';
import { endOf, makeWeek, midnightOf, swapTask, weekShare, type PlanWeek } from '@/core/plan/week';
import { getDb } from '@/db/db';
import { shelf } from '@/workers/puzzles';
import { useCareer } from './career';
import { useFeats } from './feats';
import { useLibrary } from './library';
import { firstLook } from './online';
import { usePractice } from './practice';
import { useTraining } from './training';

export interface PastWeek {
  from: number;
  to: number;
  /** Tasks that were finished, of so many, and the share of everything that was done. */
  done: number;
  of: number;
  share: number;
  focus: string[];
}

export interface Goal {
  /** Which rating it is about: "chesscom-rapid". */
  line: string;
  rating: number;
  /** The rating when the goal was set, and when that was. */
  start: number;
  at: number;
}

export interface StoredPlan {
  /** Minutes a day. */
  minutes: number;
  week: PlanWeek | null;
  /** Oldest first. */
  past: PastWeek[];
  goal: Goal | null;
}

interface PlanState extends StoredPlan {
  loaded: boolean;
  load: () => Promise<void>;
  reload: () => Promise<void>;
  /** Begins a week. The one before is filed with what came of it. */
  begin: (data: PlanData, minutes?: number) => void;
  /** Puts another task in the place of one. */
  swap: (data: PlanData, id: string) => void;
  setGoal: (goal: Goal | null) => void;
  /** Takes over what another device or another tab has changed. */
  take: () => Promise<void>;
}

export const PLAN_KEY = 'plan';
export const MINUTES = [10, 20, 30, 45, 60] as const;
const EMPTY: StoredPlan = { minutes: 20, week: null, past: [], goal: null };
const KEEP_WEEKS = 60;
/** A week that was given up right after it began isn't worth a line. */
const MIN_WEEK = 86_400_000;

export const usePlan = create<PlanState>((set, get) => {
  const keep = (change: Partial<StoredPlan>): void => {
    set(change);
    const { minutes, week, past, goal } = get();
    void getDb().then((db) => db.put<StoredPlan>('meta', PLAN_KEY, { minutes, week, past, goal }));
  };
  return {
    ...EMPTY,
    loaded: false,
    load: async () => {
      if (get().loaded) return;
      const stored = await (await getDb()).get<StoredPlan>('meta', PLAN_KEY);
      set((s) => (s.loaded ? s : { ...EMPTY, ...(s.week || s.goal ? s : stored), loaded: true }));
    },
    reload: () => {
      set({ ...EMPTY, loaded: false });
      return get().load();
    },
    begin: (data, minutes = get().minutes) => {
      const { week, past } = get();
      const before = week && data.now - week.from >= MIN_WEEK ? [{ from: week.from, to: Math.min(data.now, endOf(week)), focus: week.focus.map((f) => f.title), ...weekShare(week, data.logs, data.now) }] : [];
      keep({ minutes, week: makeWeek({ ...data.input, minutes, before: week?.focus.map((f) => f.id) }), past: [...past, ...before].slice(-KEEP_WEEKS) });
    },
    swap: (data, id) => {
      const { week, minutes } = get();
      if (week) keep({ week: swapTask(week, id, { ...data.input, minutes }) });
    },
    setGoal: (goal) => keep({ goal }),
    take: async () => {
      await get().load();
      const before = get();
      const stored = await (await getDb()).get<StoredPlan>('meta', PLAN_KEY);
      if (get() === before) set({ ...EMPTY, ...stored });
    },
  };
});

/** Today's midnight. Changes when the page is still open the next morning. */
function useToday(): number {
  const [today, setToday] = useState(() => midnightOf(Date.now()));
  useEffect(() => {
    const look = () => setToday(midnightOf(Date.now()));
    const timer = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, []);
  return today;
}

/** Everything the plan is made from and measured by. Null until it is loaded. Follows every change. */
export function usePlanData(): PlanData | null {
  const career = useCareer();
  const library = useLibrary((s) => s.games);
  const { log, rating, runs, loaded } = usePractice();
  const feats = useFeats((s) => s.feats);
  const answers = useTraining((s) => s.log);
  const mistakes = useTraining((s) => s.puzzles.filter((p) => p.kind === 'mistake').length);
  const [openings, setOpenings] = useState<ReadonlySet<string> | null>(null);
  const today = useToday();
  useEffect(() => {
    void Promise.all([usePractice.getState().load(), useFeats.getState().load(), useTraining.getState().load(), usePlan.getState().load()]);
    let live = true;
    // Without the list of openings the plan gets by with general puzzles.
    void shelf.index().then((i) => i.openings, () => []).then((list) => live && setOpenings(new Set(list)));
    return () => { live = false; };
  }, []);
  const ready = career.ready && loaded && openings !== null;
  return useMemo(() => (ready ? gather({ career: career.list, library, solves: log, puzzleRating: rating.value, feats, answers, runs, mistakes, openings }, Date.now()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, career.list, library, log, rating.value, feats, answers, runs, mistakes, openings, today]);
}

/** Begins the next week by itself once one is over. */
export function useNewWeek(data: PlanData | null): void {
  const week = usePlan((s) => s.week);
  useEffect(() => {
    if (!data || !week || data.now < endOf(week)) return;
    let live = true;
    // Another device may have begun it already.
    void firstLook().then(() => live && usePlan.getState().week === week && usePlan.getState().begin(data));
    return () => { live = false; };
  }, [data, week]);
}
