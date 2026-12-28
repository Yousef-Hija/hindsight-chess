/** Results of problems and endings: how each one went, by its id. */
import { create } from 'zustand';
import type { Outcome } from '@/core/puzzles/log';
import { getDb } from '@/db/db';
import { reread } from './reread';

export interface Feat {
  /** "mate2-k3x9q" for a problem, "endgame-lucena" for an ending. */
  id: string;
  best: Outcome;
  last: Outcome;
  /** Attempts so far. */
  n: number;
  /** When it was last tried, and when it was first solved. */
  at: number;
  solvedAt?: number;
  /** Time of the latest attempt, in milliseconds. */
  ms: number;
  /** A mate: moves more than the shortest way takes, at best. */
  over?: number;
  /** A quiz: most right answers in a row. */
  row?: number;
}

type Extra = Pick<Feat, 'over' | 'row'>;
const least = (a?: number, b?: number): number | undefined => (a === undefined ? b : b === undefined ? a : Math.min(a, b));
/** The best of two results, without empty fields. */
function bestExtra(a: Extra, b: Extra): Extra {
  const over = least(a.over, b.over);
  const row = a.row === undefined && b.row === undefined ? undefined : Math.max(a.row ?? 0, b.row ?? 0);
  return { ...(over !== undefined ? { over } : {}), ...(row !== undefined ? { row } : {}) };
}

const WORTH: Record<Outcome, number> = { bad: 0, help: 1, good: 2 };
const better = (a: Outcome, b: Outcome): Outcome => (WORTH[a] >= WORTH[b] ? a : b);

/** What two browsers know about the same task. */
export function mergeFeats(a: Feat, b: Feat): Feat {
  const [late, early] = a.at >= b.at ? [a, b] : [b, a];
  const times = [a.solvedAt, b.solvedAt].filter((t) => t !== undefined);
  return { ...late, best: better(late.best, early.best), n: Math.max(a.n, b.n), ...(times.length ? { solvedAt: Math.min(...times) } : {}), ...bestExtra(a, b) };
}

interface FeatState {
  loaded: boolean;
  feats: ReadonlyMap<string, Feat>;
  load: () => Promise<void>;
  reload: () => Promise<void>;
  record: (id: string, result: Outcome, ms: number, extra?: Extra) => void;
  /** Takes over what another device or another tab has changed. */
  take: (ids: string[]) => Promise<void>;
}

export const useFeats = create<FeatState>((set, get) => ({
  loaded: false,
  feats: new Map(),
  load: async () => {
    if (get().loaded) return;
    const stored = await (await getDb()).all<Feat>('feats');
    set((s) => (s.loaded ? s : { loaded: true, feats: new Map([...stored.map((f) => [f.id, f] as const), ...s.feats]) }));
  },
  reload: () => {
    set({ loaded: false, feats: new Map() });
    return get().load();
  },
  record: (id, result, ms, extra = {}) => {
    const at = Date.now();
    const old = get().feats.get(id);
    const solvedAt = old?.solvedAt ?? (result === 'bad' ? undefined : at);
    const feat: Feat = { id, best: old ? better(old.best, result) : result, last: result, n: (old?.n ?? 0) + 1, at, ...(solvedAt ? { solvedAt } : {}), ms: Math.round(ms), ...bestExtra(old ?? {}, extra) };
    set((s) => ({ feats: new Map(s.feats).set(id, feat) }));
    void getDb().then((db) => db.put('feats', id, feat));
  },
  take: async (ids) => {
    await get().load();
    const all = await reread('feats', ids, () => [...get().feats.values()], (f) => f.id);
    set({ feats: new Map(all.map((f) => [f.id, f])) });
  },
}));
