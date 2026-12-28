import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { GameReview } from '@/core/review/types';
import { puzzlesFrom } from '@/core/training/puzzles';
import type { Puzzle } from '@/core/training/puzzles';
import { schedule } from '@/core/training/schedule';
import type { GameRecord } from '@/core/types';
import type { Solve } from '@/core/puzzles/log';
import { MemoryBackend, setMarking, type StoreName, type Touch } from '@/db/db';
import { docOf } from '@/db/marks';
import { createApi, OnlineError, type Pass } from '@/online/api';
import { KINDS, type Kind } from '@/online/docs';
import { canonical, FORMAT, hashOf, pack, rounded, toColumns, toRows, TooNew, unpack } from '@/online/pack';
import { createSync, deletedGames, markAll, type Remote } from '@/online/sync';
import type { Feat } from '@/store/feats';
import type { StoredPlan } from '@/store/plan';
import { newLink, type Link } from '@/store/profile';
import { addressOf, codeHash, newCode } from '../supabase/functions/account/names';
import { startHost, type Host } from './online/host';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28, 12);
const read = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const trap = read('trap');
const opera = read('opera');
const done = (g: GameRecord, r: GameReview, extra: object = {}): GameRecord => ({ ...g, review: { state: 'done', preset: r.preset, at: r.at, white: 80, black: 70, ...extra } });
const plain = (id: string, change: Partial<GameRecord> = {}): GameRecord => ({ ...trap.game, id, userColor: null, review: { state: 'none' }, ...change });
const solve = (at: number, id = 'p1'): Solve => ({ key: `${at}-${id}`, id, at, mode: 'rated', result: 'good', ms: 4000, rating: 1200, spread: 80, themes: [1, 2], opening: null, fen: 'fen', moves: 'e2e4 e7e5' });
const feat = (id: string, change: Partial<Feat> = {}): Feat => ({ id, best: 'good', last: 'good', n: 1, at: NOW, ms: 900, ...change });
const plan = (change: Partial<StoredPlan> = {}): StoredPlan => ({ minutes: 20, week: null, past: [], goal: null, ...change });
const week = (from: number, id = 'theme:fork') => ({ from, focus: [], tasks: [{ id, goal: 10, kind: 'theme' as const, theme: 'fork' }], minutes: 20 });

describe('packing', () => {
  it('gives the same text for the same content, whatever its order', async () => {
    expect(canonical({ b: 1, a: [{ d: undefined, c: 'x' }], e: undefined })).toBe('{"a":[{"c":"x"}],"b":1}');
    const text = canonical({ word: 'Zoé ♞ 😀', list: [1.5, null, true] });
    expect(await unpack(await pack(text))).toEqual({ word: 'Zoé ♞ 😀', list: [1.5, null, true] });
    expect(hashOf(text)).toBe(hashOf(canonical({ list: [1.5, null, true], word: 'Zoé ♞ 😀' })));
    expect(new Set(Array.from({ length: 5000 }, (_, i) => hashOf(`game ${i}`))).size).toBe(5000);
  });

  it('says so when only a newer version can read it', async () => {
    const newer = btoa(String.fromCharCode(FORMAT + 1) + atob(await pack('{}')).slice(1));
    await expect(unpack(newer)).rejects.toBeInstanceOf(TooNew);
  });

  it('turns rows into columns and back', () => {
    const rows = [{ a: 1, b: 'x' }, { a: 2, c: undefined }, { a: 3, b: 'y', c: [1] }];
    expect(toColumns(rows)).toEqual({ n: 3, all: { a: [1, 2, 3] }, some: { b: [[0, 'x'], [2, 'y']], c: [[2, [1]]] } });
    expect(toRows(toColumns(rows))).toEqual([{ a: 1, b: 'x' }, { a: 2 }, { a: 3, b: 'y', c: [1] }]);
    expect(toRows(toColumns([]))).toEqual([]);
    for (const bad of [null, {}, { n: 2, all: { a: [1] }, some: {} }, { n: 1, all: {}, some: { a: [[4, 1]] } }, { n: 1e9, all: {}, some: {} }]) expect(toRows(bad as never)).toBeNull();
  });

  it('takes a review through without a loss that anybody could notice', async () => {
    for (const { game, review } of [trap, opera]) {
      const text = canonical(KINDS.review.out(review));
      const packed = await pack(text);
      expect(KINDS.review.into(await unpack(packed), game.id)).toEqual(JSON.parse(JSON.stringify(rounded(review))));
      // Far below the 256 KB that one document may take.
      expect(packed.length).toBeLessThan(40_000);
      const record = done(game, review);
      expect(KINDS.game.into(await unpack(await pack(canonical(KINDS.game.out(record)))), game.id)).toEqual(JSON.parse(JSON.stringify(rounded(record))));
    }
  });
});

