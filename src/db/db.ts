/**
 * Browser storage. Uses IndexedDB, and falls back to memory when it is unavailable (private windows,
 * sandboxed frames) so the app still works for the session.
 */
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { SPACE, spaced } from './space';

/**
 * `puzzles` and `attempts` belong to the reader's own mistakes, `solves`, `runs` and `mixes` to rated puzzles, and `feats` to
 * problems and endgames. `archives` holds lists of games from chess sites, a month at a time. `meta` holds single values.
 */
export type StoreName = 'games' | 'reviews' | 'evals' | 'puzzles' | 'attempts' | 'solves' | 'runs' | 'mixes' | 'feats' | 'archives' | 'meta';

export interface Db {
  readonly persistent: boolean;
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]>;
  all<T>(store: StoreName): Promise<T[]>;
  put<T>(store: StoreName, key: string, value: T): Promise<void>;
  putMany<T>(store: StoreName, entries: [string, T][]): Promise<void>;
  delete(store: StoreName, keys: string[]): Promise<void>;
  clear(store: StoreName): Promise<void>;
  count(store: StoreName): Promise<number>;
  /** Lets go of the storage. */
  close(): void;
}

const NAME = 'hindsight';
const VERSION = 2;
const STORES: StoreName[] = ['games', 'reviews', 'evals', 'puzzles', 'attempts', 'solves', 'runs', 'mixes', 'feats', 'archives', 'meta'];

const named = (e: unknown, ...names: string[]): boolean => e instanceof Error && names.includes(e.name);

/**
 * `waiting`: a tab with an older version still holds the storage. `open`: it let go. `outdated`: a newer version has taken over.
 * `gone`: the account was deleted in another tab.
 */
export type DbState = 'waiting' | 'open' | 'outdated' | 'gone';
let reportState: (state: DbState) => void = () => {};
/** Called when another tab with a different version gets in the way. */
export const onDbState = (handler: (state: DbState) => void): void => void (reportState = handler);

/** The storage of this page was deleted. Connecting again would make an empty one in its place. */
let dropped = false;

async function connect(space = SPACE): Promise<IDBPDatabase> {
  let waited = false;
  try {
    const db = await openDB(spaced(NAME, space), VERSION, {
      upgrade(d) {
        for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
      },
      blocked() {
        waited = true;
        reportState('waiting');
      },
      blocking(_now, wanted, event) {
        // Let the other tab go on. This page can't store anything from here on.
        (event.target as IDBDatabase).close();
        dropped ||= wanted === null;
        reportState(dropped ? 'gone' : 'outdated');
      },
    });
    if (waited) reportState('open');
    return db;
  } catch (e) {
    if (named(e, 'VersionError')) reportState('outdated');
    throw e;
  }
}

/** Browsers may close the connection of a page that sat in the background. */
const isLost = (e: unknown): boolean => named(e, 'InvalidStateError', 'UnknownError');

let reportUnsaved: () => void = () => {};
/** Called when something could not be stored and will be gone once the page closes. */
export const onUnsaved = (handler: () => void): void => void (reportUnsaved = handler);

class IdbBackend implements Db {
  readonly persistent = true;
  /** What could not be stored, by store and key. The app works with it as if it were. */
  private readonly loose = new Map<string, unknown>();
  constructor(private db: IDBPDatabase) {}

  private async use<T>(work: (db: IDBPDatabase) => Promise<T>): Promise<T> {
    try {
      return await work(this.db);
    } catch (e) {
      if (!isLost(e) || dropped) throw e;
      this.db = await connect();
      return work(this.db);
    }
  }

