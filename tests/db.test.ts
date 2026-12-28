import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, MemoryBackend, onTouch, onUnsaved, setDb, setMarking, type Touch } from '@/db/db';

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

describe('changes that other devices have to hear about', () => {
  let touched: Touch[] = [];
  beforeEach(() => {
    touched = [];
    onTouch((t) => touched.push(t));
    setMarking(true);
  });
  afterEach(() => {
    onTouch(() => {});
    setMarking(false);
  });
  const open = { 'in the browser': getDb, 'in memory': async () => new MemoryBackend() };

  it.each(Object.entries(open))('are marked in the same step, %s', async (_, start) => {
    const db = await start();
    await db.putMany('games', [['a', 1], ['b', 2]]);
    await db.putMany('puzzles', [['a:1', 1], ['a:7:trap', 2]]);
    await db.put('evals', 'fen', 1);
    await db.put('meta', 'arrival', 1);
    await db.put('games', 'c', 3, true);
    expect((await db.keys('marks')).sort()).toEqual(['game/a', 'game/b', 'puzzles/a']);
    expect(touched).toEqual([{ store: 'games', keys: ['a', 'b'] }, { store: 'puzzles', keys: ['a:1', 'a:7:trap'] }]);
    // Every change has a mark of its own, so that nobody takes the second for the first.
    const first = await db.get<{ at: number }>('marks', 'game/a');
    await db.put('games', 'a', 9);
    expect((await db.get<{ at: number }>('marks', 'game/a'))!.at).not.toBe(first!.at);
    await db.clear('marks');
    await db.delete('games', ['b']);
    await db.clear('puzzles');
    expect((await db.keys('marks')).sort()).toEqual(['game/b', 'puzzles/a']);
    setMarking(false);
    await db.put('games', 'd', 1);
    expect(await db.keys('marks')).toHaveLength(2);
  });

  it.each(Object.entries(open))('are made on several stores in one go, %s', async (_, start) => {
    const db = await start();
    await db.putMany('puzzles', [['a:1', 'one'], ['a:2', 'two'], ['ab:1', 'other'], ['b:1', 'last']]);
    await db.clear('marks');
    const found = await db.change(['puzzles', 'games', 'sync'], async (step) => {
      const [list, none] = await Promise.all([step.range('puzzles', 'a:', 'a:\uffff'), step.get('games', 'a')]);
      step.put('games', 'a', { list });
      step.delete('puzzles', 'a:1');
      return [list, none, await step.get('games', 'a'), await step.range('puzzles', 'a:', 'a:\uffff')];
    });
    expect(found).toEqual([['one', 'two'], undefined, { list: ['one', 'two'] }, ['two']]);
    expect(await db.get('games', 'a')).toEqual({ list: ['one', 'two'] });
    // Whoever works like this says for itself what others have to know.
    expect(await db.keys('marks')).toEqual([]);
  });

  it('are made completely or not at all', async () => {
    const db = await getDb();
    await db.put('games', 'a', 'old');
    await expect(db.change(['games', 'meta'], async (step) => {
      step.put('games', 'a', 'new');
      await step.get('meta', 'x');
      throw new Error('Stop');
    })).rejects.toThrow('Stop');
    expect(await db.get('games', 'a')).toBe('old');
    // Something that can't be stored takes the rest back, too.
    await expect(db.change(['games', 'meta'], async (step) => {
      step.put('games', 'a', 'new');
      step.put('meta', 'f', () => {});
    })).rejects.toMatchObject({ name: 'DataCloneError' });
    expect(await db.get('games', 'a')).toBe('old');
  });

  it('are not forgotten when there is no room', async () => {
    const db = await getDb();
    await db.put('games', 'a', 'old');
    await db.clear('marks');
    let blocked = true;
    failing(() => blocked);
    await db.put('games', 'a', 'new');
    expect([warned, await db.keys('marks')]).toEqual([1, ['game/a']]);
    // A later step sees what isn't stored, and stores it with the rest.
    blocked = false;
    expect(await db.change(['games', 'marks'], async (step) => {
      const seen = await step.range('games', 'a', 'b');
      step.put('games', 'a', `${await step.get('games', 'a')}, too`);
      step.delete('marks', 'game/a');
      return seen;
    })).toEqual(['new']);
    expect([await db.get('games', 'a'), await db.keys('marks')]).toEqual(['new, too', []]);
    setDb(null);
    expect(await (await getDb()).get('games', 'a')).toBe('new, too');
  });

  it('come through a step that has to make room first', async () => {
    const db = await getDb();
    await db.put('evals', 'e', 1);
    let refusals = 1;
    failing((store) => store === 'games' && refusals-- > 0);
    await db.change(['games'], async (step) => step.put('games', 'a', 1));
    expect([await db.get('games', 'a'), await db.count('evals'), warned]).toEqual([1, 0, 0]);
  });
});