describe('documents', () => {
  it('knows which entries belong together', () => {
    const at = Date.UTC(2026, 11, 28, 23, 59, 59);
    const cases: [StoreName, string, string | null][] = [
      ['games', '1abc', 'game/1abc'], ['reviews', '1abc', 'review/1abc'], ['puzzles', '1abc:23', 'puzzles/1abc'], ['puzzles', '1abc:23:trap', 'puzzles/1abc'],
      ['attempts', `${at}-1abc:23`, 'answers/2026-12-28'], ['solves', `${at}-00x`, 'solves/2026-12-28'], ['runs', `${at}-77`, 'runs/2026-12'], ['mixes', 'm1', 'mix/m1'],
      ['feats', 'mate2-k3x9q', 'feats/mate2'], ['feats', 'endgame-lucena~2', 'feats/endgame'], ['meta', 'plan', 'plan/plan'], ['meta', 'chesscom', 'link/link'], ['meta', 'puzzle-rating', 'rating/rating'],
      ['meta', 'arrival', null], ['evals', 'x', null], ['archives', 'chesscom-2026-12', null], ['solves', '12-x', null],
    ];
    for (const [store, key, doc] of cases) expect([store, key, docOf(store, key)]).toEqual([store, key, doc]);
  });
});

/** A document outside the storage, like the options. */
function watched(start: Record<string, unknown>): Kind & { now: Record<string, unknown> } {
  const kind = {
    now: start, watched: true as const,
    read: async () => kind.now,
    write: async (_s: unknown, _id: string, next: unknown) => { kind.now = next as Record<string, unknown>; return []; },
    out: (x: unknown) => x, into: (x: unknown) => x as never, base: (x: unknown) => x,
    merge: (here: Record<string, unknown>, there: Record<string, unknown>, base: unknown) => (base ? { ...there, ...here } : { ...here, ...there }),
  };
  return kind;
}

let host: Host;
let nr = 0;
let account = '';
const open: { db: MemoryBackend }[] = [];
beforeAll(async () => {
  host = await startHost();
}, 30_000);
afterAll(() => host.close());
beforeEach(async () => {
  setMarking(true);
  // All of them come from one address, which may only make so many accounts an hour.
  await host.db.exec('delete from hindsight.tries');
  account = `Player ${++nr}`;
  await createApi(host).create(account, 'a long password', await codeHash(newCode()));
});
afterEach(() => {
  setMarking(false);
  host.before = null;
  open.length = 0;
});

/** A browser that is signed in to the account of this test. */
async function device(options: Record<string, unknown> = { theme: 'dark' }) {
  const db = new MemoryBackend();
  const api = createApi(host);
  const { access }: Pass = await api.signIn(await addressOf(account), 'a long password');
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
  const it = { db, sync, settings, touched, sent, api, pass: access, get: <T>(store: StoreName, key: string) => db.get<T>(store, key) };
  open.push(it);
  return it;
}
type Device = Awaited<ReturnType<typeof device>>;
/** Everything that devices share, as it lies in the storage. */
const STORES: StoreName[] = ['games', 'reviews', 'puzzles', 'attempts', 'solves', 'runs', 'mixes', 'feats', 'meta'];
const contents = async (d: Device, stores = STORES) => Object.fromEntries(await Promise.all(stores.map(async (s) => {
  const keys = (await d.db.keys(s)).sort();
  const values = await d.db.getMany(s, keys);
  return [s, Object.fromEntries(keys.map((k, i) => [k, rounded(JSON.parse(JSON.stringify(values[i])))]))];
})));

