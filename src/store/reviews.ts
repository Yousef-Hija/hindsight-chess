/** The review queue. One game is reviewed at a time, with every engine worker on it. */
import { create } from 'zustand';
import { isAbort } from '@/core/engine/client';
import { reviewGame } from '@/core/review/run';
import type { ReviewProgress } from '@/core/review/progress';
import type { Score } from '@/core/review/types';
import { getDb } from '@/db/db';
import { releaseReviewPool, reviewPool } from '@/workers/engine';
import { maia } from '@/workers/maia';
import { evalCache, openingBook } from '@/workers/services';
import { tryThreads } from '@/workers/threads';
import { absorb } from './derived';
import { useLibrary } from './library';
import { useSession } from './session';
import { useSettings, type DepthPreset } from './settings';

export interface ReviewJob {
  gameId: string;
  preset: DepthPreset;
  state: 'queued' | 'running' | 'failed';
  progress: ReviewProgress | null;
  /** Filled in as positions finish, for the graph. */
  scores: (Score | null)[];
  error?: string;
}

interface ReviewsState {
  jobs: Record<string, ReviewJob>;
  /** Game ids waiting or running, in order. */
  queue: string[];
  /** Progress through everything asked for since the queue was last empty. */
  batch: { wanted: number; finished: number; startedAt: number };
  start: (gameId: string, preset?: DepthPreset) => void;
  startMany: (gameIds: string[], preset?: DepthPreset) => void;
  cancel: (gameId: string) => void;
  cancelAll: () => void;
}

const controls = new Map<string, AbortController>();
let working = false;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

export const useReviews = create<ReviewsState>((set, get) => {
  const patch = (id: string, change: Partial<ReviewJob>) =>
    set((s) => (s.jobs[id] ? { jobs: { ...s.jobs, [id]: { ...s.jobs[id], ...change } } } : s));
  const drop = (id: string) =>
    set((s) => {
      const jobs = { ...s.jobs };
      delete jobs[id];
      return { jobs, queue: s.queue.filter((q) => q !== id) };
    });
  const count = (change: { wanted?: number; finished?: number }) =>
    set((s) => ({ batch: { ...s.batch, wanted: s.batch.wanted + (change.wanted ?? 0), finished: s.batch.finished + (change.finished ?? 0) } }));
  /** Marks the game so the list can offer to resume, on this device. A finished review keeps its status while a deeper one runs. */
  const markPartial = async (id: string, preset: DepthPreset, done: number, total: number) => {
    const game = useLibrary.getState().get(id);
    if (game && game.review.state !== 'done') await useLibrary.getState().update([{ ...game, review: { state: 'partial', preset, done, total } }], true);
  };

  const run = async (id: string): Promise<void> => {
    const job = get().jobs[id];
    const game = useLibrary.getState().get(id);
    if (!job || !game) return drop(id);
    const control = new AbortController();
    controls.set(id, control);
    const total = game.moves.length + 1;
    patch(id, { state: 'running', scores: Array(total).fill(null) });
    await markPartial(id, job.preset, 0, total);
    try {
      const [cache, book] = await Promise.all([evalCache(), openingBook(), tryThreads()]);
      let waiting: (Score | null)[] | null = null;
      const review = await reviewGame(game, { pool: reviewPool(), cache, book, maia }, {
        preset: job.preset,
        signal: control.signal,
        onProgress: (progress) => patch(id, { progress }),
        onPosition: (i, e) => {
          // Cached positions can arrive by the dozen in one tick. Batch them into one render.
          if (!waiting) {
            waiting = [...(get().jobs[id]?.scores ?? [])];
            queueMicrotask(() => {
              if (waiting) patch(id, { scores: waiting });
              waiting = null;
            });
          }
          waiting[i] = e.score;
        },
      });
      await (await getDb()).put('reviews', id, review);
      const current = useLibrary.getState().get(id);
      // The game may have been deleted while its review ran.
      if (current) await absorb(current, review);
      count({ finished: 1 });
      drop(id);
      const session = useSession.getState();
      if (session.game?.id === id) session.setReview(review);
    } catch (e) {
      if (isAbort(e) || control.signal.aborted) {
        const scores = get().jobs[id]?.scores ?? [];
        count({ wanted: -1 });
        drop(id);
        await markPartial(id, job.preset, scores.filter(Boolean).length, total);
      } else patch(id, { state: 'failed', error: e instanceof Error ? e.message : 'The review stopped unexpectedly' });
    } finally {
      controls.delete(id);
    }
  };

  const pump = async (): Promise<void> => {
    if (working) return;
    working = true;
    clearTimeout(idleTimer);
    for (;;) {
      const next = get().queue.find((id) => get().jobs[id]?.state === 'queued');
      if (!next) break;
      await run(next);
      set((s) => ({ queue: s.queue.filter((q) => q !== next) }));
    }
    working = false;
    // Give the workers' memory back once nothing has needed them for a while.
    idleTimer = setTimeout(releaseReviewPool, 60_000);
  };

  return {
    jobs: {},
    queue: [],
    batch: { wanted: 0, finished: 0, startedAt: 0 },
    start: (gameId, preset) => get().startMany([gameId], preset),
    startMany: (ids, preset = useSettings.getState().preset) => {
      set((s) => {
        const jobs = { ...s.jobs };
        const queue = [...s.queue];
        for (const id of ids) {
          if (jobs[id] && jobs[id].state !== 'failed') continue;
          jobs[id] = { gameId: id, preset, state: 'queued', progress: null, scores: [] };
          if (!queue.includes(id)) queue.push(id);
        }
        const added = queue.length - s.queue.length;
        const batch = s.queue.length ? { ...s.batch, wanted: s.batch.wanted + added } : { wanted: added, finished: 0, startedAt: Date.now() };
        return { jobs, queue, batch };
      });
      void pump();
    },
    cancel: (id) => {
      const control = controls.get(id);
      if (control) return control.abort();
      if (get().jobs[id]?.state === 'queued') count({ wanted: -1 });
      drop(id);
    },
    cancelAll: () => {
      const { queue } = get();
      // Drop the waiting ones first so none of them starts when the running one stops.
      for (const id of queue) if (!controls.has(id)) get().cancel(id);
      for (const c of controls.values()) c.abort();
    },
  };
});
