// Linking an account on Chess.com, against an imitated site. Storage falls back to memory here.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const reviews = vi.hoisted(() => ({ started: [] as string[] }));
vi.mock('@/store/reviews', () => ({ useReviews: { getState: () => ({ startMany: (ids: string[]) => reviews.started.push(...ids), cancelAll: () => {} }) } }));
vi.mock('@/audio/sound', () => ({ playMove: () => {}, playLabel: () => {}, soundForSan: () => 'move' }));
vi.mock('@/workers/services', async (original) => {
  const book = (await import('../scripts/lib/node-data')).nodeBook();
  return { ...(await original<typeof import('@/workers/services')>()), openingBook: async () => book };
});
vi.stubGlobal('location', { hash: '' });
const { getDb } = await import('@/db/db');
const { countryName, nameIn, readProfile, readStats } = await import('@/core/profile/chesscom');
const { mainSpeed, monthName, useProfile } = await import('@/store/profile');
const { useLibrary } = await import('@/store/library');
const { usePractice } = await import('@/store/practice');
const { useSettings } = await import('@/store/settings');
const { deleteEverything, makeBackup, readBackup, restoreBackup } = await import('@/store/backup');
const { followCareer, useCareerStore } = await import('@/store/career');
const { newRating } = await import('@/core/puzzles/rating');

const NOW = Date.UTC(2026, 10, 18, 12);
/** The games of each month, by day, hour and result. */
let site: Record<string, { day: number; hour?: number; won?: boolean; rated?: boolean }[]> = {};
let asked: string[] = [];
let broken: string | null = null;
let onAsk: (path: string) => void = () => {};

const two = (n: number) => String(n).padStart(2, '0');
function gameAt(key: string, { day, hour = 12, won = true, rated = true }: { day: number; hour?: number; won?: boolean; rated?: boolean }) {
  const [y, m] = key.split('-');
  const date = `${y}.${m}.${two(day)}`;
  const url = `https://www.chess.com/game/live/${y}${m}${two(day)}${two(hour)}`;
  const pgn = `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "${date}"]\n[White "Ada"]\n[Black "Bo"]\n[Result "${won ? '1-0' : '0-1'}"]\n[UTCDate "${date}"]\n[UTCTime "${two(hour)}:00:00"]\n[WhiteElo "812"]\n[BlackElo "840"]\n[TimeControl "600"]\n[Termination "${won ? 'Ada' : 'Bo'} won by resignation"]\n[Link "${url}"]\n\n1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} Nc6 {[%clk 0:09:40]} 3. Bc4 {[%clk 0:09:41]} ${won ? '1-0' : '0-1'}`;
  return { url, pgn, time_control: '600', end_time: Date.UTC(Number(y), Number(m) - 1, day, hour, 9) / 1000, rated, time_class: 'rapid', rules: 'chess', white: { username: 'Ada', rating: 812, result: won ? 'win' : 'resigned' }, black: { username: 'Bo', rating: 840, result: won ? 'resigned' : 'win' }, accuracies: { white: 81.5, black: 60 } };
}
const reply = (body: unknown, status = 200) => ({ ok: status === 200, status, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) });
const PROFILE = { username: 'ada', url: 'https://www.chess.com/member/Ada', country: 'https://api.chess.com/pub/country/NO', joined: 1_600_000_000, title: 'WCM', name: 'Never shown' };
const STATS = {
  chess_rapid: { last: { rating: 812, date: 1_790_000_000 }, best: { rating: 900, date: 1_780_000_000 }, record: { win: 60, loss: 50, draw: 10 } },
  chess_daily: { last: { rating: 1300, date: 1_790_000_000 }, record: { win: 400, loss: 1, draw: 0 } },
  tactics: { highest: { rating: 1500 } }, puzzle_rush: { best: { score: 21 } }, fide: 0,
};

vi.stubGlobal('fetch', async (input: string, init?: { signal?: AbortSignal }) => {
  const path = new URL(input).pathname.replace('/pub/player/', '');
  asked.push(path);
  onAsk(path);
  init?.signal?.throwIfAborted();
  if (broken && path.endsWith(broken)) throw new TypeError('no network');
  const [name, ...rest] = path.split('/');
  if (name !== 'ada') return reply({ message: 'not found' }, 404);
  if (!rest.length) return reply(PROFILE);
  if (rest[0] === 'stats') return reply(STATS);
  if (rest[1] === 'archives') return reply({ archives: Object.keys(site).sort().map((k) => `https://api.chess.com/pub/player/ada/games/${k.replace('-', '/')}`) });
  return reply({ games: (site[`${rest[1]}-${rest[2]}`] ?? []).map((g) => gameAt(`${rest[1]}-${rest[2]}`, g)) });
});

