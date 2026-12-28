// Online accounts from the side of the app: the real stores and the driver in one browser, a second device, and the test server between them.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameReview } from '@/core/review/types';
import { puzzlesFrom, type Puzzle } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import type { Face, Registry } from '@/db/space';
import { ONLINE } from '@/config/online';
import { deviceOf, done, opera, plain, trap } from './online/device';
import { startHost, type Host } from './online/host';

vi.mock('@/audio/sound', () => ({ playMove: () => {}, playLabel: () => {}, soundForSan: () => 'move' }));

const PASSWORD = 'quiet river 12';
/** Another game than the one of `plain`. */
const another: GameRecord = { ...opera.game, id: 'h', userColor: null, review: { state: 'none' } };
const face: Face = { piece: 'q', color: '#3474bd' };
let host: Host;
let nr = 0;
let who = '';
/** Requests that don't go to the server of the accounts. */
let elsewhere: (url: string) => Response = () => { throw new TypeError('no network'); };

/** Storage as browsers have it. */
function shelf() {
  const kept = new Map<string, string>();
  return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, String(v)), removeItem: (k: string) => void kept.delete(k) };
}
/** One browser: what stays when a tab is closed. */
let browser = { local: shelf(), disk: new IDBFactory() };
const newBrowser = () => ({ local: shelf(), disk: new IDBFactory() });

const open: { close: () => Promise<void> }[] = [];
/** Opens the page in a tab: every module starts anew with what the browser has kept. */
async function visit(at = browser, session = shelf()) {
  const page = { hash: '', reload: vi.fn() };
  const [win, doc] = [new EventTarget(), Object.assign(new EventTarget(), { visibilityState: 'visible' })];
  const globals = { indexedDB: at.disk, localStorage: at.local, sessionStorage: session, location: page, window: win, document: doc, history: { replaceState: () => {} } };
  const use = () => { for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value); };
  use();
  vi.resetModules();
  const accounts = await import('@/store/accounts');
  const store = await import('@/store/online');
  const online = await import('@/online/accounts');
  const { getDb } = await import('@/db/db');
  const { useLibrary } = await import('@/store/library');
  const { useTraining } = await import('@/store/training');
  const { usePractice } = await import('@/store/practice');
  const { usePlan } = await import('@/store/plan');
  const { useProfile } = await import('@/store/profile');
  const { useSettings } = await import('@/store/settings');
  const { useSession } = await import('@/store/session');
  const derived = await import('@/store/derived');
  const { deleteEverything } = await import('@/store/backup');
  const { SPACE } = await import('@/db/space');
  const db = await getDb();
  const tab = {
    ...accounts, ...online, store, derived, db, page, win, session, SPACE, useLibrary, useTraining, usePractice, usePlan, useProfile, useSettings, useSession, deleteEverything, use,
    me: () => accounts.useAccounts.getState().me,
    standing: () => store.useOnline.getState().standing,
    /** As the frame of the app does, once nobody has to type a password. */
    start: async () => {
      if (accounts.useAccounts.getState().locked) return;
      await Promise.all([useLibrary.getState().load(), useTraining.getState().load()]);
      store.startOnline();
    },
    /** Looks at the server and comes back when that is done. */
    look: async () => {
      use();
      store.startOnline();
      await (await store.theDriver()!).now();
    },
    close: async () => {
      use();
      await store.stopOnline();
      db.close();
    },
  };
  open.push(tab);
  await tab.start();
  return tab;
}
const registry = (): Registry => JSON.parse(browser.local.getItem('hindsight-accounts') ?? '{}') as Registry;

beforeAll(async () => { host = await startHost(ONLINE.url, ONLINE.key); }, 30_000);
afterAll(() => host.close());
beforeEach(async () => {
  await host.db.exec('delete from hindsight.tries');
  who = `Reader ${++nr}`;
  browser = newBrowser();
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => (String(input).startsWith(ONLINE.url) ? host.fetch(input, init) : elsewhere(String(input))));
});
afterEach(async () => {
  host.before = null;
  elsewhere = () => { throw new TypeError('no network'); };
  while (open.length) await open.pop()!.close();
  vi.unstubAllGlobals();
});

/** Someone with an account that this browser has made. */
async function member() {
  const tab = await visit();
  const { code, open: enter } = await tab.createOnline({ name: who, password: PASSWORD, face, stay: true });
  enter();
  await tab.look();
  return { tab, code };
}
const other = (password = PASSWORD) => deviceOf(host, who, password);
/** Turns every request to the server away, as without a connection. */
const cut = () => { host.before = () => { throw new TypeError('Failed to fetch'); }; };

