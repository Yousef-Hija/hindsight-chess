import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, onUnsaved, setDb } from '@/db/db';

const full = () => Object.assign(new Error('Full'), { name: 'QuotaExceededError' });
let warned = 0;

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  setDb(null);
  warned = 0;
  onUnsaved(() => warned++);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setDb(null);
});

/** Lets writes fail for as long as `refuse` says so. */
const failing = (refuse: (store: string) => boolean) => {
  const real = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof real>) {
    if (refuse((this as unknown as { name: string }).name)) throw full();
    return real.apply(this, args);
  });
};

describe('browser storage', () => {
  it('keeps values by store and key', async () => {
    const db = await getDb();
    expect(db.persistent).toBe(true);
    await db.putMany('games', [['a', { id: 'a' }], ['b', { id: 'b' }]]);
    await db.put('reviews', 'a', { of: 'a' });
    expect(await db.getMany('games', ['b', 'x', 'a'])).toEqual([{ id: 'b' }, undefined, { id: 'a' }]);
    expect(await db.all('games')).toHaveLength(2);
    await db.delete('games', ['a']);
    expect(await db.count('games')).toBe(1);
    await db.clear('games');
    expect(await db.get('games', 'b')).toBeUndefined();
    expect(await db.get('reviews', 'a')).toEqual({ of: 'a' });
  });

  it('opens a connection again that the browser has closed', async () => {
    const db = await getDb();
    await db.put('games', 'a', 1);
    (db as unknown as { db: IDBDatabase }).db.close();
    expect(await db.get('games', 'a')).toBe(1);
    (db as unknown as { db: IDBDatabase }).db.close();
    await db.put('games', 'b', 2);
    expect(await db.all('games')).toEqual([1, 2]);
    expect(warned).toBe(0);
  });

  it('gives up stored evaluations to make room for games', async () => {
    const db = await getDb();
    await db.put('evals', 'e', 1);
    let refusals = 1;
    failing(() => refusals-- > 0);
    await db.put('games', 'a', 1);
    expect(await db.get('games', 'a')).toBe(1);
    expect(await db.count('evals')).toBe(0);
    expect(warned).toBe(0);
  });

  it('works on with what does not fit, and says that it is not stored', async () => {
    const db = await getDb();
    await db.putMany('games', [['a', 'old'], ['c', 'kept']]);
    let blocked = true;
    failing(() => blocked);
    await db.putMany('games', [['a', 'new'], ['b', 'extra']]);
    expect(warned).toBe(1);
    expect(await db.get('games', 'a')).toBe('new');
    expect(await db.getMany('games', ['b', 'c', 'd'])).toEqual(['extra', 'kept', undefined]);
    expect((await db.all('games')).sort()).toEqual(['extra', 'kept', 'new']);
    expect(await db.count('games')).toBe(3);
    await db.delete('games', ['b']);
    expect(await db.count('games')).toBe(2);
    // Once there is room, saving works again for good.
    blocked = false;
    await db.put('games', 'a', 'new');
    setDb(null);
    expect(await (await getDb()).get('games', 'a')).toBe('new');
  });

  it('does without the evaluation cache when there is no room for it', async () => {
    const db = await getDb();
    failing((store) => store === 'evals');
    await expect(db.put('evals', 'e', 1)).resolves.toBeUndefined();
    expect(warned).toBe(0);
  });

  it('does not hide a mistake of our own', async () => {
    const db = await getDb();
    await expect(db.put('games', 'f', { broken: () => {} })).rejects.toMatchObject({ name: 'DataCloneError' });
  });

  it('falls back to memory when the browser blocks storage', async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw Object.assign(new Error('No'), { name: 'SecurityError' }); } });
    const db = await getDb();
    expect(db.persistent).toBe(false);
    await db.put('games', 'a', 1);
    expect(await db.all('games')).toEqual([1]);
  });
});
