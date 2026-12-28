import { beforeEach, describe, expect, it } from 'vitest';
import { START_FEN } from '@/core/chess/position';
import { EvalCache } from '@/core/engine/cache';
import { EngineClient, isAbort } from '@/core/engine/client';
import { EnginePool } from '@/core/engine/pool';
import { terminalScore } from '@/core/engine/terminal';
import { formatScore, mateFor, parseInfo, scoreValue, whiteScore } from '@/core/engine/uci';
import { MemoryBackend } from '@/db/db';
import type { PositionEval } from '@/core/review/types';
import { FakeEngine, type FakeOptions } from './helpers/fakeEngine';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const options = { threads: 1, hashMb: 16 };
const client = (o: FakeOptions = {}) => new EngineClient(new FakeEngine(o), options);

describe('UCI scores', () => {
  it('flips Black-to-move scores to White once', () => {
    expect(parseInfo('info depth 12 seldepth 20 multipv 2 score cp 35 nodes 100 nps 5 pv e7e5 g1f3', 'b')).toMatchObject({ depth: 12, multipv: 2, score: { cp: -35 }, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo('info depth 12 multipv 1 score mate -3 nodes 1 nps 1 pv e7e5', 'b')?.score).toEqual({ mate: 3 });
    expect(parseInfo('info depth 12 multipv 1 score mate 4 nodes 1 nps 1 pv e7e5', 'b')?.score).toEqual({ mate: -4 });
  });
  it('reads mate 0 as a finished game', () => {
    expect(whiteScore('mate', 0, 'w')).toEqual({ final: 0 });
    expect(whiteScore('mate', 0, 'b')).toEqual({ final: 1 });
  });
  it('never produces negative zero', () => {
    expect(Object.is(whiteScore('cp', 0, 'b').cp, 0)).toBe(true);
  });
  it('flags bounds and ignores chatter', () => {
    expect(parseInfo('info depth 9 multipv 1 score cp 35 lowerbound nodes 1 nps 1 pv e2e4', 'w')?.bound).toBe(true);
    expect(parseInfo('info string NNUE evaluation', 'w')).toBeNull();
    expect(parseInfo('info depth 9 currmove e2e4 currmovenumber 1', 'w')).toBeNull();
  });
  it('orders faster mates above slower ones and above any material', () => {
    const v = (s: PositionEval['score']) => scoreValue(s, 'w');
    expect(v({ final: 1 })).toBeGreaterThan(v({ mate: 1 }));
    expect(v({ mate: 1 })).toBeGreaterThan(v({ mate: 5 }));
    expect(v({ mate: 30 })).toBeGreaterThan(v({ cp: 9000 }));
    expect(v({ mate: -5 })).toBeGreaterThan(v({ mate: -1 }));
    expect(v({ cp: -9000 })).toBeGreaterThan(v({ mate: -30 }));
    expect(scoreValue({ mate: 2 }, 'b')).toBeLessThan(scoreValue({ mate: -9 }, 'b'));
    expect(mateFor({ mate: -3 }, 'b')).toBe(3);
  });
  it('formats scores', () => {
    expect([{ cp: 124 }, { cp: -30 }, { cp: 0 }, { mate: 4 }, { mate: -2 }, { final: 0.5 as const }].map(formatScore)).toEqual(['+1.24', '-0.30', '0.00', 'M4', '-M2', '½-½']);
  });
  it('recognises finished positions', () => {
    expect(terminalScore('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toEqual({ final: 0 });
    expect(terminalScore('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual({ final: 0.5 });
    expect(terminalScore(START_FEN)).toBeNull();
  });
});

describe('engine client', () => {
  beforeEach(() => FakeEngine.reset());

  it('returns the last depth where every line arrived', async () => {
    const c = client({
      info: () => [
        'info depth 7 multipv 1 score cp 30 nodes 1 nps 1 pv e2e4',
        'info depth 7 multipv 2 score cp 25 nodes 1 nps 1 pv d2d4',
        'info depth 8 multipv 1 score cp 90 upperbound nodes 1 nps 1 pv c2c4',
        'info depth 8 multipv 1 score cp 10 nodes 1 nps 1 pv c2c4',
      ],
    });
    const e = await c.search({ fen: START_FEN, depth: 8, multipv: 2 });
    expect(e.depth).toBe(7);
    expect(e.lines.map((l) => l.pv[0])).toEqual(['e2e4', 'd2d4']);
    expect(e.asked).toBe(8);
  });

  it('expects fewer lines when there are fewer legal moves', async () => {
    const c = client({ info: () => ['info depth 3 multipv 1 score cp -900 nodes 1 nps 1 pv a1b1'] });
    // White has a single legal move.
    const e = await c.search({ fen: '7k/8/8/8/8/2q5/8/K7 w - - 0 1', depth: 3, multipv: 3 });
    expect(e.lines).toHaveLength(1);
    expect(e.depth).toBe(3);
  });

  it('stops at the time cap and keeps what it has', async () => {
    const t = new FakeEngine({ delay: 10_000 });
    const c = new EngineClient(t, options);
    await expect(c.search({ fen: START_FEN, depth: 30, multipv: 1, capMs: 20 })).rejects.toThrow('no line');
    expect(t.log).toContain('stop');
    expect(c.busy).toBe(false);
  });

  it('can be cancelled and used again', async () => {
    const c = client({ delay: 40 });
    const control = new AbortController();
    const p = c.search({ fen: START_FEN, depth: 9, multipv: 1, signal: control.signal });
    setTimeout(() => control.abort(), 5);
    expect(await p.then(() => null, isAbort)).toBe(true);
    await expect(c.search({ fen: START_FEN, depth: 9, multipv: 1 })).resolves.toBeTruthy();
  });
});

describe('engine pool', () => {
  beforeEach(() => FakeEngine.reset());

  it('runs jobs in parallel up to its size', async () => {
    const pool = new EnginePool(() => client({ delay: 8 }), 3);
    const out = await Promise.all(Array.from({ length: 10 }, () => pool.run({ fen: START_FEN, depth: 5, multipv: 1 })));
    expect(out).toHaveLength(10);
    expect(FakeEngine.peak).toBe(3);
    pool.dispose();
  });

  it('cancels queued and running work, then keeps working', async () => {
    const pool = new EnginePool(() => client({ delay: 30 }), 2);
    const control = new AbortController();
    const jobs = Array.from({ length: 6 }, () => pool.run({ fen: START_FEN, depth: 5, multipv: 1, signal: control.signal }).then(() => 'done', (e) => (isAbort(e) ? 'aborted' : 'failed')));
    setTimeout(() => control.abort(), 10);
    expect(new Set(await Promise.all(jobs))).toEqual(new Set(['aborted']));
    expect(FakeEngine.searches).toBe(2);
    await expect(pool.run({ fen: START_FEN, depth: 5, multipv: 1 })).resolves.toBeTruthy();
    pool.dispose();
  });

  it('steps back while something else needs the cores, and takes them again', async () => {
    const pool = new EnginePool(() => client({ delay: 6 }), 3);
    const search = (n: number) => Promise.all(Array.from({ length: n }, () => pool.run({ fen: START_FEN, depth: 5, multipv: 1 })));
    await search(6);
    expect(pool.working).toBe(0);
    // What has begun goes on. After that, only one engine works.
    const all = search(9);
    pool.limit(0);
    expect(pool.working).toBe(3);
    await new Promise((r) => setTimeout(r, 14));
    expect(pool.working).toBe(1);
    pool.limit(99);
    expect(pool.working).toBe(3);
    await all;
    expect(FakeEngine.peak).toBe(3);
    expect(FakeEngine.searches).toBe(15);
    pool.dispose();
  });

  it('replaces a crashed worker and retries the job once', async () => {
    const pool = new EnginePool(() => client({ crashOn: 2 }), 1);
    const out = await Promise.all(Array.from({ length: 4 }, () => pool.run({ fen: START_FEN, depth: 5, multipv: 1 })));
    expect(out).toHaveLength(4);
    pool.dispose();
  });
});

describe('evaluation cache', () => {
  const evaluation = (fen: string, asked: number, multipv: number): PositionEval => ({
    fen, asked, depth: asked, multipv, lines: [{ depth: asked, pv: ['e7e5'], score: { cp: asked } }], score: { cp: asked },
  });

  it('answers shallower and narrower requests only', async () => {
    const cache = new EvalCache(null, 'sf');
    await cache.put(evaluation(AFTER_E4, 18, 3));
    expect(cache.peek(AFTER_E4, 14, 1)).not.toBeNull();
    expect(cache.peek(AFTER_E4, 22, 3)).toBeNull();
    expect(cache.peek(AFTER_E4, 18, 4)).toBeNull();
    // Same position reached with other move counters.
    expect(cache.peek(AFTER_E4.replace('- 0 1', '- 4 9'), 18, 3)?.score).toEqual({ cp: 18 });
  });

  it('keeps the deeper result and survives a restart', async () => {
    const db = new MemoryBackend();
    const a = new EvalCache(db, 'sf');
    await a.put(evaluation(AFTER_E4, 22, 3));
    await a.put(evaluation(AFTER_E4, 14, 3));
    const b = new EvalCache(db, 'sf');
    expect(b.peek(AFTER_E4, 22, 3)).toBeNull();
    await b.warm([AFTER_E4]);
    expect(b.peek(AFTER_E4, 22, 3)?.depth).toBe(22);
    const otherEngine = new EvalCache(db, 'sf-next');
    await otherEngine.warm([AFTER_E4]);
    expect(otherEngine.peek(AFTER_E4, 1, 1)).toBeNull();
  });
});