describe('making an account', () => {
  it('takes along what was done here, and other devices get it', async () => {
    const tab = await visit();
    await tab.useLibrary.getState().add([{ ...trap.game, userColor: 'w' }]);
    await tab.db.put('reviews', trap.game.id, trap.review);
    await tab.derived.absorb(tab.useLibrary.getState().games[0], trap.review);
    tab.useSettings.getState().set({ board: 'walnut', usernames: ['anna'], volume: 0.2 });
    const { code, open: enter } = await tab.createOnline({ name: `  ${who} `, password: PASSWORD, face, stay: true });
    // Should the page be closed now, the account says that the code is missing.
    expect(tab.me()?.online?.codeOpen).toBe(true);
    enter();
    expect(code).toMatch(/^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
    expect(tab.page.reload).not.toHaveBeenCalled();
    expect(tab.me()).toMatchObject({ name: who, face, space: '', stay: true, lock: { rounds: 600_000 } });
    expect(tab.me()!.online).toEqual({ user: tab.me()!.online!.user });
    // Neither the password nor the code is written down anywhere.
    expect([...browser.local.kept.values()].join()).not.toMatch(new RegExp(`${PASSWORD}|${code}`));
    await tab.look();
    expect([tab.standing(), await tab.db.count('marks')]).toEqual(['fine', 0]);
    expect(tab.store.useOnline.getState()).toMatchObject({ full: null, most: 30 * 1024 * 1024 });

    const b = await other();
    await b.sync.round();
    await b.sync.bringRecent(() => true);
    expect((await b.get<GameRecord>('games', trap.game.id))?.review).toMatchObject({ state: 'done', at: trap.review.at });
    expect((await b.get<GameReview>('reviews', trap.game.id))?.moves).toHaveLength(trap.review.moves.length);
    expect(await b.db.count('puzzles')).toBe(await tab.db.count('puzzles'));
    expect(b.settings.now).toMatchObject({ board: 'walnut', usernames: ['anna'] });
    // How loud it is depends on the device.
    expect(b.settings.now).not.toHaveProperty('volume');
  });

  it('says what is wrong with a name or a password', async () => {
    const tab = await visit();
    const make = (name: string, password: string) => tab.createOnline({ name, password, face, stay: true });
    await expect(make('  ', PASSWORD)).rejects.toThrow('can\'t be used');
    await expect(make(who, 'short')).rejects.toThrow('at least 8');
    await expect(make(who, 'password1')).rejects.toThrow('too easy');
    host.log.length = 0;
    expect(host.log).toEqual([]);
    await make(who, PASSWORD);
    const second = await visit(newBrowser());
    await expect(second.createOnline({ name: who.toUpperCase(), password: 'another one 77', face, stay: true })).rejects.toThrow('has this name already');
    expect(second.me()).toBeNull();
    cut();
    await expect(second.createOnline({ name: 'Somebody new', password: PASSWORD, face, stay: true })).rejects.toThrow('doesn\'t answer');
    expect(second.me()).toBeNull();
  });

  it('works when the answer got lost on the way', async () => {
    const tab = await visit();
    let lost = false;
    host.before = async (path, request) => {
      if (path !== '/functions/v1/account' || lost) return;
      lost = true;
      await host.fetch(new Request(request.clone()));
      throw new TypeError('Failed to fetch');
    };
    const wish = { name: who, password: PASSWORD, face, stay: true };
    await expect(tab.createOnline(wish)).rejects.toThrow('doesn\'t answer');
    const { code, open: enter } = await tab.createOnline(wish);
    enter();
    await tab.look();
    expect(tab.standing()).toBe('fine');
    // The code that was shown is the one that counts.
    const second = await visit(newBrowser());
    await expect(second.recover(who, code, 'a new password 3', true)).resolves.toMatchObject({ entrance: { question: false } });
  });

  it('puts one online that has been in this browser only', async () => {
    const tab = await visit();
    await tab.createAccount({ name: 'Only here', face, password: 'abcd' });
    await tab.useLibrary.getState().add([plain('g1')]);
    await expect(tab.putOnline(who, 'wrong', PASSWORD)).rejects.toThrow('not the password');
    await expect(tab.putOnline(who, 'abcd', 'abcd')).rejects.toThrow('at least 8');
    expect(tab.me()?.online).toBeUndefined();
    const code = await tab.putOnline(who, 'abcd', PASSWORD);
    expect(code).toHaveLength(24);
    expect(tab.me()).toMatchObject({ name: who, online: { codeOpen: true } });
    tab.codeIsSafe();
    expect(tab.me()?.online?.codeOpen).toBeUndefined();
    await tab.look();
    const b = await other();
    await b.sync.round();
    expect(await b.db.keys('games')).toEqual(['g1']);
    // The new password counts here, too.
    const { id } = tab.me()!;
    await expect(tab.signIn(id, 'abcd')).rejects.toThrow('not the password');
    await tab.signIn(id, PASSWORD);
  });
});

describe('signing in on another device', () => {
  it('brings everything, and reviews when they are opened', async () => {
    const { tab } = await member();
    const games = Array.from({ length: 3 }, (_, i) => done(plain(`g${i}`, { userColor: 'w', playedAt: 1000 - i }), trap.review));
    await tab.useLibrary.getState().add(games);
    for (const g of games) {
      await tab.db.put('reviews', g.id, { ...trap.review, gameId: g.id });
      await tab.derived.absorb(g, { ...trap.review, gameId: g.id });
    }
    tab.usePlan.getState().setGoal({ line: 'chesscom-rapid', rating: 1500, start: 1300, at: 5 });
    tab.usePractice.getState().place(1450);
    tab.useSettings.getState().set({ board: 'walnut' });
    await tab.look();
    expect(await tab.db.count('marks')).toBe(0);

    const second = await visit(newBrowser());
    await expect(second.signInOnline(who, 'not the right one', true)).rejects.toThrow('name or the password');
    await expect(second.signInOnline('Nobody at all', PASSWORD, true)).rejects.toThrow('name or the password');
    const entrance = await second.signInOnline(`${who.toLowerCase()} `, PASSWORD, true);
    expect(entrance).toMatchObject({ name: who, question: false });
    await entrance.enter(true);
    expect(second.page.reload).not.toHaveBeenCalled();
    await second.look();
    expect([second.standing(), second.me()?.name, second.me()?.face]).toEqual(['fine', who, face]);
    expect(second.useLibrary.getState().games.map((g) => [g.id, g.review.state])).toEqual([['g0', 'done'], ['g1', 'done'], ['g2', 'done']]);
    expect(second.useTraining.getState().puzzles.length).toBe(tab.useTraining.getState().puzzles.length);
    expect(second.usePlan.getState().goal?.rating).toBe(1500);
    expect(Math.round(second.usePractice.getState().rating.value)).toBe(1450);
    expect(second.useSettings.getState().board).toBe('walnut');
    const review = await second.derived.openReview(second.useLibrary.getState().get('g1')!);
    expect(review).toMatchObject({ gameId: 'g1', at: trap.review.at });
    // Nothing of what has just come goes back, not even after the puzzles were worked out from the review once more.
    await second.useTraining.getState().sync(second.useLibrary.getState().get('g1')!, review!);
    host.log.length = 0;
    await second.look();
    expect([await second.db.count('marks'), host.log.filter((l) => l.endsWith('push'))]).toEqual([0, []]);
  });

  it('asks whether to take along what was done here before', async () => {
    await member();
    for (const along of [true, false]) {
      const at = newBrowser();
      const second = await visit(at);
      await second.useLibrary.getState().add([plain(`mine-${along}`)]);
      const entrance = await second.signInOnline(who, PASSWORD, true);
      expect([entrance.question, second.me()]).toEqual([true, null]);
      await entrance.enter(along);
      if (along) {
        await second.look();
        expect([second.SPACE, second.me()?.space, second.page.reload.mock.calls.length]).toEqual(['', '', 0]);
        const b = await other();
        await b.sync.round();
        expect(await b.db.keys('games')).toEqual(['mine-true']);
        continue;
      }
      // The other account has an empty part of the storage, and the page opens again there.
      expect(second.page.reload).toHaveBeenCalledOnce();
      await second.close();
      const third = await visit(at);
      await third.look();
      expect([third.me()?.name, third.SPACE !== '', third.useLibrary.getState().games.map((g) => g.id)]).toEqual([who, true, ['mine-true']]);
      third.signOut();
      const guest = await visit(at);
      expect([guest.me(), guest.useLibrary.getState().games.map((g) => g.id)]).toEqual([null, ['mine-false']]);
    }
  });

  it('opens the account that is in the browser already', async () => {
    const { tab } = await member();
    const { id } = tab.me()!;
    await tab.leave();
    expect(tab.page.reload).toHaveBeenCalledOnce();
    const again = await visit();
    expect([again.me(), registry().accounts.length]).toEqual([null, 1]);
    await (await again.signInOnline(who, PASSWORD, false)).enter(true);
    expect(registry()).toMatchObject({ active: id, accounts: [{ id, stay: false }] });
    expect(again.page.reload).toHaveBeenCalledOnce();
    // Without "stay signed in" the way in is gone with the tab.
    const inTab = [...again.session.kept.keys()];
    expect(inTab.some((k) => k.startsWith('hindsight-session'))).toBe(true);
    expect([...browser.local.kept.keys()].some((k) => k.startsWith('hindsight-session'))).toBe(false);
    expect((await visit(browser, again.session)).useAccounts.getState().locked).toBe(false);
    expect((await visit()).useAccounts.getState().locked).toBe(true);
  });

  it('sets a new password with the recovery code, once', async () => {
    const { tab, code } = await member();
    const second = await visit(newBrowser());
    await expect(second.recover(who, 'AAAA-BBBB', 'a new password 3', true)).rejects.toThrow('recovery code');
    await expect(second.recover(who, '0000-0000-0000-0000-0000', 'a new password 3', true)).rejects.toThrow('recovery code');
    const r = await second.recover(who, code.toLowerCase().replaceAll('-', ' '), 'a new password 3', true);
    await r.entrance.enter(true);
    await second.look();
    expect([second.standing(), second.me()?.name]).toEqual(['fine', who]);
    expect(r.code).not.toBe(code);
    await expect(second.recover(who, code, 'a third password 4', true)).rejects.toThrow('recovery code');
    // The first device has to know the new password.
    tab.use();
    await tab.look();
    expect([tab.standing(), tab.me()?.online?.ended]).toEqual(['ended', 'there']);
    await expect(tab.typeAgain(PASSWORD)).rejects.toThrow('not the password');
    await tab.typeAgain('a new password 3');
    await tab.look();
    expect([tab.standing(), tab.me()?.online?.ended]).toEqual(['fine', undefined]);
  });
});

describe('while the account is open', () => {
  it('shows what other devices do, without a new visit', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g', { userColor: 'w' })]);
    await tab.look();
    const b = await other();
    await b.sync.round();
    const reviewed = done(plain('g', { userColor: 'w' }), trap.review);
    const puzzles = puzzlesFrom(reviewed, { ...trap.review, gameId: 'g' }, 1);
    await b.db.put('games', 'g', reviewed);
    await b.db.put('reviews', 'g', { ...trap.review, gameId: 'g' });
    await b.db.putMany('puzzles', puzzles.map((p): [string, Puzzle] => [p.id, p]));
    await b.db.put('games', 'h', another);
    await b.sync.round();
    // The game is on the board here.
    tab.use();
    tab.useSession.getState().open(tab.useLibrary.getState().get('g')!, null);
    await tab.look();
    expect(tab.useLibrary.getState().games.map((g) => [g.id, g.review.state]).sort()).toEqual([['g', 'done'], ['h', 'none']]);
    expect(tab.useTraining.getState().puzzles.map((p) => p.id).sort()).toEqual(puzzles.map((p) => p.id).sort());
    await vi.waitFor(() => expect(tab.useSession.getState().review?.gameId).toBe('g'));
    await b.db.delete('games', ['h']);
    await b.sync.round();
    await tab.look();
    expect(tab.useLibrary.getState().games.map((g) => g.id)).toEqual(['g']);
  });

  it('sends a change by itself a few seconds later', async () => {
    const { tab } = await member();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      await vi.advanceTimersByTimeAsync(20_000);
      await tab.useLibrary.getState().add([plain('g')]);
      expect(await tab.db.keys('marks')).toEqual(['game/g']);
      await vi.advanceTimersByTimeAsync(4_100);
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(async () => expect(await tab.db.keys('marks')).toEqual([]), 3000);
    const b = await other();
    await b.sync.round();
    expect(await b.db.keys('games')).toEqual(['g']);
  });

  it('works on without a connection and catches up later', async () => {
    const { tab } = await member();
    cut();
    await tab.useLibrary.getState().add([plain('g')]);
    await tab.look();
    expect([tab.standing(), await tab.db.keys('marks')]).toEqual(['unreachable', ['game/g']]);
    // A new visit opens as always, and the password of this browser still counts.
    await tab.close();
    const again = await visit();
    expect([again.me()?.name, again.useAccounts.getState().locked]).toEqual([who, false]);
    await again.signIn(again.me()!.id, PASSWORD);
    await expect(again.signIn(again.me()!.id, 'something else')).rejects.toThrow('doesn\'t answer');
    host.before = null;
    await again.look();
    expect([again.standing(), await again.db.count('marks')]).toEqual(['fine', 0]);
  });

  it('says so when a review can not be had', async () => {
    const { tab } = await member();
    const b = await other();
    const game = done(plain('g', { userColor: 'w' }), trap.review);
    await b.db.put('games', 'g', game);
    await b.sync.round();
    await tab.look();
    const open = () => tab.derived.openReview(tab.useLibrary.getState().get('g')!);
    // The other device has not sent it yet.
    await expect(open()).rejects.toMatchObject({ why: 'missing' });
    expect(tab.useLibrary.getState().get('g')?.review.state).toBe('done');
    await b.db.put('reviews', 'g', { ...trap.review, gameId: 'g' });
    await b.sync.round();
    cut();
    await expect(open()).rejects.toMatchObject({ why: 'unreachable' });
    host.before = null;
    expect(await open()).toMatchObject({ gameId: 'g' });
    // From now on it is here.
    cut();
    expect(await open()).toMatchObject({ gameId: 'g' });
    // The puzzles from it are made as well, and the other device gets them once.
    const { puzzles } = tab.useTraining.getState();
    expect(puzzles.length).toBeGreaterThan(0);
    host.before = null;
    await tab.look();
    await b.sync.round();
    expect((await b.db.keys('puzzles')).sort()).toEqual(puzzles.map((p) => p.id).sort());
    await tab.useTraining.getState().sync(tab.useLibrary.getState().get('g')!, { ...trap.review, gameId: 'g' });
    host.log.length = 0;
    await tab.look();
    expect(host.log.filter((l) => l.endsWith('push'))).toEqual([]);
  });

  it('works out old reviews again without sending them all', async () => {
    const { tab } = await member();
    const b = await other();
    const games = Array.from({ length: 3 }, (_, i) => done(plain(`g${i}`, { userColor: 'w' }), trap.review));
    await b.db.putMany('games', games.map((g) => [g.id, g]));
    await b.db.putMany('reviews', games.map((g) => [g.id, { ...trap.review, gameId: g.id, rules: trap.review.rules - 1 }]));
    await b.sync.round();
    await tab.look();
    await tab.derived.refreshDerived();
    const digests = tab.useLibrary.getState().games.map((g) => g.review.state === 'done' && !!g.review.digest);
    expect(digests).toEqual([true, true, true]);
    expect((await tab.db.keys('marks')).filter((m) => m.startsWith('review/'))).toEqual([]);
    expect((await tab.db.keys('marks')).filter((m) => m.startsWith('game/'))).toHaveLength(3);
    await tab.look();
    await b.sync.round();
    expect((await b.get<GameRecord>('games', 'g1'))?.review).toHaveProperty('digest');
  });

  it('hears from another tab', async () => {
    const { tab } = await member();
    const second = await visit(browser, shelf());
    await second.look();
    tab.use();
    await tab.useLibrary.getState().add([plain('g')]);
    await vi.waitFor(() => expect(second.useLibrary.getState().games.map((g) => g.id)).toEqual(['g']));
    // Options go through the storage of the browser.
    tab.useSettings.getState().set({ board: 'walnut' });
    second.win.dispatchEvent(Object.assign(new Event('storage'), { key: 'hindsight-settings' }));
    expect(second.useSettings.getState().board).toBe('walnut');
  });
});

