import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord } from '@/core/types';
import type { GameReview } from '@/core/review/types';
import { readRegistry, spaced, spaceOf, type Face } from '@/db/space';

const { game, review } = JSON.parse(readFileSync(new URL('../e2e/fixtures/trap.json', import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const face: Face = { piece: 'n', color: '#5d8a3a' };

/** Storage as browsers have it. */
function shelf() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, String(v)),
    removeItem: (k: string) => void kept.delete(k),
  };
}
let local = shelf();
let page = { hash: '', reload: vi.fn() };

/** Opens the page: every module starts anew with what the browser has kept. `newTab` forgets what only the old tab knew. */
async function visit(newTab = false) {
  if (newTab) vi.stubGlobal('sessionStorage', shelf());
  page = { hash: '', reload: vi.fn() };
  vi.stubGlobal('location', page);
  vi.resetModules();
  const accounts = await import('@/store/accounts');
  const { SPACE } = await import('@/db/space');
  const { getDb } = await import('@/db/db');
  const { useSettings } = await import('@/store/settings');
  return { ...accounts, SPACE, db: await getDb(), useSettings, state: () => accounts.useAccounts.getState() };
}

beforeEach(() => {
  local = shelf();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', shelf());
});
afterEach(() => vi.unstubAllGlobals());

describe('the list of accounts', () => {
  it('leaves out whatever it can not read', () => {
    const none = { active: null, guest: '', accounts: [] };
    expect(readRegistry(null)).toEqual(none);
    expect(readRegistry('{"accounts":')).toEqual(none);
    expect(readRegistry('[]')).toEqual(none);
    const r = readRegistry(JSON.stringify({
      active: 'b', guest: 'g', more: 1,
      accounts: [
        null, { id: 'a' }, { id: 'x', name: 'No space' },
        { id: 'b', name: 'Bo', space: 's', face: { piece: 'pawn', color: 'red', photo: 'https://example.com/a.png' }, lock: { salt: 'AA==' }, stay: 'yes' },
      ],
    }));
    expect(r).toEqual({ active: 'b', guest: 'g', accounts: [{ id: 'b', name: 'Bo', space: 's', face, made: 0, seen: 0, stay: false }] });
    expect(readRegistry(JSON.stringify({ active: 'gone', guest: 'g', accounts: r.accounts })).active).toBeNull();
  });

  it('knows whose part of the storage a page works with', () => {
    const r = readRegistry(JSON.stringify({ active: null, guest: 'g', accounts: [{ id: 'a', name: 'A', space: '' }, { id: 'b', name: 'B', space: 's' }] }));
    expect(spaceOf(r)).toBe('g');
    expect(spaceOf({ ...r, active: 'a' })).toBe('');
    expect(spaceOf({ ...r, active: 'b' })).toBe('s');
    expect([spaced('hindsight', ''), spaced('hindsight', 's')]).toEqual(['hindsight', 'hindsight-s']);
  });
});