const profile = () => useProfile.getState();
const library = () => useLibrary.getState().games;
const months = () => asked.filter((p) => /games\/\d/.test(p)).map((p) => p.slice(-7).replace('/', '-'));
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ day: 1 + Math.floor(i / 20), hour: i % 20 }));
const connect = async (options = { add: true, review: true }) => profile().connect(await profile().find('ada'), options);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  broken = null;
  onAsk = () => {};
  await deleteEverything();
  useLibrary.setState({ games: [], loaded: true });
  usePractice.setState({ loaded: true, log: [], rating: newRating(), placed: false, runs: [], mixes: [] });
  useProfile.setState({ loaded: false, link: null, briefs: [], busy: null, error: null, news: [] });
  asked = [];
  reviews.started = [];
  site = { '2026-11': [{ day: 17 }, { day: 16, won: false }], '2026-10': many(40), '2026-08': many(5) };
});

describe('what the site tells', () => {
  it('takes a name or the address of a profile', () => {
    expect(['Ada', ' @ada ', 'https://www.chess.com/member/Ada', 'chess.com/stats/live/rapid/ada', 'https://www.chess.com/@/ada'].map(nameIn)).toEqual(['Ada', 'ada', 'Ada', expect.anything(), 'ada']);
  });
  it('reads profile and ratings, without the real name', async () => {
    expect(await readProfile('ada')).toEqual({ name: 'Ada', url: 'https://www.chess.com/member/Ada', title: 'WCM', country: 'NO', joined: 1_600_000_000_000 });
    const stats = await readStats('ada');
    expect(stats).toEqual({
      puzzles: 1500, rush: 21,
      speeds: { rapid: { rating: 812, at: 1_790_000_000_000, best: { rating: 900, at: 1_780_000_000_000 }, win: 60, draw: 10, loss: 50 }, correspondence: { rating: 1300, at: 1_790_000_000_000, win: 400, draw: 0, loss: 1 } },
    });
    // Daily chess is another game, whatever the numbers.
    expect(mainSpeed(stats)).toBe('rapid');
    expect(mainSpeed({ speeds: {} })).toBeNull();
    await expect(readProfile('nobody')).rejects.toThrow(/nobody/);
    await expect(readProfile('no such/name')).rejects.toThrow('Usernames use letters');
  });
  it('names months and countries', () => {
    expect(monthName('2026-02')).toBe('February 2026');
    expect(['NO', 'XE', 'XX', '??'].map(countryName)).toEqual(['Norway', 'England', '', '']);
  });
});

describe('linking', () => {
  it('reads the games, fills the library and finds a level for the puzzles', async () => {
    await connect();
    expect(profile()).toMatchObject({ busy: null, error: null, link: { name: 'Ada', at: NOW, months: ['2026-11', '2026-10', '2026-08'], wanted: 12, add: true } });
    expect(months()).toEqual(['2026-11', '2026-10', '2026-08']);
    expect(profile().briefs).toHaveLength(47);
    expect(profile().briefs.map((b) => b.at)).toEqual(profile().briefs.map((b) => b.at).sort((a, b) => a - b));
    expect(profile().briefs.at(-1)).toMatchObject({ outcome: 'win', end: 'resign', mine: 812, theirs: 840, speed: 'rapid', from: 'chesscom', site: [81.5, 60] });
    // The newest thirty, and ten of them are reviewed.
    expect(library()).toHaveLength(30);
    expect(library().every((g) => g.userColor === 'w')).toBe(true);
    expect(reviews.started).toEqual(library().slice(0, 10).map((g) => g.id));
    expect(useSettings.getState().usernames).toEqual(['Ada']);
    expect(usePractice.getState()).toMatchObject({ placed: true, rating: { value: 812 + 338 } });
  });
  it('leaves the library alone when asked to, and a level that is there', async () => {
    usePractice.getState().place(1700);
    await connect({ add: false, review: true });
    expect(library()).toEqual([]);
    expect(reviews.started).toEqual([]);
    expect(profile().briefs).toHaveLength(47);
    expect(usePractice.getState().rating.value).toBe(1700);
  });
  it('is still there after a restart', async () => {
    await connect();
    useProfile.setState({ loaded: false, link: null, briefs: [] });
    await profile().load();
    expect(profile().link!.name).toBe('Ada');
    expect(profile().briefs).toHaveLength(47);
  });
});