describe('the own account', () => {
  it('changes its name on every device', async () => {
    const { tab } = await member();
    const second = await visit(newBrowser());
    await (await second.signInOnline(who, PASSWORD, true)).enter(true);
    await second.look();
    tab.use();
    await expect(tab.renameOnline('​ ')).rejects.toThrow('can\'t be used');
    await tab.renameOnline(`${who}  the Great`);
    expect(tab.me()?.name).toBe(`${who} the Great`);
    await tab.look();
    expect(tab.standing()).toBe('fine');
    await second.look();
    expect(second.me()?.name).toBe(`${who} the Great`);
    // A device that was away for longer still gets in with the old name on its list.
    second.changeAccount(second.me()!.id, (a) => ({ ...a, name: who, online: { ...a.online!, ended: 'there' } }));
    await second.typeAgain(PASSWORD);
    expect(second.me()?.name).toBe(`${who} the Great`);
  });

  it('changes the password, and other devices have to type it', async () => {
    const { tab } = await member();
    const b = await other();
    await b.sync.round();
    await expect(tab.changePassword('not it', 'a new password 3')).rejects.toThrow('not the password');
    await expect(tab.changePassword(PASSWORD, 'abc')).rejects.toThrow('at least 8');
    await expect(tab.changePassword(PASSWORD, PASSWORD)).rejects.toThrow('your password already');
    await tab.changePassword(PASSWORD, 'a new password 3');
    await tab.look();
    expect(tab.standing()).toBe('fine');
    await expect(b.sync.round()).rejects.toMatchObject({ why: 'ended' });
    // Next time this browser asks for the new one.
    const { id } = tab.me()!;
    await expect(tab.signIn(id, PASSWORD)).rejects.toThrow('not the password');
    await tab.signIn(id, 'a new password 3');
  });

  it('locks a device that was signed out, from the next visit on', async () => {
    const { tab } = await member();
    const second = await visit(newBrowser());
    await (await second.signInOnline(who, PASSWORD, true)).enter(true);
    await second.changePassword(PASSWORD, 'a new password 3');
    await tab.look();
    expect([tab.standing(), tab.useAccounts.getState().locked]).toEqual(['ended', false]);
    await tab.close();
    const again = await visit();
    expect(again.useAccounts.getState().locked).toBe(true);
    const { id } = again.me()!;
    await expect(again.signIn(id, PASSWORD)).rejects.toThrow('not the password');
    await again.signIn(id, 'a new password 3');
    expect([again.useAccounts.getState().locked, again.me()?.online]).toEqual([false, { user: again.me()!.online!.user }]);
    await again.start();
    await again.look();
    expect(again.standing()).toBe('fine');
  });

  it('gets a new recovery code', async () => {
    const { tab, code } = await member();
    await expect(tab.renewCode('not it')).rejects.toThrow('not the password');
    const next = await tab.renewCode(PASSWORD);
    expect([next === code, tab.me()?.online?.codeOpen]).toEqual([false, true]);
    const second = await visit(newBrowser());
    await expect(second.recover(who, code, 'a new password 3', true)).rejects.toThrow('recovery code');
    await second.recover(who, next, 'a new password 3', true);
  });

  it('signs out, and the server knows', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g')]);
    expect(await tab.sendLast()).toBe(0);
    const { user } = tab.me()!.online!;
    await tab.leave();
    expect((await host.db.query('select 1 from auth.sessions where user_id = $1', [user])).rows).toEqual([]);
    const again = await visit();
    expect([again.me(), [...browser.local.kept.keys()].filter((k) => k.includes('session'))]).toEqual([null, []]);
    // The copy is still here, behind the password.
    const [a] = again.useAccounts.getState().accounts;
    await expect(again.signIn(a.id, '')).rejects.toThrow('not the password');
    await again.signIn(a.id, PASSWORD);
    const third = await visit();
    await third.look();
    expect([third.standing(), third.useLibrary.getState().games.map((g) => g.id)]).toEqual(['fine', ['g']]);
  });

  it('opens without a connection after signing out, and the server hears the password later', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g')]);
    await tab.leave();
    const again = await visit();
    cut();
    await again.signIn(again.useAccounts.getState().accounts[0].id, PASSWORD);
    const third = await visit();
    await third.look();
    expect([third.standing(), third.me()?.online?.ended, third.useLibrary.getState().games.length]).toEqual(['password', 'here', 1]);
    await expect(third.typeAgain(PASSWORD)).rejects.toThrow('doesn\'t answer');
    // Nobody has signed this device out, so the next visit isn't locked.
    const fourth = await visit();
    await fourth.look();
    expect([fourth.standing(), fourth.useAccounts.getState().locked]).toEqual(['password', false]);
    host.before = null;
    await fourth.typeAgain(PASSWORD);
    await fourth.look();
    expect([fourth.standing(), fourth.me()?.online?.ended]).toEqual(['fine', undefined]);
  });

  it('knows how much could not be sent before it goes', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g'), another]);
    cut();
    expect(await tab.sendLast()).toBe(2);
    await tab.removeHere();
    expect(tab.page.reload).toHaveBeenCalledOnce();
    expect(registry()).toMatchObject({ active: null, accounts: [] });
    expect([...browser.local.kept.keys()].sort()).toEqual(expect.arrayContaining(['hindsight-accounts']));
    expect([...browser.local.kept.keys()].filter((k) => /session|play/.test(k))).toEqual([]);
    host.before = null;
    // At the server it still is.
    const b = await other();
    await b.sync.round();
    expect(await b.db.count('games')).toBe(0);
  });

  it('is deleted everywhere, and other devices may keep what they have', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g')]);
    await tab.look();
    const second = await visit(newBrowser());
    await (await second.signInOnline(who, PASSWORD, true)).enter(true);
    await second.look();
    tab.use();
    await expect(tab.deleteEverywhere('not it')).rejects.toThrow('not the password');
    await tab.deleteEverywhere(PASSWORD);
    expect(registry().accounts).toEqual([]);
    await second.look();
    expect(second.standing()).toBe('gone');
    await expect(second.typeAgain(PASSWORD)).rejects.toThrow('was deleted');
    await second.keepHere();
    expect(second.me()?.online).toBeUndefined();
    expect([second.standing(), second.useLibrary.getState().games.map((g) => g.id), await second.db.count('marks'), await second.db.count('sync')]).toEqual(['off', ['g'], 0, 0]);
    // From here on nobody hears of it.
    host.log.length = 0;
    await second.useLibrary.getState().add([another]);
    expect([await second.db.count('marks'), host.log]).toEqual([0, []]);
    // The name is free again.
    await (await visit(newBrowser())).createOnline({ name: who, password: PASSWORD, face, stay: true });
  });
});

