/** Brings the screens up to date with entries that another device or another tab has changed. */
import type { GameReview } from '@/core/review/types';
import { getDb, type StoreName, type Touch } from '@/db/db';
import { useFeats } from '@/store/feats';
import { useLibrary } from '@/store/library';
import { PLAN_KEY, usePlan } from '@/store/plan';
import { RATING_KEY, usePractice } from '@/store/practice';
import { LINK_KEY, useProfile } from '@/store/profile';
import { useSession } from '@/store/session';
import { useTraining } from '@/store/training';

const TAKE: Partial<Record<StoreName, (keys: string[]) => Promise<unknown>>> = {
  games: (ids) => useLibrary.getState().take(ids),
  puzzles: (ids) => useTraining.getState().take('puzzles', ids),
  attempts: (ids) => useTraining.getState().take('attempts', ids),
  solves: (keys) => usePractice.getState().take('solves', keys),
  runs: (ids) => usePractice.getState().take('runs', ids),
  mixes: (ids) => usePractice.getState().take('mixes', ids),
  feats: (ids) => useFeats.getState().take(ids),
  meta: (keys) => Promise.all([
    keys.includes(PLAN_KEY) && usePlan.getState().take(),
    keys.includes(RATING_KEY) && usePractice.getState().take('meta', []),
    keys.includes(LINK_KEY) && useProfile.getState().take(),
  ]),
};

export async function refresh(touched: readonly Touch[]): Promise<void> {
  const keys = new Map<StoreName, string[]>();
  for (const t of touched) keys.set(t.store, [...(keys.get(t.store) ?? []), ...t.keys]);
  await Promise.all([...keys].map(([store, list]) => TAKE[store]?.(list)));
  // The review of the game on the board.
  const { game, review } = useSession.getState();
  if (!game || !keys.get('reviews')?.includes(game.id)) return;
  const stored = await (await getDb()).get<GameReview>('reviews', game.id);
  if (stored && stored.at !== review?.at && useSession.getState().game?.id === game.id) useSession.getState().setReview(stored);
}
