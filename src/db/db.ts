/**
 * Browser storage. Uses IndexedDB, and falls back to memory when it is unavailable (private windows,
 * sandboxed frames) so the app still works for the session.
 */
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { marksOf, SHARED_STORES, type Mark } from './marks';
import { SHARED, SPACE, spaced } from './space';

/**
 * `puzzles` and `attempts` belong to the reader's own mistakes, `solves`, `runs` and `mixes` to rated puzzles, and `feats` to
 * problems and endgames. `archives` holds lists of games from chess sites, a month at a time. `meta` holds single values.
 * An account that is online as well has `marks` on what still has to be sent, and notes in `sync` on what the server has.
 */
export type StoreName = 'games' | 'reviews' | 'evals' | 'puzzles' | 'attempts' | 'solves' | 'runs' | 'mixes' | 'feats' | 'archives' | 'meta' | 'marks' | 'sync';

/** Works on several stores in one go: all of it happens, or nothing. Wait for nothing else in between, or the browser ends it. */
export interface Step {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  /** Everything with a key from `from` up to `to`. */
  range<T>(store: StoreName, from: string, to: string): Promise<T[]>;
  put(store: StoreName, key: string, value: unknown): void;
  delete(store: StoreName, key: string): void;
}

export interface Db {
  readonly persistent: boolean;
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]>;
  all<T>(store: StoreName): Promise<T[]>;
  keys(store: StoreName): Promise<string[]>;
  /** `quiet` for what other devices don't have to hear about, because they can work it out themselves. */
  put<T>(store: StoreName, key: string, value: T, quiet?: boolean): Promise<void>;
  putMany<T>(store: StoreName, entries: [string, T][], quiet?: boolean): Promise<void>;
  delete(store: StoreName, keys: string[], quiet?: boolean): Promise<void>;
  clear(store: StoreName): Promise<void>;
  count(store: StoreName): Promise<number>;
  /** Leaves no marks by itself. */
  change<T>(stores: StoreName[], work: (step: Step) => Promise<T>): Promise<T>;
  /** Lets go of the storage. */
  close(): void;
}

const NAME = 'hindsight';
const VERSION = 3;
const STORES: StoreName[] = ['games', 'reviews', 'evals', 'puzzles', 'attempts', 'solves', 'runs', 'mixes', 'feats', 'archives', 'meta', 'marks', 'sync'];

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