describe('deleting everything', () => {
  /** What the server has of the account, apart from its options and its picture. */
  const kept = async (): Promise<string[]> => (await host.db.query<{ doc: string }>(`select d.kind || '/' || d.id as doc from hindsight.documents d join hindsight.accounts a on a.id = d.account where a.name = $1 and d.data is not null and d.kind not in ('me', 'settings') order by 1`, [who])).rows.map((r) => r.doc);

  it('empties the account on every device, along with reviews that this one has only heard of', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const { tab } = await member();
    const b = await other();
    const games = ['g1', 'g2', 'g3'].map((id) => done(plain(id, { userColor: 'w' }), trap.review));
    for (const g of games) {
      await b.db.put('games', g.id, g);
      await b.db.put('reviews', g.id, { ...trap.review, gameId: g.id });
      await b.db.putMany('puzzles', puzzlesFrom(g, { ...trap.review, gameId: g.id }, 1).map((p): [string, Puzzle] => [p.id, p]));
    }
    await b.sync.round();
    tab.use();
    await tab.look();
    await tab.derived.openReview(tab.useLibrary.getState().get('g1')!);
    expect(await tab.db.keys('reviews')).toEqual(['g1']);
    tab.usePlan.getState().setGoal({ line: 'chesscom-rapid', rating: 1500, start: 1300, at: 5 });
    tab.usePractice.getState().place(1450);
    tab.useSettings.getState().set({ usernames: ['ada'], board: 'walnut' });
    await tab.look();
    expect((await kept()).filter((doc) => !doc.startsWith('puzzles/'))).toEqual(['game/g1', 'game/g2', 'game/g3', 'plan/plan', 'rating/rating', 'review/g1', 'review/g2', 'review/g3']);

    host.log.length = 0;
    await tab.deleteEverything();
    await tab.look();
    expect([await kept(), tab.standing(), await tab.db.count('marks')]).toEqual([[], 'fine', 0]);
    // Nothing had to be fetched for that.
    expect(host.log.filter((l) => l.endsWith('fetch'))).toEqual([]);
    expect((await tab.db.keys('sync')).filter((k) => k.startsWith('away/'))).toEqual([]);
    await b.sync.round();
    for (const store of ['games', 'reviews', 'puzzles', 'meta'] as const) expect([store, await tab.db.count(store), await b.db.count(store)]).toEqual([store, 0, 0]);
    // The look of the app stays.
    expect(b.settings.now).toMatchObject({ usernames: [], board: 'walnut' });
  });

  it('tells when the server has to wait for it', async () => {
    const { tab } = await member();
    await tab.useLibrary.getState().add([plain('g')]);
    await tab.look();
    cut();
    await tab.deleteEverything();
    expect([await tab.store.sendNow(), (await tab.store.unsent()) > 0, await kept()]).toEqual([false, true, ['game/g']]);
    host.before = null;
    expect([await tab.store.sendNow(), await tab.store.unsent(), await kept()]).toEqual([true, 0, []]);
  });
});