describe('two devices', () => {
  it('have the same after both have looked', async () => {
    const [a, b] = [await device({ theme: 'light', board: 'green' }), await device()];
    const game = done({ ...trap.game, userColor: 'w' }, trap.review, { seen: NOW });
    const puzzles = puzzlesFrom(game, trap.review, NOW);
    expect(puzzles.length).toBeGreaterThan(1);
    await a.db.put('games', game.id, game);
    await a.db.put('reviews', game.id, trap.review);
    await a.db.putMany('puzzles', puzzles.map((p) => [p.id, p]));
    await a.db.put('attempts', `${NOW}-${puzzles[0].id}`, { id: `${NOW}-${puzzles[0].id}`, puzzleId: puzzles[0].id, kind: 'mistake', theme: 'fork', grade: 'good', at: NOW });
    await a.db.putMany('solves', [solve(NOW), solve(NOW - DAY), solve(NOW - DAY + 1, 'p2')].map((s) => [s.key, s]));
    await a.db.put('runs', `${NOW}-1`, { id: `${NOW}-1`, at: NOW, mode: 'sprint', seconds: 180, score: 12, misses: 1, best: 1500, row: 9, ms: 170_000 });
    await a.db.put('mixes', 'm', { id: 'm', name: 'Forks', themes: ['fork'], opening: null, from: 1000, to: 1400, count: 0, seconds: 0, at: NOW });
    await a.db.putMany('feats', [feat('mate2-a', { over: 1 }), feat('endgame-lucena')].map((f) => [f.id, f]));
    await a.db.put('meta', 'plan', plan({ week: week(NOW), goal: { line: 'chesscom-rapid', rating: 1500, start: 1300, at: NOW } }));
    await a.db.put('meta', 'puzzle-rating', { rating: { value: 1234.56789, deviation: 80, at: NOW, n: 12 }, placed: true });
    await a.db.put('evals', 'fen', { of: 'this device' });

    expect(await a.sync.round()).toMatchObject({ name: account, refused: new Map() });
    expect(await a.sync.unsent()).toBe(0);
    await b.sync.round();
    // The review is only announced at first.
    expect([await b.sync.isAway(game.id), await b.get('reviews', game.id)]).toEqual([true, undefined]);
    await b.sync.bringRecent(() => true);
    expect(await b.sync.isAway(game.id)).toBe(false);
    expect(await contents(b)).toEqual(await contents(a));
    expect(b.settings.now).toEqual({ theme: 'light', board: 'green' });
    expect(await b.db.all('evals')).toEqual([]);
    expect(new Set(b.touched.map((t) => t.store))).toEqual(new Set(STORES));
    expect(b.sent).toEqual([]);

    // Nothing has changed, so nothing is sent, and one question is enough.
    a.sent.length = 0;
    host.log.length = 0;
    await a.sync.round();
    await b.sync.round();
    expect([a.sent, host.log]).toEqual([[], ['POST /rest/v1/rpc/hindsight_pull', 'POST /rest/v1/rpc/hindsight_pull']]);
  });

  it('send only what has really changed', async () => {
    const a = await device();
    await a.db.put('games', 'g', plain('g'));
    await a.db.put('games', 'h', plain('h'));
    await a.sync.round();
    a.sent.length = 0;
    // A review that was only begun, and a game that came in once more.
    await a.db.put('games', 'g', plain('g', { review: { state: 'partial', preset: 'fast', done: 3, total: 40 } }));
    await a.db.put('games', 'h', plain('h'));
    await a.sync.round();
    expect([a.sent, await a.sync.unsent()]).toEqual([[], 0]);
    expect((await a.get<GameRecord>('games', 'g'))!.review.state).toBe('partial');
    // Something quiet leaves no mark at all.
    await a.db.put('games', 'g', plain('g', { userColor: 'b' }), true);
    expect(await a.sync.unsent()).toBe(0);
  });

  it('bring changes together that were made at the same time', async () => {
    const [a, b] = [await device(), await device()];
    const [review, later] = [{ ...trap.review, at: NOW }, { ...trap.review, at: NOW + 5000, preset: 'deep' }];
    const id = trap.game.id;
    const base = done({ ...trap.game, userColor: null }, review);
    const puzzles = puzzlesFrom({ ...base, userColor: 'w' }, review, NOW);
    await a.db.put('games', id, base);
    await a.db.putMany('puzzles', puzzles.map((p) => [p.id, p]));
    await a.db.put('meta', 'plan', plan({ week: week(NOW), past: [{ from: NOW - 7 * DAY, to: NOW, done: 1, of: 3, share: 0.4, focus: ['Forks'] }] }));
    await a.db.put('feats', 'mate2-a', feat('mate2-a', { best: 'help', solvedAt: NOW }));
    await a.db.put('meta', 'puzzle-rating', { rating: { value: 1200, deviation: 80, at: NOW, n: 12 }, placed: true });
    await a.sync.round();
    await b.sync.round();

    // One says whose side it was, the other reviews the game again.
    await a.db.put('games', id, { ...base, userColor: 'w' });
    await b.db.put('games', id, done(base, later, { seen: NOW + 9000 }));
    await b.db.put('reviews', id, later);
    // Both answer puzzles, one of them the same one.
    const answer = (p: Puzzle, times: number): Puzzle => ({ ...p, schedule: Array.from({ length: times }).reduce<Puzzle['schedule']>((s) => schedule(s, 'good', NOW), p.schedule) });
    await a.db.put('puzzles', puzzles[0].id, answer(puzzles[0], 1));
    await b.db.put('puzzles', puzzles[0].id, answer(puzzles[0], 2));
    await b.db.put('puzzles', puzzles[1].id, answer(puzzles[1], 1));
    await a.db.put('solves', solve(NOW).key, solve(NOW));
    await b.db.put('solves', solve(NOW + 1).key, solve(NOW + 1));
    await a.db.put('feats', 'mate2-a', feat('mate2-a', { best: 'help', solvedAt: NOW, n: 3, at: NOW + 50, last: 'bad' }));
    await b.db.put('feats', 'mate2-a', feat('mate2-a', { solvedAt: NOW, n: 2, at: NOW + 10 }));
    await b.db.put('feats', 'mate2-b', feat('mate2-b'));
    // One wants more time, the other a goal, and only one has solved more puzzles.
    await a.db.put('meta', 'plan', plan({ ...(await a.get<StoredPlan>('meta', 'plan'))!, minutes: 45 }));
    await b.db.put('meta', 'plan', plan({ ...(await b.get<StoredPlan>('meta', 'plan'))!, goal: { line: 'chesscom-rapid', rating: 1500, start: 1300, at: NOW } }));
    await a.db.put('meta', 'puzzle-rating', { rating: { value: 1210, deviation: 80, at: NOW + 1, n: 13 }, placed: true });
    await b.db.put('meta', 'puzzle-rating', { rating: { value: 1300, deviation: 70, at: NOW, n: 19 }, placed: true });

    await a.sync.round();
    await b.sync.round();
    await a.sync.round();
    await a.sync.bringRecent(() => true);
    expect(await contents(a)).toEqual(await contents(b));
    expect(await a.get('games', id)).toMatchObject({ userColor: 'w', review: { at: NOW + 5000, preset: 'deep', seen: NOW + 9000 } });
    expect(await a.get('reviews', id)).toMatchObject({ preset: 'deep' });
    expect((await a.get<Puzzle>('puzzles', puzzles[0].id))!.schedule.seen).toBe(2);
    expect((await a.get<Puzzle>('puzzles', puzzles[1].id))!.schedule.seen).toBe(1);
    expect((await a.db.keys('solves')).length).toBe(2);
    expect(await a.get('feats', 'mate2-a')).toMatchObject({ best: 'good', last: 'bad', n: 3 });
    expect(await a.get('meta', 'plan')).toMatchObject({ minutes: 45, goal: { rating: 1500 }, week: { from: NOW }, past: [{ done: 1 }] });
    expect(await a.get('meta', 'puzzle-rating')).toMatchObject({ rating: { n: 19 } });
    expect([await a.sync.unsent(), await b.sync.unsent()]).toEqual([0, 0]);
  });

  it('agree on which review of a game counts', async () => {
    const [a, b] = [await device(), await device()];
    const id = trap.game.id;
    const [early, late] = [{ ...trap.review, at: NOW }, { ...trap.review, at: NOW + 1000 }];
    // Both without a connection. The one that goes first has the better one, then the other way round.
    for (const [first, second] of [[late, early], [early, late]]) {
      const shift = first === late ? 0 : 10_000;
      await a.db.put('games', id, done(trap.game, { ...first, at: first.at + shift }));
      await a.db.put('reviews', id, { ...first, at: first.at + shift });
      await b.db.put('games', id, done(trap.game, { ...second, at: second.at + shift }));
      await b.db.put('reviews', id, { ...second, at: second.at + shift });
      await a.sync.round();
      await b.sync.round();
      await a.sync.round();
      await a.sync.bringRecent(() => true);
      await b.sync.bringRecent(() => true);
      for (const d of [a, b]) {
        expect((await d.get<GameReview>('reviews', id))!.at).toBe(NOW + 1000 + shift);
        expect(await d.get('games', id)).toMatchObject({ review: { at: NOW + 1000 + shift } });
        expect(await d.sync.unsent()).toBe(0);
      }
    }
  });

  it('delete for each other', async () => {
    const [a, b] = [await device(), await device()];
    const id = trap.game.id;
    const puzzles = puzzlesFrom({ ...trap.game, userColor: 'w' }, trap.review, NOW);
    await a.db.put('games', id, done(trap.game, trap.review));
    await a.db.put('reviews', id, trap.review);
    await a.db.put('games', 'other', plain('other'));
    await a.sync.round();
    await b.sync.round();
    await b.sync.bringRecent(() => true);
    // Here the game goes, while there it was looked at and reviewed once more.
    await a.db.delete('games', [id]);
    await a.db.delete('reviews', [id]);
    await b.db.put('games', id, done(trap.game, trap.review, { seen: NOW }));
    await b.db.put('reviews', id, { ...trap.review, at: NOW * 2 });
    await b.db.putMany('puzzles', puzzles.map((p) => [p.id, p]));
    await a.sync.round();
    expect(a.sent.at(-1)!.sort()).toEqual([`game/${id} gone`, `review/${id} gone`]);
    await b.sync.round();
    await a.sync.round();
    for (const d of [a, b]) {
      expect(await contents(d, ['games', 'reviews', 'puzzles'])).toMatchObject({ games: { other: { id: 'other' } }, reviews: {}, puzzles: {} });
      expect(await d.db.keys('games')).toEqual(['other']);
      expect(await d.sync.unsent()).toBe(0);
      expect(await deletedGames(d.db, [id, 'other', 'never'])).toEqual(new Set([id]));
    }
    // Someone who wants it back can have it.
    await b.db.put('games', id, trap.game);
    await b.sync.round();
    await a.sync.round();
    expect((await a.get<GameRecord>('games', id))?.id).toBe(id);
    expect(await deletedGames(a.db, [id])).toEqual(new Set());
    // Something that was made and thrown away before anybody heard of it.
    await a.db.put('games', 'short', plain('short'));
    await a.db.delete('games', ['short']);
    a.sent.length = 0;
    await a.sync.round();
    expect([a.sent, await a.sync.unsent()]).toEqual([[], 0]);
  });

  it('delete a review along with its game that was only announced', async () => {
    const [a, b] = [await device(), await device()];
    const id = trap.game.id;
    await a.db.put('games', id, done(trap.game, trap.review));
    await a.db.put('reviews', id, trap.review);
    await a.sync.round();
    await b.sync.round();
    await b.db.delete('games', [id]);
    await b.db.delete('reviews', [id]);
    // Without its review, the game comes back.
    await b.db.put('games', id, plain(id));
    await b.sync.round();
    await a.sync.round();
    expect([await a.db.keys('games'), await a.db.keys('reviews')]).toEqual([[id], []]);
  });

  it('keep a review when its game was deleted and added again, and others still have it as reviewed', async () => {
    const [a, b, c] = [await device(), await device(), await device()];
    const id = trap.game.id;
    await a.db.put('games', id, done(trap.game, trap.review));
    await a.db.put('reviews', id, trap.review);
    for (const d of [a, b, c]) await d.sync.round();
    await b.sync.bring([id]);
    await b.db.delete('games', [id]);
    await b.db.delete('reviews', [id]);
    await b.db.put('games', id, plain(id, { importedAt: NOW }));
    // Meanwhile the third device says which side was the reader's.
    await c.db.put('games', id, { ...(await c.get<GameRecord>('games', id))!, userColor: 'w' });
    await c.sync.round();
    for (const d of [b, a, c]) await d.sync.round();
    for (const d of [a, b, c]) {
      expect((await d.get<GameRecord>('games', id))!.review).toMatchObject({ state: 'done', at: trap.review.at });
      await d.sync.bringRecent(() => true);
      expect((await d.get<GameReview>('reviews', id))?.at).toBe(trap.review.at);
      expect(await d.sync.unsent()).toBe(0);
    }
  });

  it('do not get a game back that was deleted while the other side has not looked', async () => {
    const [a, b] = [await device(), await device()];
    await a.db.put('games', 'g', plain('g'));
    await a.sync.round();
    await b.sync.round();
    await a.db.delete('games', ['g']);
    await b.db.put('games', 'g', plain('g', { userColor: 'b' }));
    await b.sync.round();
    await a.sync.round();
    await b.sync.round();
    expect([await a.db.keys('games'), await b.db.keys('games')]).toEqual([[], []]);
  });

  it('keep a new game of the same id that was added after the old one was deleted', async () => {
    const [a, b] = [await device(), await device()];
    await a.db.put('games', 'g', plain('g'));
    await a.sync.round();
    await a.db.delete('games', ['g']);
    await a.sync.round();
    await a.db.put('solves', solve(NOW).key, solve(NOW));
    await a.sync.round();
    // This one starts from nothing and has the game from somewhere else.
    await b.db.put('games', 'g', plain('g'));
    await b.sync.round();
    await a.sync.round();
    expect([await a.db.keys('games'), await b.db.keys('games')]).toEqual([['g'], ['g']]);
  });

  it('share the options, but not those of one device', async () => {
    const [a, b] = [await device({ theme: 'light', board: 'green' }), await device({ theme: 'dark', board: 'wood' })];
    await a.sync.round();
    // A new device takes over what the account says.
    await b.sync.round();
    expect(b.settings.now).toEqual({ theme: 'light', board: 'green' });
    b.settings.now = { ...b.settings.now, board: 'blue' };
    await b.sync.round();
    await a.sync.round();
    expect(a.settings.now).toEqual({ theme: 'light', board: 'blue' });
  });

  it('link an account on Chess.com for each other', async () => {
    const [a, b] = [await device(), await device()];
    const linked: Link = { ...newLink({ name: 'ada', add: true, review: true }), at: NOW, months: ['2026-12', '2026-11'], stats: { speeds: { rapid: { rating: 1400, at: NOW, win: 1, draw: 0, loss: 0 } } } };
    // Not before the first look has worked.
    await a.db.put('meta', 'chesscom', { ...linked, at: 0 });
    await a.sync.round();
    expect([a.sent, await a.sync.unsent()]).toEqual([[['settings/settings']], 1]);
    await a.db.put('meta', 'chesscom', linked);
    await a.sync.round();
    await b.sync.round();
    expect(await b.get('meta', 'chesscom')).toEqual({ ...newLink({ name: 'ada', add: true, review: true }), since: Date.UTC(2026, 11, 28) });
    // Each reads the ratings and months by itself. That is nothing the other has to hear about, on the same day at least.
    await b.db.put('meta', 'chesscom', { ...linked, at: NOW + 1000, since: Date.UTC(2026, 11, 28) });
    b.sent.length = 0;
    await b.sync.round();
    expect(b.sent).toEqual([]);
    await b.db.put('archives', 'chesscom-2026-12', { key: '2026-12' });
    await b.db.put('meta', 'chesscom', { ...linked, at: NOW + 2000, review: false });
    await b.sync.round();
    await a.sync.round();
    expect(await a.get('meta', 'chesscom')).toEqual({ ...linked, review: false });
    // Another name, and what was read of the old one goes.
    await a.db.put('meta', 'chesscom', { ...linked, name: 'bo' });
    await a.sync.round();
    await b.sync.round();
    expect([(await b.get<Link>('meta', 'chesscom'))!.name, await b.db.keys('archives')]).toEqual(['bo', []]);
    // And none at all.
    await b.db.delete('meta', ['chesscom']);
    await b.sync.round();
    await a.sync.round();
    expect(await a.get('meta', 'chesscom')).toBeUndefined();
  });
});

