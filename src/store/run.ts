/** A row of puzzles: where they come from, what happened so far, and what comes next. */
import { create } from 'zustand';
import { latest, missed, puzzleOf, type Mode, type Outcome } from '@/core/puzzles/log';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { fits, HIGHEST, LOWEST, shuffle, type PuzzleQuery } from '@/core/puzzles/shelf';
import { shelf } from '@/workers/puzzles';
import { usePractice } from './practice';
import { navigate, redirect, type Route } from './route';

export interface RunItem {
  puzzle: RatedPuzzle;
  result: Outcome | null;
  ms: number;
  /** Change of the own rating. */
  change: number | null;
}

export interface RunPlan {
  mode: Mode;
  title: string;
  /** Where closing leads. */
  back: Route;
  /** What to draw from. Without it, `puzzles` is all there is. */
  query?: PuzzleQuery;
  /** The level follows the own rating, this many points above or below. */
  follow?: number;
  puzzles?: RatedPuzzle[];
  /** Ends after this many. Without it, puzzles keep coming. */
  count?: number;
  /** Seconds for each puzzle. */
  seconds?: number;
  /** The theme all of them share, which may be named from the start. */
  theme?: string;
  /** For the puzzle of the day: which day. */
  day?: number;
}

interface RunState {
  plan: RunPlan | null;
  items: RunItem[];
  at: number;
  loading: boolean;
  error: string | null;
  /** Nothing is left that fits. */
  dry: boolean;
  start: (plan: RunPlan) => void;
  /** Loads more puzzles when the last one is near. */
  refill: () => Promise<void>;
  finish: (result: Outcome, ms: number) => void;
  next: () => void;
  close: () => void;
}

/** Puzzles fetched at once, and how many should always be ready. */
const BATCH = 6;
const READY = 2;
/** Distance to the wanted level, in steps until enough is found. */
const REACH = [75, 150, 300, 700];

/** Puzzles of all kinds around a level: mostly well-liked ones from the mixed packs, some from the shelves of single themes. */
async function mixed(level: number, count: number, skip: ReadonlySet<string>): Promise<RatedPuzzle[]> {
  const { ladders } = await shelf.index();
  const at = Math.max(LOWEST, Math.min(HIGHEST - 200, level));
  for (const reach of REACH) {
    const query = { from: at - reach, to: at + reach };
    const pack = await shelf.read(`ladder-${Math.floor(Math.random() * ladders)}`);
    const liked = shuffle(pack.filter((p) => fits(query, p) && !skip.has(p.id))).slice(0, count - 1);
    const rest = await shelf.draw(query, count - liked.length, new Set([...skip, ...liked.map((p) => p.id)]));
    const all = shuffle([...liked, ...rest]);
    if (all.length >= count) return all;
  }
  return [];
}

export const useRun = create<RunState>((set, get) => ({
  plan: null,
  items: [],
  at: 0,
  loading: false,
  error: null,
  dry: false,
  start: (plan) => {
    set({ plan, items: (plan.puzzles ?? []).map((puzzle) => ({ puzzle, result: null, ms: 0, change: null })), at: 0, loading: false, error: null, dry: !plan.query && plan.follow === undefined });
    void get().refill();
    navigate({ screen: 'solve' });
  },
  refill: async () => {
    const { plan, items, at, loading, dry } = get();
    if (!plan || loading || dry || items.length - at > READY || (plan.count && items.length >= plan.count)) return;
    set({ loading: true, error: null });
    try {
      await usePractice.getState().load();
      const { log, rating } = usePractice.getState();
      const known = latest(log);
      const skip = new Set([...known.keys(), ...items.map((x) => x.puzzle.id)]);
      const want = Math.min(BATCH, plan.count ? plan.count - items.length : BATCH);
      let found: RatedPuzzle[];
      if (plan.follow !== undefined && !plan.query?.themes?.length && !plan.query?.opening) found = await mixed(rating.value + plan.follow, want, skip);
      else {
        const query = plan.follow === undefined ? plan.query! : { ...plan.query!, from: rating.value + plan.follow - 150, to: rating.value + plan.follow + 150 };
        found = await shelf.draw(query, want, skip);
        // Rather a bit easier or harder than the same ones again.
        if (plan.follow !== undefined && found.filter((p) => !skip.has(p.id)).length < want) found = await shelf.draw({ ...query, from: query.from - 300, to: query.to + 300 }, want, skip);
      }
      if (get().plan !== plan) return;
      const here = new Set(items.map((x) => x.puzzle.id));
      const fresh = found.filter((p) => !here.has(p.id)).sort((a, b) => a.rating - b.rating);
      set((s) => ({ loading: false, dry: fresh.length < want, items: [...s.items, ...fresh.map((puzzle) => ({ puzzle, result: null, ms: 0, change: null }))] }));
    } catch (e) {
      if (get().plan === plan) set({ loading: false, error: e instanceof Error ? e.message : 'The puzzles could not be loaded' });
    }
  },
  finish: (result, ms) => {
    const { plan, items, at } = get();
    const item = items[at];
    if (!plan || !item || item.result) return;
    const change = usePractice.getState().record(item.puzzle, plan.mode, result, ms, plan.day);
    set({ items: items.map((x, i) => (i === at ? { ...x, result, ms, change } : x)) });
    void get().refill();
  },
  next: () => {
    set((s) => ({ at: s.at + 1 }));
    void get().refill();
  },
  close: () => {
    const back = get().plan?.back ?? { screen: 'puzzles' as const };
    set({ plan: null, items: [], at: 0, loading: false, error: null, dry: false });
    redirect(back);
  },
}));

// ---- the usual ways to start one ------------------------------------------------------------------------

const HUB: Route = { screen: 'puzzles' };

/** Rated puzzles of all kinds. */
export const startRated = (follow: number, back: Route = HUB): void => useRun.getState().start({ mode: 'rated', title: 'Rated puzzles', back, follow });

/** Tries again what went wrong before. */
export function startMissed(count = 10): void {
  const puzzles = missed(usePractice.getState().log).slice(0, count).map(puzzleOf);
  if (puzzles.length) useRun.getState().start({ mode: 'again', title: 'Second try', back: HUB, puzzles });
}

/** One puzzle, picked from a list. */
export const openPuzzle = (puzzle: RatedPuzzle, title: string, back: Route, theme?: string): void => useRun.getState().start({ mode: 'set', title, back, puzzles: [puzzle], theme });
