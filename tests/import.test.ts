import { describe, expect, it, vi } from 'vitest';
import { importGames, ImportError, midnight, type ImportFilters } from '@/core/import/online';

const pgn = (white: string, black: string, result: string, date: string, tc: string, moves = '1. e4 {[%clk 0:02:59]} 1... e5 {[%clk 0:02:58]}') =>
  `[Event "x"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n[UTCDate "${date}"]\n[UTCTime "12:00:00"]\n[WhiteElo "1500"]\n[BlackElo "1490"]\n[TimeControl "${tc}"]\n\n${moves} ${result}\n`;

const all: ImportFilters = { speeds: [], color: 'any', result: 'any', max: 50 };

/** Where Chess.com keeps its games. */
const GAME = 'https://www.chess.com/game/live/';
const ids = (games: { url?: string }[]) => games.map((g) => g.url?.replace(GAME, ''));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function chesscom() {
  const base = 'https://api.chess.com/pub/player/ada/games';
  const routes: Record<string, unknown> = {
    [`${base}/archives`]: { archives: [`${base}/2023/12`, `${base}/2024/01`, `${base}/2024/02`] },
    [`${base}/2023/12`]: { games: [{ url: `${GAME}u0`, rules: 'chess', pgn: pgn('Ada', 'x', '1-0', '2023.12.30', '600') }] },
    [`${base}/2024/01`]: {
      games: [
        { url: `${GAME}u1`, rules: 'chess', pgn: pgn('Ada', 'bob', '1-0', '2024.01.05', '180+2') },
        { url: `${GAME}u2`, rules: 'chess960', pgn: pgn('Ada', 'bob', '1-0', '2024.01.06', '180+2') },
        { url: `${GAME}u3`, rules: 'chess', pgn: pgn('cy', 'ADA', '1-0', '2024.01.20', '600') },
      ],
    },
    [`${base}/2024/02`]: { games: [{ url: `${GAME}u4`, rules: 'chess', pgn: pgn('di', 'Ada', '1/2-1/2', '2024.02.02', '180+2') }] },
  };
  return vi.fn(async (url: string | URL | Request) => (routes[String(url)] ? json(routes[String(url)]) : json({}, 404))) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('Chess.com import', () => {
  it('reads newest first, skips variants and works out the user colour', async () => {
    const games = await importGames('chesscom', 'ada', all, { fetch: chesscom() });
    expect(ids(games)).toEqual(['u4', 'u3', 'u1', 'u0']);
    expect(games.map((g) => g.userColor)).toEqual(['b', 'b', 'w', 'w']);
    expect(games[2].moves[0].clock).toBe(179);
  });

  it('applies filters and only downloads the months it needs', async () => {
    const f = chesscom();
    const games = await importGames('chesscom', 'ada', { ...all, from: '2024-01-02', to: '2024-01-30', speeds: ['blitz'], color: 'w', result: 'win' }, { fetch: f });
    expect(ids(games)).toEqual(['u1']);
    expect(f.mock.calls.map((c) => String(c[0]).slice(-7))).toEqual(['rchives', '2024/01']);
  });

  it('counts a daily game by the day it ended, and speeds the way the site does', async () => {
    const base = 'https://api.chess.com/pub/player/ada/games';
    const noon = (day: number) => new Date(2024, 1, day, 12).getTime() / 1000;
    const games = [
      { url: `${GAME}d1`, rules: 'chess', time_class: 'daily', end_time: noon(10), pgn: pgn('Ada', 'bob', '1-0', '2024.01.15', '1/86400') },
      { url: `${GAME}d2`, rules: 'chess', time_class: 'blitz', end_time: noon(11), pgn: pgn('Ada', 'bob', '1-0', '2024.02.11', '300+5') },
      { url: `${GAME}d3`, rules: 'chess', time_class: 'rapid', end_time: noon(12), pgn: pgn('Ada', 'bob', '1-0', '2024.02.12', '1800') },
    ];
    const f = (async (u: string) => json(u.endsWith('archives') ? { archives: [`${base}/2024/02`] } : { games })) as unknown as typeof fetch;
    const find = async (more: Partial<ImportFilters>) => ids(await importGames('chesscom', 'ada', { ...all, ...more }, { fetch: f })).sort();
    expect(await find({ from: '2024-02-01', to: '2024-02-10' })).toEqual(['d1']);
    // The list goes by the end too, so a game that just ended is on top.
    const [last] = (await importGames('chesscom', 'ada', { ...all, speeds: ['correspondence'] }, { fetch: f }));
    expect(last).toMatchObject({ playedAt: noon(10) * 1000, date: '2024-02-10' });
    expect(await find({ speeds: ['correspondence'] })).toEqual(['d1']);
    expect(await find({ speeds: ['blitz'] })).toEqual(['d2']);
    expect(await find({ speeds: ['rapid'] })).toEqual(['d3']);
    expect(await find({ speeds: ['classical'] })).toEqual(['d3']);
  });

  it('reads the months that a day of the reader touches', async () => {
    // The site files games by months in UTC. The first day of a month can begin in the one before.
    const f = chesscom();
    await importGames('chesscom', 'ada', { ...all, from: '2024-02-01', to: '2024-02-01' }, { fetch: f });
    const first = [0, 1].map((later) => new Date(midnight('2024-02-01', later) - later).toISOString().slice(0, 7).replace('-', '/'));
    expect(f.mock.calls.slice(1).map((c) => String(c[0]).slice(-7)).reverse()).toEqual([...new Set(first)]);
  });

  it('keeps what came in before the connection broke', async () => {
    const inner = chesscom();
    const f = (async (u: string) => {
      if (String(u).endsWith('2024/01')) return new Response('{"games": [{"url": "htt');
      return inner(u);
    }) as unknown as typeof fetch;
    const seen: string[][] = [];
    const search = importGames('chesscom', 'ada', all, { fetch: f, onProgress: (g) => seen.push(g.map((x) => x.white.name)) });
    await expect(search).rejects.toMatchObject({ kind: 'network' });
    expect(seen.at(-1)).toEqual(['di']);
  });

  it('stops at once, even while it waits', async () => {
    const control = new AbortController();
    const f = (async () => json({}, 429)) as unknown as typeof fetch;
    const search = importGames('chesscom', 'ada', all, { fetch: f, signal: control.signal });
    control.abort();
    await expect(search).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops in the middle of a busy month', async () => {
    const control = new AbortController();
    const read = new Set<number>();
    const games = Array.from({ length: 6 }, (_, i) => ({
      url: `${GAME}m${i}`, rules: 'chess',
      get pgn() {
        read.add(i);
        if (i === 3) control.abort();
        return pgn('Ada', 'bob', '1-0', '2024.02.02', '180');
      },
    }));
    const f = (async (u: string) => (u.endsWith('archives') ? json({ archives: ['https://api.chess.com/pub/player/ada/games/2024/02'] }) : { ok: true, status: 200, json: async () => ({ games }) })) as unknown as typeof fetch;
    await expect(importGames('chesscom', 'ada', all, { fetch: f, signal: control.signal })).rejects.toMatchObject({ name: 'AbortError' });
    // Newest first, and nothing after the reader pressed Stop.
    expect([...read]).toEqual([5, 4, 3]);
  });

  it('stops at the maximum', async () => {
    const f = chesscom();
    expect(await importGames('chesscom', 'ada', { ...all, max: 1 }, { fetch: f })).toHaveLength(1);
    expect(f.mock.calls).toHaveLength(2);
  });

  it('explains failures', async () => {
    await expect(importGames('chesscom', 'nobody', all, { fetch: chesscom() })).rejects.toThrow('no player called "nobody"');
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(importGames('chesscom', 'ada', all, { fetch: offline })).rejects.toMatchObject({ kind: 'network' });
    await expect(importGames('chesscom', 'a/b', all, { fetch: offline })).rejects.toBeInstanceOf(ImportError);
  });

  it('retries when rate limited', async () => {
    const inner = chesscom();
    let first = true;
    const f = (async (u: string) => {
      if (first) { first = false; return json({}, 429); }
      return inner(u);
    }) as unknown as typeof fetch;
    expect(await importGames('chesscom', 'ada', all, { fetch: f })).toHaveLength(4);
  });
});

describe('Lichess import', () => {
  const lines = [
    { id: 'aaa', variant: 'standard', pgn: pgn('eve', 'ada', '0-1', '2024.03.01', '180+0') },
    { id: 'bbb', variant: 'atomic', pgn: pgn('eve', 'ada', '0-1', '2024.03.01', '180+0') },
    { id: 'ccc', variant: 'standard', pgn: pgn('eve', 'ada', '1-0', '2024.02.27', '180+0') },
  ].map((g) => JSON.stringify(g)).join('\n');

  it('streams ndjson split at arbitrary points', async () => {
    const bytes = new TextEncoder().encode(lines);
    const stream = new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 37) c.enqueue(bytes.slice(i, i + 37));
        c.close();
      },
    });
    const f = vi.fn(async () => new Response(stream)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    const games = await importGames('lichess', 'ada', { ...all, speeds: ['blitz'], result: 'win', color: 'b', from: '2024-02-01' }, { fetch: f });
    expect(games.map((g) => g.url)).toEqual(['https://lichess.org/aaa']);
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.pathname).toBe('/api/games/user/ada');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ color: 'black', perfType: 'blitz', clocks: 'true', pgnInJson: 'true' });
    // Only wins were wanted, which Lichess can't tell apart, so it must not stop early.
    expect(url.searchParams.has('max')).toBe(false);
  });

  it('takes the exact clocks, and goes by the start and the end of a game where each belongs', async () => {
    const [start, end] = [Date.parse('2024-03-01T12:00:00Z'), Date.parse('2024-03-09T12:00:00Z')];
    const long = { ...JSON.parse(lines.split('\n')[0]), clocks: [18003, 17939, 17755], createdAt: start, lastMoveAt: end };
    const f = (async () => new Response(JSON.stringify(long))) as unknown as typeof fetch;
    const [g] = await importGames('lichess', 'ada', { ...all, to: '2024-03-03' }, { fetch: f });
    expect(g.moves.map((m) => m.clock)).toEqual([180, 179.4]);
    expect(g.moves.map((m) => m.spent)).toEqual([0, 0.6]);
    expect(g.playedAt).toBe(end);
    expect(await importGames('lichess', 'ada', { ...all, from: '2024-03-05' }, { fetch: f })).toEqual([]);
  });

  it('asks for standard chess only, and for no more than needed', async () => {
    const f = vi.fn(async () => new Response(lines)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    const notes: string[] = [];
    expect(await importGames('lichess', 'ada', { ...all, max: 2 }, { fetch: f, onProgress: (_, note) => notes.push(note) })).toHaveLength(2);
    const { searchParams } = new URL(String(f.mock.calls[0][0]));
    expect(searchParams.get('max')).toBe('2');
    expect(searchParams.get('perfType')).toBe('ultraBullet,bullet,blitz,rapid,classical,correspondence');
    expect(notes).toContain('Read 2 games, 1 of them fit');
  });

  it('asks for a minute of patience when it is rate limited, and does not try again by itself', async () => {
    const f = vi.fn(async () => json({}, 429)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    await expect(importGames('lichess', 'ada', all, { fetch: f })).rejects.toMatchObject({ kind: 'rate-limit' });
    expect(f.mock.calls).toHaveLength(1);
  });
});

describe('days', () => {
  it('start and end at local midnight, however long they are', () => {
    expect(midnight('2024-03-31')).toBe(new Date(2024, 2, 31).getTime());
    expect(midnight('2024-03-31', 1)).toBe(new Date(2024, 3, 1).getTime());
    expect(midnight('2024-12-31', 1)).toBe(new Date(2025, 0, 1).getTime());
  });
});
