import { create } from 'zustand';
import { getDb } from '@/db/db';
import { Shelf } from '@/core/pgn/shelf';
import type { GameRecord } from '@/core/types';
import { reread } from './reread';
import { useTraining } from './training';

interface LibraryState {
  loaded: boolean;
  persistent: boolean;
  games: GameRecord[];
  load: () => Promise<void>;
  /** Adds games, keeping existing reviews when a game is imported again. Returns them as they are stored. */
  add: (games: GameRecord[]) => Promise<GameRecord[]>;
  /** `quiet` for what other devices don't have to hear about. */
  update: (games: GameRecord[], quiet?: boolean) => Promise<void>;
  remove: (ids: string[]) => Promise<void>;
  get: (id: string) => GameRecord | undefined;
  /** Takes over what another device or another tab has changed. */
  take: (ids: string[]) => Promise<void>;
}

const newestFirst = (a: GameRecord, b: GameRecord) => b.playedAt - a.playedAt || b.importedAt - a.importedAt;

export const useLibrary = create<LibraryState>((set, get) => ({
  loaded: false,
  persistent: true,
  games: [],
  load: async () => {
    if (get().loaded) return;
    const db = await getDb();
    const stored = await db.all<GameRecord>('games');
    // Keep anything added while storage was opening.
    set((s) => {
      const have = new Set(s.games.map((g) => g.id));
      return { loaded: true, persistent: db.persistent, games: [...s.games, ...stored.filter((g) => !have.has(g.id))].sort(newestFirst) };
    });
  },
  add: async (incoming) => {
    const shelf = new Shelf(get().games);
    const saved = incoming.map((g) => shelf.add(g));
    set({ games: shelf.games.sort(newestFirst) });
    await (await getDb()).putMany('games', saved.map((g) => [g.id, g]));
    return saved;
  },
  update: async (games, quiet) => {
    const changed = new Map(games.map((g) => [g.id, g]));
    set((s) => ({ games: s.games.map((g) => changed.get(g.id) ?? g) }));
    await (await getDb()).putMany('games', games.map((g) => [g.id, g]), quiet);
  },
  remove: async (ids) => {
    const gone = new Set(ids);
    set((s) => ({ games: s.games.filter((g) => !gone.has(g.id)) }));
    useTraining.getState().forget(ids);
    const db = await getDb();
    await db.delete('games', ids);
    await db.delete('reviews', ids);
    const puzzles = await db.all<{ id: string; gameId: string }>('puzzles');
    await db.delete('puzzles', puzzles.filter((p) => gone.has(p.gameId)).map((p) => p.id));
  },
  get: (id) => get().games.find((g) => g.id === id),
  take: async (ids) => {
    await get().load();
    set({ games: (await reread('games', ids, () => get().games, (g) => g.id)).sort(newestFirst) });
  },
}));