describe('accounts', () => {
  it('gives the first one everything that is here already, and whoever comes next an empty place', async () => {
    let at = await visit();
    expect([at.SPACE, at.state().me]).toEqual(['', null]);
    await at.db.put('games', game.id, game);
    at.useSettings.getState().set({ board: 'walnut', usernames: ['anna'] });
    expect(await at.createAccount({ name: '  Sam   Lee ', face })).toBe(true);
    expect(page.reload).not.toHaveBeenCalled();
    expect(at.state().me).toMatchObject({ name: 'Sam Lee', space: '', face });

    at = await visit();
    expect([at.SPACE, at.state().me?.name, at.state().locked]).toEqual(['', 'Sam Lee', false]);
    expect(await at.db.count('games')).toBe(1);
    at.signOut();
    expect(page.reload).toHaveBeenCalledOnce();

    at = await visit();
    expect(at.state().me).toBeNull();
    expect(at.SPACE).not.toBe('');
    expect(await at.db.count('games')).toBe(0);
    // The look stays, the name doesn't.
    expect(at.useSettings.getState()).toMatchObject({ board: 'walnut', usernames: [] });

    await at.signIn(at.state().accounts[0].id);
    expect(page.reload).toHaveBeenCalledOnce();
    at = await visit();
    expect([at.SPACE, await at.db.count('games'), at.useSettings.getState().usernames]).toEqual(['', 1, ['anna']]);
  });

  it('keeps two people apart', async () => {
    let at = await visit();
    await at.db.put('games', game.id, game);
    await at.createAccount({ name: 'Sam', face });
    expect(await at.createAccount({ name: 'Kim', face })).toBe(false);
    expect(page.reload).toHaveBeenCalledOnce();
    at = await visit();
    expect(at.state().me?.name).toBe('Kim');
    expect(await at.db.count('games')).toBe(0);
    at.useSettings.getState().set({ board: 'green' });
    await at.db.put('games', 'other', { ...game, id: 'other' });
    await at.signIn(at.state().accounts.find((a) => a.name === 'Sam')!.id);
    at = await visit();
    expect((await at.db.all<GameRecord>('games')).map((g) => g.id)).toEqual([game.id]);
    expect(at.useSettings.getState().board).not.toBe('green');
  });

  it('refuses names that are empty, long or taken', async () => {
    const at = await visit();
    await at.createAccount({ name: 'Sam', face });
    await expect(at.createAccount({ name: '  ', face })).rejects.toThrow('needs a name');
    await expect(at.createAccount({ name: 'x'.repeat(at.MAX_NAME + 1), face })).rejects.toThrow('up to 24');
    await expect(at.createAccount({ name: ' sam', face })).rejects.toThrow('already an account named sam');
    at.rename('SAM');
    expect(at.state().me?.name).toBe('SAM');
    at.setFace({ piece: 'q', color: '#3474bd' });
    expect(at.state().accounts).toMatchObject([{ name: 'SAM', face: { piece: 'q', color: '#3474bd' } }]);
  });

  it('locks with a password that is not written down anywhere', async () => {
    let at = await visit();
    await expect(at.createAccount({ name: 'Sam', face, password: 'abc' })).rejects.toThrow('at least 4');
    await at.createAccount({ name: 'Sam', face, password: 'knight7', stay: false });
    expect([...local.kept.values()].join()).not.toContain('knight7');
    // The same tab stays open, a new one asks.
    expect((await visit()).state().locked).toBe(false);
    at = await visit(true);
    expect(at.state()).toMatchObject({ locked: true, me: { name: 'Sam' } });
    const { id } = at.state().me!;
    await expect(at.signIn(id, 'knight8')).rejects.toThrow('not the password');
    expect(at.state().locked).toBe(true);
    await at.signIn(id, 'knight7');
    expect([at.state().locked, page.reload.mock.calls.length]).toEqual([false, 0]);

    // Whoever stays signed in is asked only after signing out.
    at.setStay(true);
    at = await visit(true);
    expect(at.state().locked).toBe(false);
    at.signOut();
    at = await visit(true);
    expect(at.state().me).toBeNull();
    await expect(at.signIn(id)).rejects.toThrow('not the password');

    await at.signIn(id, 'knight7');
    at = await visit();
    await expect(at.setPassword('wrong', 'bishop')).rejects.toThrow('not the password');
    await at.setPassword('knight7', 'bishop');
    expect(at.state().me?.lock?.hash).toBeTruthy();
    await at.setPassword('bishop', '');
    expect(at.state().me).not.toHaveProperty('lock');
  });

  it('deletes one without touching the others', async () => {
    let at = await visit();
    await at.db.put('games', game.id, game);
    await at.createAccount({ name: 'Sam', face, password: 'knight7' });
    await at.createAccount({ name: 'Kim', face });
    at = await visit();
    const { space, id } = at.state().me!;
    await at.db.put('games', 'other', { ...game, id: 'other' });
    at.useSettings.getState().set({ board: 'green' });
    const sam = at.state().accounts.find((a) => a.name === 'Sam')!;
    await expect(at.deleteAccount(sam.id)).rejects.toThrow('not the password');
    await at.deleteAccount(id);
    expect(page.reload).toHaveBeenCalledOnce();
    expect((await indexedDB.databases()).map((d) => d.name)).toEqual(['hindsight']);
    expect(local.kept.has(`hindsight-settings-${space}`)).toBe(false);
    // Whatever was still on its way doesn't bring it back.
    await at.db.put('games', 'late', game);
    expect((await indexedDB.databases()).map((d) => d.name)).toEqual(['hindsight']);

    at = await visit();
    expect(at.state()).toMatchObject({ me: null, accounts: [{ name: 'Sam' }] });
    await at.signIn(sam.id, 'knight7');
    at = await visit();
    expect(await at.db.count('games')).toBe(1);
  });

  it('moves to another device as a file', async () => {
    let at = await visit();
    await at.db.putMany('games', [[game.id, { ...game, review: { state: 'done', preset: 'fast', at: 1, white: 90, black: 80 } }]]);
    await at.db.put('reviews', game.id, review);
    await at.createAccount({ name: 'Sam', face: { piece: 'q', color: '#3474bd' } });
    at.useSettings.getState().set({ board: 'walnut', usernames: ['anna'] });
    const { blob } = await (await import('@/store/backup')).makeBackup();

    // The other device.
    local = shelf();
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', local);
    at = await visit(true);
    const { readBackup } = await import('@/store/backup');
    const { owner, games } = await readBackup(blob);
    expect([owner, games.length]).toEqual([{ name: 'Sam', face: { piece: 'q', color: '#3474bd' } }, 1]);
    expect(await at.createAccount({ ...owner!, file: blob })).toBe(false);
    expect(page.reload).toHaveBeenCalledOnce();

    at = await visit();
    expect(await at.db.count('games')).toBe(0);
    const { unpack } = await import('@/store/arrival');
    const { useUi } = await import('@/store/ui');
    await unpack();
    expect(useUi.getState().arrival?.text).toBe('Your file is unpacked: 1 game, 1 review.');
    expect([await at.db.count('games'), await at.db.count('reviews')]).toEqual([1, 1]);
    expect(at.useSettings.getState()).toMatchObject({ board: 'walnut', usernames: ['anna'] });
    // Once is enough.
    useUi.setState({ arrival: null });
    await unpack();
    expect(useUi.getState().arrival).toBeNull();
  });
});