describe('when something goes wrong', () => {
  it('sends again what got lost on the way, and only once', async () => {
    const a = await device();
    await a.db.put('games', 'g', plain('g'));
    await a.db.put('reviews', 'g', { ...trap.review, gameId: 'g' });
    // The server takes it, but its answer never comes.
    let cut = true;
    host.before = async (path, request) => {
      if (!cut || !path.endsWith('_push')) return;
      cut = false;
      await host.fetch(new Request(request.clone()));
      throw new TypeError('Failed to fetch');
    };
    await expect(a.sync.round()).rejects.toMatchObject({ why: 'unreachable' });
    expect(await a.sync.unsent()).toBe(2);
    host.before = null;
    a.sent.length = 0;
    await a.sync.round();
    expect([a.sent, await a.sync.unsent()]).toEqual([[], 0]);
    const b = await device();
    await b.sync.round();
    expect(await b.db.keys('games')).toEqual(['g']);
  });

  it('hears a faster device first', async () => {
    const [a, b] = [await device(), await device()];
    await a.db.put('games', 'a', plain('a'));
    await b.db.put('games', 'b', plain('b'));
    // While one is about to send, the other gets in between.
    let once = true;
    host.before = async (path) => {
      if (!once || !path.endsWith('_push')) return;
      once = false;
      await b.sync.round();
    };
    await a.sync.round();
    host.before = null;
    await b.sync.round();
    expect([(await a.db.keys('games')).sort(), (await b.db.keys('games')).sort()]).toEqual([['a', 'b'], ['a', 'b']]);
  });

  it('keeps a change that is made while the last one is on its way', async () => {
    const a = await device();
    await a.db.put('games', 'g', plain('g'));
    let once = true;
    host.before = async (path) => {
      if (!once || !path.endsWith('_push')) return;
      once = false;
      await a.db.put('games', 'g', plain('g', { userColor: 'w' }));
    };
    await a.sync.round();
    expect(await a.sync.unsent()).toBe(1);
    await a.sync.round();
    const b = await device();
    await b.sync.round();
    expect(await b.get('games', 'g')).toMatchObject({ userColor: 'w' });
  });

  it('leaves damaged documents alone, and those of a newer version', async () => {
    const a = await device();
    await a.db.put('games', 'g', plain('g'));
    await a.sync.round();
    const { rev } = await a.api.pull(0, a.pass);
    await a.api.push(rev, [
      { k: 'game', i: 'g', d: btoa('\x01not packed') }, { k: 'game', i: 'h', d: await pack('{"id":"h"}') }, { k: 'plan', i: 'plan', d: await pack('17') },
      { k: 'solves', i: '2026-12-28', d: await pack('null') }, { k: 'future', i: 'x', d: await pack('{}') }, { k: 'game', i: 'ok', d: await pack(canonical(KINDS.game.out(plain('ok')))) },
    ], a.pass);
    await a.sync.round();
    expect((await a.db.keys('games')).sort()).toEqual(['g', 'ok']);
    expect(await a.get('meta', 'plan')).toBeUndefined();
    // Something that this version can't read at all stops it, so that it isn't lost here.
    const newer = btoa(String.fromCharCode(FORMAT + 1));
    const now = await a.api.pull(0, a.pass);
    await a.api.push(now.rev, [{ k: 'game', i: 'new', d: newer }], a.pass);
    await expect(a.sync.round()).rejects.toBeInstanceOf(TooNew);
    await expect(a.sync.round()).rejects.toBeInstanceOf(TooNew);
  });

  it('goes on with the rest when the account is full, and tries again when there is room', async () => {
    const a = await device();
    await a.db.put('games', 'g', plain('g'));
    await a.db.put('games', 'old', plain('old', { playedAt: 1 }));
    await a.sync.round();
    await host.db.exec(`update hindsight.limits set account_bytes = (select bytes + 3000 from hindsight.accounts where name = '${account}')`);
    await a.db.put('reviews', 'g', { ...trap.review, gameId: 'g' });
    await a.db.put('solves', solve(NOW).key, solve(NOW));
    const r = await a.sync.round();
    expect([...r.refused]).toEqual([['review/g', 'full']]);
    a.sent.length = 0;
    await a.sync.round();
    expect(a.sent).toEqual([]);
    await host.db.exec('update hindsight.limits set account_bytes = 31457280');
    await a.db.delete('games', ['old']);
    await a.sync.round();
    await a.sync.round();
    expect([await a.sync.unsent(), a.sent]).toEqual([0, [['game/old gone'], ['review/g']]]);
  });

  it('starts over when the server was set back', async () => {
    const [a, b] = [await device(), await device()];
    await a.db.put('games', 'g', plain('g'));
    await a.sync.round();
    await b.sync.round();
    await host.db.exec(`delete from hindsight.documents where account = (select id from hindsight.accounts where name = '${account}'); update hindsight.accounts set rev = 0, bytes = 0 where name = '${account}'`);
    await a.sync.round();
    const c = await device();
    await c.sync.round();
    expect(await c.db.keys('games')).toEqual(['g']);
    await b.sync.round();
    expect(await b.sync.unsent()).toBe(0);
  });

  it('says when the account is gone or the device was signed out', async () => {
    const [a, b] = [await device(), await device()];
    await a.api.setPassword('another long password', a.pass);
    await expect(b.sync.round()).rejects.toMatchObject({ why: 'ended' });
    await a.api.remove(a.pass);
    await expect(a.sync.round()).rejects.toBeInstanceOf(OnlineError);
    await expect(a.sync.round()).rejects.toMatchObject({ why: 'gone' });
  });
});