  private write(store: StoreName, entries: [string, unknown][]): Promise<void> {
    return this.use(async (db) => {
      const tx = db.transaction(store, 'readwrite');
      // The transaction reports what went wrong with any of them.
      for (const [k, v] of entries) tx.store.put(v, k).catch(() => {});
      await tx.done;
    });
  }

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return (await this.getMany<T>(store, [key]))[0];
  }
  async getMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]> {
    const found = await this.use(async (db) => {
      const tx = db.transaction(store);
      const out = await Promise.all(keys.map((k) => tx.store.get(k)));
      await tx.done;
      return out as (T | undefined)[];
    });
    return this.loose.size ? found.map((v, i) => (this.loose.get(`${store} ${keys[i]}`) as T | undefined) ?? v) : found;
  }
  async all<T>(store: StoreName): Promise<T[]> {
    if (!this.loose.size) return this.use((db) => db.getAll(store));
    const [keys, values] = await this.use((db) => Promise.all([db.getAllKeys(store), db.getAll(store) as Promise<T[]>]));
    const every = new Map(keys.map((k, i) => [String(k), values[i]]));
    for (const [id, v] of this.loose) if (id.startsWith(`${store} `)) every.set(id.slice(store.length + 1), v as T);
    return [...every.values()];
  }
  put<T>(store: StoreName, key: string, value: T): Promise<void> {
    return this.putMany(store, [[key, value]]);
  }
  /** Stores entries together. When space runs out, the evaluations go first: they can be worked out again. */
  async putMany<T>(store: StoreName, entries: [string, T][]): Promise<void> {
    try {
      await this.write(store, entries).catch(async (e) => {
        if (!named(e, 'QuotaExceededError')) throw e;
        await this.clear('evals');
        await this.write(store, entries);
      });
      for (const [k] of entries) this.loose.delete(`${store} ${k}`);
    } catch (e) {
      // Not the browser's fault but ours: something that can't be stored at all.
      if (named(e, 'DataCloneError', 'DataError')) throw e;
      if (store === 'evals') return;
      for (const [k, v] of entries) this.loose.set(`${store} ${k}`, v);
      reportUnsaved();
    }
  }
  async delete(store: StoreName, keys: string[]): Promise<void> {
    for (const k of keys) this.loose.delete(`${store} ${k}`);
    await this.use(async (db) => {
      const tx = db.transaction(store, 'readwrite');
      for (const k of keys) tx.store.delete(k).catch(() => {});
      await tx.done;
    });
  }
  async clear(store: StoreName): Promise<void> {
    for (const id of this.loose.keys()) if (id.startsWith(`${store} `)) this.loose.delete(id);
    await this.use((db) => db.clear(store));
  }
  async count(store: StoreName): Promise<number> {
    return this.loose.size ? (await this.all(store)).length : this.use((db) => db.count(store));
  }
  close(): void {
    this.db.close();
  }
}

export class MemoryBackend implements Db {
  readonly persistent = false;
  private readonly data = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));
  private table(store: StoreName): Map<string, unknown> {
    return this.data.get(store)!;
  }
  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.table(store).get(key) as T | undefined;
  }
  async getMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]> {
    return keys.map((k) => this.table(store).get(k) as T | undefined);
  }
  async all<T>(store: StoreName): Promise<T[]> {
    return [...this.table(store).values()] as T[];
  }
  async put<T>(store: StoreName, key: string, value: T): Promise<void> {
    this.table(store).set(key, structuredClone(value));
  }
  async putMany<T>(store: StoreName, entries: [string, T][]): Promise<void> {
    for (const [k, v] of entries) this.table(store).set(k, structuredClone(v));
  }
  async delete(store: StoreName, keys: string[]): Promise<void> {
    for (const k of keys) this.table(store).delete(k);
  }
  async clear(store: StoreName): Promise<void> {
    this.table(store).clear();
  }
  async count(store: StoreName): Promise<number> {
    return this.table(store).size;
  }
  close(): void {}
}

let instance: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  instance ??= open();
  return instance;
}

async function open(): Promise<Db> {
  try {
    if (typeof indexedDB === 'undefined') return new MemoryBackend();
    return new IdbBackend(await connect());
  } catch {
    return new MemoryBackend();
  }
}

/** Leaves something in the storage of another account, for when the page opens there. */
export async function leaveIn(space: string, store: StoreName, key: string, value: unknown): Promise<void> {
  if (space === SPACE) return (await getDb()).put(store, key, value);
  const db = await connect(space);
  try {
    await db.put(store, value, key);
  } finally {
    db.close();
  }
}

/** Deletes all that an account has stored. If it is the one in use, the page has to load again afterwards. */
export async function dropSpace(space: string): Promise<void> {
  if (space === SPACE) {
    dropped = true;
    (await instance)?.close();
  }
  await deleteDB(spaced(NAME, space));
}

/** Test hook: swap the backend. */
export function setDb(db: Db | null): void {
  instance = db ? Promise.resolve(db) : null;
}
