// Which voiced coaches a device may open: one code for several, coaches that come later, and those that were taken off.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLock, newCode, randomBytes } from '@/core/coach/voiced/lock';
import type { LockInfo, PackEntry } from '@/core/coach/voiced/pack';

vi.stubGlobal('document', { baseURI: 'http://localhost/' });
const local = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v), removeItem: (k: string) => void local.delete(k) });

const [CODE, OTHER] = [newCode(), newCode()];
let [friends, others]: LockInfo[] = [];
beforeAll(async () => {
  friends = await makeLock(CODE, randomBytes(32), 1000);
  others = await makeLock(OTHER, randomBytes(32), 1000);
});
const pack = (id: string, lock?: LockInfo): PackEntry => ({ id, head: 'head.bin', lock });
const ada = () => pack('ada', friends);
const bo = () => pack('bo', friends);
const kim = () => pack('kim', others);

beforeEach(() => {
  local.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
});

/** The app as it starts on this device, with these coaches on the website. */
async function start(...coaches: PackEntry[]) {
  vi.resetModules();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ version: 1, coaches })));
  const [{ useSettings }, voiced] = [await import('@/store/settings'), await import('@/store/voiced')];
  await voiced.listCoaches();
  return { ...voiced, opened: () => voiced.useVoiced.getState().opened, talking: () => useSettings.getState().reviewCoach, choose: (id: string) => useSettings.getState().set({ reviewCoach: id }) };
}

describe('coaches with a code', () => {
  it('come with one code, all that share it, and stay', async () => {
    const app = await start(ada(), pack('open'), kim(), bo());
    expect(app.opened()).toEqual([]);
    expect(await app.openWithCode(CODE)).toBe('ada');
    expect(app.opened()).toEqual(['ada', 'bo']);
    expect(app.talking()).toBe('ada');
    const later = await start(ada(), pack('open'), kim(), bo());
    expect(later.opened()).toEqual(['ada', 'bo']);
    expect(later.talking()).toBe('ada');
    // Another code adds its own, and whoever is new talks.
    expect(await later.openWithCode(OTHER)).toBe('kim');
    expect(later.opened()).toEqual(['ada', 'bo', 'kim']);
    expect(later.talking()).toBe('kim');
  });

  it('are let in without the code when they come later', async () => {
    await (await start(ada())).openWithCode(CODE);
    const app = await start(ada(), bo(), kim());
    expect(app.opened()).toEqual(['ada', 'bo']);
    expect(app.talking()).toBe('ada');
    // Also when the one who was there first is gone from the website.
    expect((await start(bo(), kim())).opened()).toEqual(['bo']);
  });

  it('stay away once they were taken off, until the code is typed again', async () => {
    const app = await start(ada(), bo());
    await app.openWithCode(CODE);
    await app.lockAgain('bo');
    expect(app.opened()).toEqual(['ada']);
    const later = await start(ada(), bo());
    expect(later.opened()).toEqual(['ada']);
    // The one who comes back says hello, and whoever talks goes on.
    expect(await later.openWithCode(CODE)).toBe('bo');
    expect(later.opened().toSorted()).toEqual(['ada', 'bo']);
    expect(later.talking()).toBe('ada');
    // With all of them off, a new one stays out too.
    await later.lockAgain('ada');
    await later.lockAgain('bo');
    expect(later.talking()).toBe('');
    expect((await start(ada(), bo(), pack('new', friends))).opened()).toEqual([]);
  });

  it('take the place of a coach for everybody, and not of one of their own', async () => {
    const app = await start(pack('open'), ada(), bo());
    app.choose('open');
    expect(await app.openWithCode(CODE)).toBe('ada');
    expect(app.talking()).toBe('ada');
    app.choose('bo');
    expect(await app.openWithCode(CODE)).toBe('ada');
    expect(app.talking()).toBe('bo');
  });

  it('don’t come with a wrong code', async () => {
    const app = await start(ada(), bo());
    await expect(app.openWithCode(OTHER)).rejects.toThrow('doesn’t open a coach');
    expect(app.opened()).toEqual([]);
  });

  it('come until the page is closed where nothing can be stored', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const app = await start(ada(), bo());
    await app.openWithCode(CODE);
    expect(app.opened()).toEqual(['ada', 'bo']);
    await app.lockAgain('ada');
    expect(app.opened()).toEqual(['bo']);
    expect((await start(ada(), bo())).opened()).toEqual([]);
  });
});