describe('a long history', () => {
  it('goes up and comes down in portions, the latest games first', async () => {
    const a = await device();
    setMarking(false);
    const games = Array.from({ length: 1500 }, (_, i) => plain(`g${i}`, { playedAt: NOW - i * DAY, review: i < 260 ? { state: 'done', preset: 'fast', at: NOW, white: 80, black: 70 } : { state: 'none' } }));
    await a.db.putMany('games', games.map((g) => [g.id, g]));
    await a.db.putMany('reviews', games.slice(0, 260).map((g) => [g.id, { ...trap.review, gameId: g.id }]));
    setMarking(true);
    // Someone who was here before the account went online.
    await markAll(a.db);
    expect(await a.sync.unsent()).toBe(1760);
    await a.sync.round();
    expect(await a.sync.unsent()).toBe(0);
    expect(a.sent[0].slice(0, 3)).toEqual(['settings/settings', 'game/g0', 'game/g1']);
    expect(Math.max(...a.sent.map((s) => s.length))).toBeLessThanOrEqual(200);
    expect(a.sent.flat().findIndex((d) => d.startsWith('review/'))).toBe(1501);
    const b = await device();
    await b.sync.round();
    expect(await b.db.count('games')).toBe(1500);
    expect(await b.db.count('reviews')).toBe(0);
    await b.sync.bringRecent(() => true);
    // The rest comes when somebody opens it.
    expect([await b.db.count('reviews'), await b.sync.isAway('g199'), await b.sync.isAway('g200')]).toEqual([200, false, true]);
    await b.sync.bring(['g255', 'nothing']);
    expect((await b.get<GameReview>('reviews', 'g255'))?.gameId).toBe('g255');
  }, 60_000);
});

