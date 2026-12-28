/** Keeps what is worked out from reviews up to date: the digests on the games, and the training puzzles. */
import { RULES_VERSION } from '@/config/classification';
import { isWhole } from '@/core/review/check';
import { relabel } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import { isCurrent, statusOf } from '@/core/stats/digest';
import type { ColorChar, GameRecord } from '@/core/types';
import { getDb } from '@/db/db';
import { openingBook } from '@/workers/services';
import { useLibrary } from './library';
import { bringReviews, firstLook, isAway, isOnline } from './online';
import { useSettings } from './settings';
import { useTraining } from './training';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The first version of the digest that came with a note of when a review was looked at. */
const SEEN_SINCE = 3;

/** Another device has reviewed the game, but its review can't be had now: `missing` when it hasn't arrived at the server yet. */
export class ReviewAway extends Error {
  readonly why: 'unreachable' | 'missing';
  constructor(why: ReviewAway['why']) {
    super(why);
    this.why = why;
  }
}

/** The review as this device has it. Null when it is missing or damaged. */
async function storedReview(game: GameRecord): Promise<GameReview | null> {
  const stored = await (await getDb()).get<GameReview>('reviews', game.id);
  return stored && isWhole(stored, game.moves.length) ? stored : null;
}

/** A review under today's rules. Other devices work this out by themselves, so they don't have to hear of it. */
async function upToDate(game: GameRecord, stored: GameReview): Promise<GameReview> {
  if (stored.rules >= RULES_VERSION) return stored;
  const book = await openingBook().catch(() => null);
  const review = relabel(game, stored, book);
  // Without the book, book moves are only guessed. That will do for now, but it still counts as old, so the next visit tries again.
  if (!book) return { ...review, rules: stored.rules };
  await (await getDb()).put('reviews', game.id, review, true);
  return review;
}

/**
 * The review of a game under today's rules, fetched from the server if another device has made it. Throws ReviewAway when that
 * doesn't work. A review that is lost for good counts as never made.
 */
export async function openReview(game: GameRecord): Promise<GameReview | null> {
  let stored = await storedReview(game);
  if (isOnline() && (!stored || (await isAway(game.id)))) {
    try {
      await bringReviews([game.id]);
    } catch {
      if (!stored) throw new ReviewAway('unreachable');
    }
    stored = await storedReview(game);
    if (!stored) throw new ReviewAway('missing');
    if (game.userColor) await useTraining.getState().sync(game, stored);
  }
  if (stored) return upToDate(game, stored);
  await useLibrary.getState().update([{ ...game, review: { state: 'none' } }]);
  return null;
}

const FEW = 20;
/** Goes through the reviews of many games. Those that are on other devices only are fetched a few at a time, and left out if that fails. */
async function eachReview(games: readonly GameRecord[], work: (game: GameRecord, review: GameReview) => Promise<void>): Promise<void> {
  for (let i = 0; i < games.length; i += FEW) {
    const part = games.slice(i, i + FEW).map((g) => useLibrary.getState().get(g.id)).filter((g) => g?.review.state === 'done') as GameRecord[];
    if (isOnline()) {
      const missing: string[] = [];
      for (const g of part) if (!(await storedReview(g)) || (await isAway(g.id))) missing.push(g.id);
      await bringReviews(missing).catch(() => {});
    }
    for (const { id } of part) {
      const game = useLibrary.getState().get(id);
      if (game?.review.state !== 'done') continue;
      const stored = await storedReview(game);
      const review = stored ? await upToDate(game, stored) : isOnline() ? null : await openReview(game);
      if (review) await work(game, review);
    }
  }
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
    review: statusOf(review, seen),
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
    const stale = (): GameRecord[] => useLibrary.getState().games.filter((g) => g.review.state === 'done' && !isCurrent(g.review.digest));
    if (!stale().length) return;
    // Another device may have done it already.
    await firstLook();
    await eachReview(stale(), absorb);
  })().finally(() => { refreshing = null; }));
}

/** Records which side the reader played. Their own errors then become puzzles. */
async function chooseSides(games: readonly GameRecord[], sideFor: (g: GameRecord) => ColorChar | null): Promise<void> {
  const changed = games.filter((g) => sideFor(g) !== g.userColor).map((g) => ({ ...g, userColor: sideFor(g) }));
  if (!changed.length) return;
  await useLibrary.getState().update(changed);
  await eachReview(changed, (g, review) => useTraining.getState().sync(g, review));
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
