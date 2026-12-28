/** Puzzles from the reader's games, their schedules, and the session that is running. */
import { create } from 'zustand';
import type { GameReview } from '@/core/review/types';
import type { Answer } from '@/core/training/activity';
import { buildSession, mergePuzzles, puzzlesFrom, type Puzzle, type PuzzleFilter } from '@/core/training/puzzles';
import { isNew, schedule, type Grade } from '@/core/training/schedule';
import type { GameRecord } from '@/core/types';
import { getDb } from '@/db/db';
import { reread } from './reread';
import { redirect, type Route } from './route';

export interface SessionItem {
  puzzle: Puzzle;
  /** First result. Null until it is answered. */
  result: Grade | null;
  /** Shown again because it went wrong earlier in the session. */
  repeat: boolean;
}

export interface TrainingSession {
  title: string;
  filter: PuzzleFilter;
  items: SessionItem[];
  at: number;
  /** Where the end leads. Without it, to the page where sessions are chosen. */
  back?: Route;
}

interface TrainingState {
  loaded: boolean;
  puzzles: Puzzle[];
  log: Answer[];
  session: TrainingSession | null;
  load: () => Promise<void>;
  /** Makes the puzzles of a game match its review. */
  sync: (game: GameRecord, review: GameReview) => Promise<void>;
  forget: (gameIds: string[]) => void;
  /** Takes over what another device or another tab has changed. */
  take: (store: 'puzzles' | 'attempts', keys: string[]) => Promise<void>;
  /** Schedules a puzzle after an answer. Unknown ids are ignored, so Retry can call it for any mistake. */
  record: (puzzleId: string, grade: Grade) => void;
  start: (title: string, filter: PuzzleFilter, back?: Route) => boolean;
  /** Stores the first result of the current puzzle. */
  finish: (grade: Grade) => void;
  next: () => void;
  quit: () => void;
}

export const useTraining = create<TrainingState>((set, get) => ({
  loaded: false,
  puzzles: [],
  log: [],
  session: null,
  load: async () => {
    if (get().loaded) return;
    const db = await getDb();
    const [puzzles, log] = await Promise.all([db.all<Puzzle>('puzzles'), db.all<Answer>('attempts')]);
    set((s) => {
      // Keep anything added while storage was opening.
      const have = new Set(s.puzzles.map((p) => p.id));
      return s.loaded ? s : { loaded: true, puzzles: [...s.puzzles, ...puzzles.filter((p) => !have.has(p.id))], log: [...log, ...s.log].sort((a, b) => a.at - b.at) };
    });
  },
  sync: async (game, review) => {
    await get().load();
    const { keep, gone } = mergePuzzles(get().puzzles.filter((p) => p.gameId === game.id), puzzlesFrom(game, review, Date.now()));
    set((s) => ({ puzzles: [...s.puzzles.filter((p) => p.gameId !== game.id), ...keep] }));
    const db = await getDb();
    await db.putMany('puzzles', keep.map((p) => [p.id, p]));
    if (gone.length) await db.delete('puzzles', gone);
  },
  forget: (gameIds) => {
    const out = new Set(gameIds);
    set((s) => ({ puzzles: s.puzzles.filter((p) => !out.has(p.gameId)) }));
  },
  take: async (store, keys) => {
    await get().load();
    if (store === 'puzzles') set({ puzzles: await reread('puzzles', keys, () => get().puzzles, (p) => p.id) });
    else set({ log: (await reread('attempts', keys, () => get().log, (a) => a.id)).sort((a, b) => a.at - b.at) });
  },
  record: (puzzleId, grade) => {
    const now = Date.now();
    const p = get().puzzles.find((x) => x.id === puzzleId);
    if (!p) return;
    // Practising ahead of time never stretches the gap, but forgetting always counts.
    const counts = isNew(p.schedule) || !p.schedule.interval || p.schedule.due <= now || grade === 'again';
    const updated: Puzzle = counts ? { ...p, schedule: schedule(p.schedule, grade, now) } : p;
    const answer: Answer = { id: `${now}-${puzzleId}`, puzzleId, kind: p.kind, theme: p.theme, grade, at: now };
    set((s) => ({ puzzles: s.puzzles.map((x) => (x.id === puzzleId ? updated : x)), log: [...s.log, answer] }));
    void getDb().then(async (db) => {
      await db.put('puzzles', puzzleId, updated);
      await db.put('attempts', answer.id, answer);
    });
  },
  start: (title, filter, back) => {
    const picked = buildSession(get().puzzles, Date.now(), filter);
    if (!picked.length) return false;
    set({ session: { title, filter, back, at: 0, items: picked.map((puzzle) => ({ puzzle, result: null, repeat: false })) } });
    return true;
  },
  finish: (grade) => {
    const s = get().session;
    const item = s?.items[s.at];
    if (!s || !item || item.result) return;
    get().record(item.puzzle.id, grade);
    const items = s.items.map((x, i) => (i === s.at ? { ...x, result: grade } : x));
    // A puzzle that went wrong comes round once more before the session ends.
    if (grade === 'again' && !item.repeat) items.push({ puzzle: item.puzzle, result: null, repeat: true });
    set({ session: { ...s, items } });
  },
  next: () => set((s) => (s.session ? { session: { ...s.session, at: s.session.at + 1 } } : s)),
  quit: () => {
    const back = get().session?.back;
    set({ session: null });
    if (back) redirect(back);
  },
}));