describe('any order of things', () => {
  /** Numbers that look random and are the same every time. */
  const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // "SEEDS=100-150 npx vitest run tests/sync.test.ts -t order" tries others.
  const [from, to] = (process.env.SEEDS ?? '1-6').split('-').map(Number);
  it.each(Array.from({ length: to - from + 1 }, (_, i) => from + i))('ends with the same on all devices (%i)', async (seed) => {
    const roll = dice(seed);
    const upTo = (n: number): number => Math.floor(roll() * n);
    const devices = [await device(), await device(), await device()];
    let clock = NOW;
    host.before = async (path, request) => {
      if (!path.includes('/rpc/') || roll() > 0.12) return;
      // Half of the requests that fail have arrived all the same.
      if (roll() < 0.5) await host.fetch(new Request(request.clone())).catch(() => {});
      throw new TypeError('Failed to fetch');
    };
    const act = async (d: Device): Promise<void> => {
      clock += 1000 + upTo(5) * 3_600_000;
      const id = `g${upTo(5)}`;
      const game = await d.get<GameRecord>('games', id);
      const at = clock;
      switch (upTo(12)) {
        case 0: case 1: return d.db.put('games', id, game ?? plain(id, { playedAt: at, importedAt: at }));
        case 2: if (game) await d.db.put('games', id, { ...game, userColor: ([null, 'w', 'b'] as const)[upTo(3)] }); return;
        case 3: if (game) {
          await d.db.put('reviews', id, { ...trap.review, gameId: id, at });
          await d.db.put('games', id, done(game, { ...trap.review, at }));
          await d.db.putMany('puzzles', puzzlesFrom({ ...game, userColor: 'w' }, trap.review, at).map((p) => [p.id, p]));
        } return;
        case 4: if (game?.review.state === 'done') await d.db.put('games', id, { ...game, review: { ...game.review, seen: at } }); return;
        case 5: {
          const puzzles = (await d.db.all<Puzzle>('puzzles')).filter((p) => p.gameId === id);
          await d.db.delete('games', [id]);
          await d.db.delete('reviews', [id]);
          return d.db.delete('puzzles', puzzles.map((p) => p.id));
        }
        case 6: {
          const p = (await d.db.all<Puzzle>('puzzles'))[0];
          if (p) await d.db.put('puzzles', p.id, { ...p, schedule: schedule(p.schedule, 'good', at) });
          return;
        }
        case 7: case 8: return d.db.put('solves', solve(at).key, solve(at));
        case 9: {
          const f = feat(`mate2-${upTo(3)}`, { at, n: 1 + upTo(9) });
          return d.db.put('feats', f.id, f);
        }
        case 10: return d.db.put('meta', 'puzzle-rating', { rating: { value: 1000 + upTo(500), deviation: 70, at, n: upTo(50) }, placed: true });
        default: d.settings.now = { ...d.settings.now, board: `b${upTo(9)}` };
      }
    };
    for (let i = 0; i < 160; i++) {
      const d = devices[upTo(3)];
      if (roll() < 0.7) await act(d);
      else await d.sync.round().catch((e: unknown) => expect(e).toMatchObject({ why: 'unreachable' }));
    }
    host.before = null;
    for (let i = 0; i < 2; i++) for (const d of devices) await d.sync.round();
    for (const d of devices) {
      await d.sync.bringRecent(() => true);
      expect(await d.sync.unsent()).toBe(0);
    }
    const [a, b, c] = await Promise.all(devices.map((d) => contents(d)));
    // The reviews first, and only which ones: the rest would be a wall of text.
    const which = (x: typeof a) => ({ games: Object.values(x.games as Record<string, GameRecord>).map((g) => [g.id, g.review.state === 'done' && g.review.at]), reviews: Object.values(x.reviews as Record<string, GameReview>).map((r) => [r.gameId, r.at]) });
    expect(which(b)).toEqual(which(a));
    expect(which(c)).toEqual(which(a));
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(devices[1].settings.now).toEqual(devices[0].settings.now);
    // A finished review is there for every game that says so, and for no other.
    const finished = Object.values(a.games as Record<string, GameRecord>).filter((g) => g.review.state === 'done').map((g) => [g.id, (g.review as { at: number }).at]);
    expect(Object.values(a.reviews as Record<string, GameReview>).map((r) => [r.gameId, r.at])).toEqual(finished);
    // Another round finds nothing to do.
    for (const d of devices) {
      d.sent.length = 0;
      await d.sync.round();
      expect(d.sent).toEqual([]);
    }
  }, 60_000);
});