describe('looking again', () => {
  it('waits an hour, then reads only what can have changed', async () => {
    await connect();
    asked = [];
    await profile().refresh();
    expect(asked).toEqual([]);
    site['2026-11'].push({ day: 18, hour: 9 });
    vi.setSystemTime(NOW + 2 * 3_600_000);
    await profile().refresh();
    expect(months()).toEqual(['2026-11']);
    expect(profile().briefs).toHaveLength(48);
    expect(profile().news).toEqual([profile().briefs.at(-1)!.id]);
    expect(library()).toHaveLength(31);
  });
  it('keeps old months when a new one begins', async () => {
    await connect();
    asked = [];
    site['2026-12'] = [{ day: 2 }];
    vi.setSystemTime(Date.UTC(2026, 11, 3));
    await profile().refresh();
    // November is over, but it was read before it ended.
    expect(months()).toEqual(['2026-12', '2026-11']);
    expect(profile().link!.wanted).toBe(13);
    asked = [];
    await profile().refresh(true);
    expect(months()).toEqual(['2026-12']);
  });
  it('reads older years on request', async () => {
    site = Object.fromEntries([2026, 2025, 2024].flatMap((y) => Array.from({ length: 11 }, (_, m) => [`${y}-${two(m + 1)}`, [{ day: 3 }]])));
    await connect();
    expect(profile().briefs).toHaveLength(12);
    await profile().older();
    expect(profile().briefs).toHaveLength(24);
    await profile().older();
    expect(profile().briefs).toHaveLength(33);
    expect(profile().link!.wanted).toBe(33);
    // They are for the statistics. The library stays as it is.
    expect(library()).toHaveLength(12);
  });
});

describe('when something gets in the way', () => {
  it('says so, keeps what it has, and goes on later without losing a game', async () => {
    broken = '2026/10';
    await connect();
    expect(profile().error).toMatch(/Chess\.com/);
    expect(profile()).toMatchObject({ busy: null, link: { at: 0 } });
    expect(library()).toHaveLength(2);
    broken = null;
    asked = [];
    await profile().refresh();
    expect(profile()).toMatchObject({ error: null, link: { at: NOW } });
    expect(profile().briefs).toHaveLength(47);
    expect(library()).toHaveLength(30);
  });
  it('reads finished months again for their games when the first look was cut short', async () => {
    broken = '2026/08';
    site['2026-11'] = [];
    site['2026-10'] = many(25);
    await connect();
    expect(library()).toHaveLength(25);
    // Another browser tab was closed right after October was stored: its games are missing here.
    useLibrary.setState({ games: [] });
    broken = null;
    asked = [];
    await profile().refresh();
    expect(months()).toEqual(['2026-11', '2026-10', '2026-08']);
    expect(library()).toHaveLength(30);
  });
  it('is content with what it has when the reader stops it', async () => {
    onAsk = (path) => { if (path.endsWith('2026/08')) profile().stop(); };
    await connect();
    expect(profile()).toMatchObject({ busy: null, error: null, link: { at: NOW, wanted: 2 } });
    expect(profile().briefs).toHaveLength(42);
    onAsk = () => {};
    await profile().older();
    expect(profile().briefs).toHaveLength(47);
  });
  it('forgets the account, but not the games in the library', async () => {
    await connect();
    await profile().disconnect();
    expect(profile()).toMatchObject({ link: null, briefs: [] });
    expect(library()).toHaveLength(30);
    expect(await (await getDb()).count('archives')).toBe(0);
    await profile().refresh(true);
    expect(profile().link).toBeNull();
  });
});

describe('with everything else', () => {
  it('fetches a single game in full', async () => {
    await connect({ add: false, review: false });
    await profile().fetchGame(profile().briefs[0].id);
    expect(library().map((g) => g.id)).toEqual([profile().briefs[0].id]);
    await expect(profile().fetchGame('gone')).rejects.toThrow('Chess.com no longer has this game');
  });
  it('joins the games of the account with those of the library, each once', async () => {
    await connect();
    await followCareer();
    await vi.waitFor(() => expect(useCareerStore.getState().list).toHaveLength(47));
    expect(useCareerStore.getState().list.filter((b) => b.site)).toHaveLength(47);
  });
  it('travels in a backup as a name', async () => {
    await connect();
    const b = await readBackup((await makeBackup()).blob);
    expect(b.chesscom).toEqual({ name: 'Ada', add: true, review: true });
    await deleteEverything();
    expect(profile().link).toBeNull();
    asked = [];
    await restoreBackup(b, false);
    expect(profile().link!.name).toBe('Ada');
    await vi.waitFor(() => expect(profile().briefs).toHaveLength(47));
    // An account that is linked here already stays.
    await restoreBackup({ ...b, chesscom: { name: 'Else', add: true, review: true } }, false);
    expect(profile().link!.name).toBe('Ada');
  });
});