describe('the account on Chess.com', () => {
  const now = Date.now();
  const key = new Date(now - 3_600_000).toISOString().slice(0, 7);
  /** A site with two games of today, and one from ten days ago. */
  const site = (): typeof elsewhere => {
    const gameAt = (time: number, id: number) => {
      const stamp = new Date(time).toISOString();
      const [date, clock] = [stamp.slice(0, 10).replaceAll('-', '.'), stamp.slice(11, 19)];
      return {
        url: `https://www.chess.com/game/live/${id}`, time_control: '600', end_time: Math.floor(time / 1000), rated: true, time_class: 'rapid', rules: 'chess', white: { username: 'Ada', rating: 812, result: 'win' }, black: { username: 'Bo', rating: 840, result: 'resigned' },
        pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "${date}"]\n[White "Ada"]\n[Black "Bo"]\n[Result "1-0"]\n[UTCDate "${date}"]\n[UTCTime "${clock}"]\n[TimeControl "600"]\n[Link "https://www.chess.com/game/live/${id}"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`,
      };
    };
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    return (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith('/stats')) return json({});
      if (path.endsWith('/archives')) return json({ archives: [`https://api.chess.com/pub/player/ada/games/${key.replace('-', '/')}`] });
      if (path.includes('/games/')) return json({ games: [gameAt(now - 3_600_000, 11), gameAt(now - 7_200_000, 12), gameAt(now - 10 * 86_400_000, 13)] });
      return json({ username: 'ada', url: 'https://www.chess.com/member/Ada', joined: 1 });
    };
  };

  it('brings its games again when it is linked anew after everything was deleted', async () => {
    elsewhere = site();
    const { tab } = await member();
    const link = async () => tab.useProfile.getState().connect(await tab.useProfile.getState().find('ada'), { add: true, review: false });
    await link();
    const ids = tab.useLibrary.getState().games.map((g) => g.id);
    expect(ids).toHaveLength(3);
    await tab.look();
    // What is deleted on purpose stays away as long as the account is linked.
    await tab.useLibrary.getState().remove([ids[0]]);
    await tab.look();
    await tab.useProfile.getState().refresh(true);
    expect(tab.useLibrary.getState().games.map((g) => g.id)).toEqual(ids.slice(1));
    await tab.deleteEverything();
    await tab.look();
    expect([tab.useLibrary.getState().games, tab.useProfile.getState().link]).toEqual([[], null]);
    await link();
    expect(tab.useLibrary.getState().games.map((g) => g.id)).toEqual(ids);
    await tab.look();
    const b = await other();
    await b.sync.round();
    expect((await b.db.keys('games')).sort()).toEqual([...ids].sort());
  });

  it('comes along with its choice, and brings only what is new or was not deleted', async () => {
    // Two new games, and an old one that was in the library once and then deleted.
    elsewhere = site();
    const { tab } = await member();
    const b = await other();
    // The other device has looked today, and somebody has deleted one of today's games there.
    const { readMonth } = await import('@/core/profile/chesscom');
    const [first] = (await readMonth('ada', key, null, 9)).games.filter((g) => g.playedAt > now - 86_400_000);
    await b.db.put('games', first.id, first);
    await b.sync.round();
    await b.db.delete('games', [first.id]);
    const { newLink } = await import('@/store/profile');
    await b.db.put('meta', 'chesscom', { ...newLink({ name: 'ada', add: true, review: false }), at: now });
    await b.sync.round();
    await tab.look();
    await vi.waitFor(() => expect(tab.useProfile.getState()).toMatchObject({ busy: null, link: { name: 'ada', add: true, review: false } }), 4000);
    await vi.waitFor(() => expect(tab.useProfile.getState().link?.at).toBeGreaterThan(0), 4000);
    const games = tab.useLibrary.getState().games;
    expect(games).toHaveLength(1);
    expect(games[0].id).not.toBe(first.id);
    expect(games[0].playedAt).toBeGreaterThan(now - 86_400_000);
    expect(tab.useProfile.getState().briefs.length).toBeGreaterThanOrEqual(2);
  });
});
