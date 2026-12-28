/** Keeps what is worked out from reviews up to date: the digests on the games, and the training puzzles. */
import { RULES_VERSION } from '@/config/classification';
import { isWhole } from '@/core/review/check';
import { relabel } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import { digestOf, isCurrent } from '@/core/stats/digest';
import type { ColorChar, GameRecord } from '@/core/types';
import { getDb } from '@/db/db';
import { openingBook } from '@/workers/services';
import { useLibrary } from './library';
import { useSettings } from './settings';
import { useTraining } from './training';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The first version of the digest that came with a note of when a review was looked at. */
const SEEN_SINCE = 3;

/** The stored review of a game under today's rules. When it is missing or damaged, the game counts as not reviewed again. */
export async function openReview(game: GameRecord): Promise<GameReview | null> {
  const db = await getDb();
  const stored = await db.get<GameReview>('reviews', game.id);
  if (!stored || !isWhole(stored, game.moves.length)) {
    await useLibrary.getState().update([{ ...game, review: { state: 'none' } }]);
    return null;
  }
  if (stored.rules === RULES_VERSION) return stored;
  const book = await openingBook().catch(() => null);
  const review = relabel(game, stored, book);
  // Without the book, book moves are only guessed. That will do for now, but it still counts as old, so the next visit tries again.
  if (!book) return { ...review, rules: stored.rules };
  await db.put('reviews', game.id, review);
  return review;
}

/** Files a finished review: its summary goes on the game, its errors and traps become puzzles. */
export async function absorb(game: GameRecord, review: GameReview): Promise<void> {
  // A game that is reviewed again was still looked at. Before the app kept track, reviews were made for a look.
  const old = game.review.state === 'done' ? game.review : null;
  const seen = old?.seen ?? (old && (old.digest?.version ?? 0) < SEEN_SINCE ? old.at : undefined);
  await useLibrary.getState().update([{
    ...game,
    eco: game.eco ?? review.opening?.eco,
    opening: review.opening?.name ?? game.opening,
    review: { state: 'done', preset: review.preset, at: review.at, white: review.sides.w.accuracy, black: review.sides.b.accuracy, digest: digestOf(review), ...(seen ? { seen } : {}) },
  }]);
  await useTraining.getState().sync(game, review);
}

/** Remembers that the reader has opened a review. The plan counts these. */
export async function markSeen(id: string, now = Date.now()): Promise<void> {
  const game = useLibrary.getState().get(id);
  if (game?.review.state === 'done' && !game.review.seen) await useLibrary.getState().update([{ ...game, review: { ...game.review, seen: now } }]);
}

let refreshing: Promise<void> | null = null;

/** Brings reviews made by an older version of the app up to date. Does nothing when all are current. */
export function refreshDerived(): Promise<void> {
  return (refreshing ??= (async () => {
    await useLibrary.getState().load();
    await useTraining.getState().load();
    const stale = useLibrary.getState().games.filter((g) => g.review.state === 'done' && !isCurrent(g.review.digest));
    for (const { id } of stale) {
      const game = useLibrary.getState().get(id);
      const review = game && (await openReview(game));
      if (review) await absorb(game, review);
    }
  })().finally(() => { refreshing = null; }));
}

/** Records which side the reader played. Their own errors then become puzzles. */
async function chooseSides(games: readonly GameRecord[], sideFor: (g: GameRecord) => ColorChar | null): Promise<void> {
  const changed = games.filter((g) => sideFor(g) !== g.userColor).map((g) => ({ ...g, userColor: sideFor(g) }));
  if (!changed.length) return;
  await useLibrary.getState().update(changed);
  for (const g of changed) {
    const review = g.review.state === 'done' && (await openReview(g));
    if (review) await useTraining.getState().sync(g, review);
  }
}

export async function chooseSide(id: string, color: ColorChar | null): Promise<void> {
  const game = useLibrary.getState().get(id);
  if (game) await chooseSides([game], () => color);
}

/** Which side `name` had, or null when it played neither or both. */
const sideOf = (g: GameRecord, name: string): ColorChar | null => {
  const [w, b] = [same(g.white.name, name), same(g.black.name, name)];
  return w === b ? null : w ? 'w' : 'b';
};

/** The side the reader had, going by their usernames. */
export const ownSide = (g: GameRecord): ColorChar | null => useSettings.getState().usernames.map((name) => sideOf(g, name)).find(Boolean) ?? null;

/** Whether the reader still has to say which side was theirs. "None of these" answers for every game imported until then. */
export const sideUnknown = (g: GameRecord, strangersUntil: number): boolean => !g.userColor && g.source !== 'sample' && g.importedAt > strangersUntil;

/** Adds a username and claims every game it played. Returns how many games that is. */
export async function claimName(name: string): Promise<number> {
  useSettings.getState().addUsername(name);
  const mine = useLibrary.getState().games.filter((g) => !g.userColor && sideOf(g, name));
  await chooseSides(mine, (g) => sideOf(g, name));
  return mine.length;
}

/** Removes a username. Its games are no longer the reader's, unless another name of theirs played too. */
export async function dropName(name: string): Promise<void> {
  useSettings.getState().removeUsername(name);
  const theirs = useLibrary.getState().games.filter((g) => g.source !== 'played' && g.userColor && g.userColor === sideOf(g, name));
  await chooseSides(theirs, ownSide);
}
