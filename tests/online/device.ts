/** Another device in the tests for online accounts: just the storage and the sync engine, without an app around them. */
import { readFileSync } from 'node:fs';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { MemoryBackend, setMarking, type StoreName, type Touch } from '@/db/db';
import { createApi, type Pass } from '@/online/api';
import { KINDS, type Kind } from '@/online/docs';
import { createSync, type Remote } from '@/online/sync';
import { addressOf } from '../../supabase/functions/account/names';
import type { Host } from './host';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
export const trap = read('trap');
export const opera = read('opera');
export const done = (g: GameRecord, r: GameReview, extra: object = {}): GameRecord => ({ ...g, review: { state: 'done', preset: r.preset, at: r.at, white: 80, black: 70, ...extra } });
export const plain = (id: string, change: Partial<GameRecord> = {}): GameRecord => ({ ...trap.game, id, userColor: null, review: { state: 'none' }, ...change });

/** A document outside the storage, like the options. */
export function watched(start: Record<string, unknown>): Kind & { now: Record<string, unknown> } {
  const kind = {
    now: start, watched: true as const,
    read: async () => kind.now,
    write: async (_s: unknown, _id: string, next: unknown) => { kind.now = next as Record<string, unknown>; return []; },
    out: (x: unknown) => x, into: (x: unknown) => x as never, base: (x: unknown) => x,
    merge: (here: Record<string, unknown>, there: Record<string, unknown>, base: unknown) => (base ? { ...there, ...here } : { ...here, ...there }),
  };
  return kind;
}

/** A device that has just been signed in. */
export async function deviceOf(host: Host, account: string, password: string, options: Record<string, unknown> = { theme: 'dark' }) {
  const db = new MemoryBackend();
  setMarking(true);
  const api = createApi(host);
  const { access }: Pass = await api.signIn(await addressOf(account), password);
  const touched: Touch[] = [];
  const sent: string[][] = [];
  const settings = watched(options);
  const remote: Remote = {
    pull: (since) => api.pull(since, access),
    fetch: (kind, ids) => api.fetch(kind, ids, access),
    push: (since, changes) => {
      sent.push(changes.map((c) => `${c.k}/${c.i}${c.d === null ? ' gone' : ''}`));
      return api.push(since, changes, access);
    },
  };
  const sync = createSync({ db, remote, kinds: { ...KINDS, settings }, hooks: { changed: (t) => void touched.push(...t), progress: () => {} } });
  return { db, sync, settings, touched, sent, api, pass: access, get: <T>(store: StoreName, key: string) => db.get<T>(store, key) };
}
export type Device = Awaited<ReturnType<typeof deviceOf>>;
