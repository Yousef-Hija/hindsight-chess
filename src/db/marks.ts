/**
 * How the storage is divided into the documents that the devices of an online account share. "game/1abc" is one game,
 * "solves/2026-12-28" are the puzzles of one day. Whatever changes on this device leaves a mark on its document, in the same
 * step as the change itself, so nothing is forgotten when the page closes before it was sent.
 */
import type { Db, StoreName } from './db';

/** Something changed since the document was last sent. */
export interface Mark {
  doc: string;
  /** When, in a number that no other change has. */
  at: number;
}

/** Single values that belong to the account, and the documents they are. */
export const VALUES: Record<string, string> = { plan: 'plan/plan', 'puzzle-rating': 'rating/rating', chesscom: 'link/link' };

/** Stores with something in them that belongs to the account. */
export const SHARED_STORES: readonly StoreName[] = ['games', 'reviews', 'puzzles', 'attempts', 'solves', 'runs', 'mixes', 'feats', 'meta'];

/** Keys of what happened at some time begin with that time in milliseconds, which has 13 digits until the year 2286. */
function dayOf(key: string, letters: number): string | null {
  const at = /^(\d{13})-/.exec(key)?.[1];
  return at ? new Date(Number(at)).toISOString().slice(0, letters) : null;
}

/** The document that an entry belongs to. Null for what stays on the device. */
export function docOf(store: StoreName, key: string): string | null {
  const timed = (kind: string, letters: number): string | null => {
    const day = dayOf(key, letters);
    return day && `${kind}/${day}`;
  };
  switch (store) {
    case 'games': return `game/${key}`;
    case 'reviews': return `review/${key}`;
    // "1abc:23" is a mistake in the game "1abc", "1abc:23:trap" a trap.
    case 'puzzles': return `puzzles/${key.split(':')[0]}`;
    case 'mixes': return `mix/${key}`;
    case 'feats': return `feats/${key.split('-')[0]}`;
    case 'attempts': return timed('answers', 10);
    case 'solves': return timed('solves', 10);
    case 'runs': return timed('runs', 7);
    case 'meta': return VALUES[key] ?? null;
    default: return null;
  }
}

/** Where the announcement of a review is noted that this device has not fetched yet, in the store `sync`. */
export const awayKey = (id: string): string => `away/${id}`;

/** Which of these games were deleted, on this device or on another. Known only for accounts that are online. */
export async function deletedGames(db: Db, ids: readonly string[]): Promise<Set<string>> {
  const notes = await db.getMany<{ gone?: true }>('sync', ids.map((id) => `game/${id}`));
  return new Set(ids.filter((_, i) => notes[i]?.gone));
}

/** Lets deleted games come again, for someone who begins anew. */
export async function forgetDeleted(db: Db): Promise<void> {
  const docs = (await db.keys('sync')).filter((doc) => doc.startsWith('game/'));
  await db.change(['sync'], async (step) => {
    const notes = await Promise.all(docs.map((doc) => step.get<{ gone?: true }>('sync', doc)));
    for (const [i, doc] of docs.entries()) if (notes[i]?.gone) step.delete('sync', doc);
  });
}

let ticks = 0;
export const newMark = (doc: string): Mark => ({ doc, at: Date.now() * 1000 + (ticks++ % 1000) });
/** Marks for the documents of these entries. */
export const marksOf = (store: StoreName, keys: readonly string[]): Mark[] =>
  [...new Set(keys.map((k) => docOf(store, k)))].flatMap((doc) => (doc ? [newMark(doc)] : []));

/** Notes in the store `sync` that aren't about something in the storage: the options, the picture, and what the sync keeps for itself. */
const ASIDE = /^(settings|me|away|stray)\/|^state$/;
/** Marks everything that the server has, for when it was all deleted here. Of some reviews this device has only heard. */
export async function markKnown(db: Db): Promise<void> {
  const docs = (await db.keys('sync')).filter((doc) => !ASIDE.test(doc));
  await db.change(['sync', 'marks'], async (step) => {
    const notes = await Promise.all(docs.map((doc) => step.get<{ hash?: string }>('sync', doc)));
    for (const [i, doc] of docs.entries()) if (notes[i]?.hash) step.put('marks', doc, newMark(doc));
  });
}