/** Entries that have changed. */
export interface Touch {
  store: StoreName;
  keys: string[];
}
let marking = SHARED;
/** Begins to leave marks when an account goes online while the page is open, and ends it when it stays here. */
export const setMarking = (on: boolean): void => void (marking = on);
let reportTouch: (touch: Touch) => void = () => {};
/** Called after a change that other devices have to hear about. */
export const onTouch = (handler: (touch: Touch) => void): void => void (reportTouch = handler);
const marksFor = (store: StoreName, keys: string[], quiet = false): Mark[] => (marking && !quiet ? marksOf(store, keys) : []);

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

  private write(store: StoreName, entries: [string, unknown][], marks: Mark[]): Promise<void> {
    return this.use(async (db) => {
      const tx = db.transaction(marks.length ? [store, 'marks'] : store, 'readwrite');
      // The transaction reports what went wrong with any of them.
      for (const [k, v] of entries) tx.objectStore(store).put(v, k).catch(() => {});
      for (const m of marks) tx.objectStore('marks').put(m, m.doc).catch(() => {});
      await tx.done;
    });
  }

  /** When space runs out, the evaluations go first: they can be worked out again. */
  private async pressed<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (e) {
      if (!named(e, 'QuotaExceededError')) throw e;
      await this.clear('evals');
      return work();
    }
  }

  /** What isn't stored, of one store. */
  private looseIn(store: StoreName): [string, unknown][] {
    return [...this.loose].filter(([id]) => id.startsWith(`${store} `)).map(([id, v]) => [id.slice(store.length + 1), v]);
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
    for (const [k, v] of this.looseIn(store)) every.set(k, v as T);
    return [...every.values()];
  }
  async keys(store: StoreName): Promise<string[]> {
    const keys = await this.use((db) => db.getAllKeys(store));
    return [...new Set([...keys.map(String), ...this.looseIn(store).map(([k]) => k)])];
  }
  put<T>(store: StoreName, key: string, value: T, quiet?: boolean): Promise<void> {
    return this.putMany(store, [[key, value]], quiet);
  }
  /** Stores entries together. */
  async putMany<T>(store: StoreName, entries: [string, T][], quiet?: boolean): Promise<void> {
    const keys = entries.map(([k]) => k);
    const marks = marksFor(store, keys, quiet);
    try {
      await this.pressed(() => this.write(store, entries, marks));
      for (const k of keys) this.loose.delete(`${store} ${k}`);
      for (const m of marks) this.loose.delete(`marks ${m.doc}`);
    } catch (e) {
      // Not the browser's fault but ours: something that can't be stored at all.
      if (named(e, 'DataCloneError', 'DataError')) throw e;
      if (store === 'evals') return;
      for (const [k, v] of entries) this.loose.set(`${store} ${k}`, v);
      for (const m of marks) this.loose.set(`marks ${m.doc}`, m);
      reportUnsaved();
    }
    if (marks.length) reportTouch({ store, keys });
  }
  async delete(store: StoreName, keys: string[], quiet?: boolean): Promise<void> {
    const marks = marksFor(store, keys, quiet);
    for (const k of keys) this.loose.delete(`${store} ${k}`);
    await this.use(async (db) => {
      const tx = db.transaction(marks.length ? [store, 'marks'] : store, 'readwrite');
      for (const k of keys) tx.objectStore(store).delete(k).catch(() => {});
      for (const m of marks) tx.objectStore('marks').put(m, m.doc).catch(() => {});
      await tx.done;
    });
    if (marks.length) reportTouch({ store, keys });
  }
  async clear(store: StoreName): Promise<void> {
    if (marking && SHARED_STORES.includes(store)) return this.delete(store, await this.keys(store));
    for (const [k] of this.looseIn(store)) this.loose.delete(`${store} ${k}`);
    await this.use((db) => db.clear(store));
  }
  async count(store: StoreName): Promise<number> {
    return this.loose.size ? (await this.all(store)).length : this.use((db) => db.count(store));
  }
  change<T>(stores: StoreName[], work: (step: Step) => Promise<T>): Promise<T> {
    return this.pressed(() => this.use(async (db) => {
      const tx = db.transaction(stores, 'readwrite');
      const done = tx.done;
      // Whoever waits for the work hears of it there.
      done.catch(() => {});
      const settled: string[] = [];
      const step: Step = {
        get: async <T,>(store: StoreName, key: string) => (this.loose.get(`${store} ${key}`) ?? (await tx.objectStore(store).get(key))) as T | undefined,
        range: async <T,>(store: StoreName, from: string, to: string) => {
          const within = IDBKeyRange.bound(from, to);
          const loose = this.looseIn(store).filter(([k]) => k >= from && k <= to);
          const values = (await tx.objectStore(store).getAll(within)) as T[];
          if (!loose.length) return values;
          const keys = await tx.objectStore(store).getAllKeys(within);
          return [...new Map([...keys.map((k, i) => [String(k), values[i]] as const), ...(loose as [string, T][])]).values()];
        },
        put: (store, key, value) => {
          settled.push(`${store} ${key}`);
          tx.objectStore(store).put!(value, key).catch(() => {});
        },
        delete: (store, key) => {
          settled.push(`${store} ${key}`);
          tx.objectStore(store).delete!(key).catch(() => {});
        },
      };
      let out: T;
      try {
        out = await work(step);
      } catch (e) {
        try {
          tx.abort();
        } catch {
          /* It has ended already. */
        }
        throw tx.error ?? e;
      }
      await done;
      for (const id of settled) this.loose.delete(id);
      return out;
    }));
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
  async keys(store: StoreName): Promise<string[]> {
    return [...this.table(store).keys()];
  }
  put<T>(store: StoreName, key: string, value: T, quiet?: boolean): Promise<void> {
    return this.putMany(store, [[key, value]], quiet);
  }
  async putMany<T>(store: StoreName, entries: [string, T][], quiet?: boolean): Promise<void> {
    for (const [k, v] of entries) this.table(store).set(k, structuredClone(v));
    this.mark(store, entries.map(([k]) => k), quiet);
  }
  async delete(store: StoreName, keys: string[], quiet?: boolean): Promise<void> {
    for (const k of keys) this.table(store).delete(k);
    this.mark(store, keys, quiet);
  }
  private mark(store: StoreName, keys: string[], quiet?: boolean): void {
    const marks = marksFor(store, keys, quiet);
    for (const m of marks) this.table('marks').set(m.doc, m);
    if (marks.length) reportTouch({ store, keys });
  }
  async clear(store: StoreName): Promise<void> {
    return this.delete(store, await this.keys(store));
  }
  async count(store: StoreName): Promise<number> {
    return this.table(store).size;
  }
  change<T>(_stores: StoreName[], work: (step: Step) => Promise<T>): Promise<T> {
    return work({
      get: (store, key) => this.get(store, key),
      range: async <T,>(store: StoreName, from: string, to: string) => [...this.table(store)].filter(([k]) => k >= from && k <= to).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v as T),
      put: (store, key, value) => void this.table(store).set(key, structuredClone(value)),
      delete: (store, key) => void this.table(store).delete(key),
    });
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
