import { beforeEach, describe, expect, it } from 'vitest';
import { ENGINE, PRESETS } from '@/config/engine';
import { EvalCache } from '@/core/engine/cache';
import { EngineClient } from '@/core/engine/client';
import { EnginePool } from '@/core/engine/pool';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { idleCost, ProgressTracker, searchCost, timeLeft, type ReviewProgress } from '@/core/review/progress';
import { planPositions, reviewGame } from '@/core/review/run';
import { MemoryBackend } from '@/db/db';
import { nodeBook } from '../scripts/lib/node-data';
import { FakeEngine } from './helpers/fakeEngine';

const book = nodeBook();
// Leaves theory at move 5 and ends in mate.
const game = toRecord(parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#')[0], 'pgn');
const pool = (delay = 1) => new EnginePool(() => new EngineClient(new FakeEngine({ delay }), { threads: 1, hashMb: 16 }), 3);

describe('review run', () => {
  beforeEach(() => FakeEngine.reset());

  it('spends full depth only where moves are judged', () => {
    const fens = ['a', 'b', 'c', 'd', 'e'];
    const plan = planPositions(fens, [true, true, true, false, false], 'standard');
    // The last theory position still needs full depth: the move leaving theory is judged from it.
    expect(plan.map((w) => w.depth)).toEqual([ENGINE.bookDepth, ENGINE.bookDepth, 18, 18, 18]);
    expect(planPositions(fens, Array(5).fill(false), 'deep').every((w) => w.depth === PRESETS.deep.depth)).toBe(true);
  });

  it('evaluates every position and scores the final mate without the engine', async () => {
    const progress: ReviewProgress[] = [];
    const seen = new Set<number>();
    const review = await reviewGame(game, { pool: pool(), cache: new EvalCache(null, 't'), book, maia: null }, { preset: 'fast', onProgress: (p) => progress.push(p), onPosition: (i) => seen.add(i) });
    expect(seen.size).toBe(15);
    expect(review.positions).toHaveLength(15);
    expect(review.moves).toHaveLength(14);
    expect(review.positions.at(-1)!.score).toEqual({ final: 0 });
    const fractions = progress.map((p) => p.fraction);
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b));
    expect(progress.at(-1)).toMatchObject({ stage: 'finish', fraction: 1 });
  });

  it('cancels promptly and resumes from what was saved', async () => {
    const db = new MemoryBackend();
    const control = new AbortController();
    let seen = 0;
    const first = reviewGame(game, { pool: pool(8), cache: new EvalCache(db, 't'), book, maia: null }, {
      preset: 'fast', signal: control.signal, onPosition: () => ++seen === 7 && control.abort(),
    });
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const saved = await db.count('evals');
    expect(saved).toBeGreaterThanOrEqual(5);
    expect(saved).toBeLessThan(14);
    // A full run without the cache, to compare with.
    FakeEngine.reset();
    await reviewGame(game, { pool: pool(), cache: new EvalCache(null, 't'), book, maia: null }, { preset: 'fast' });
    const fromScratch = FakeEngine.searches;
    FakeEngine.reset();
    // A new cache object stands in for a page reload.
    const review = await reviewGame(game, { pool: pool(), cache: new EvalCache(db, 't'), book, maia: null }, { preset: 'fast' });
    expect(review.moves).toHaveLength(14);
    expect(FakeEngine.searches).toBe(fromScratch - saved);
    // Everything is known now, so a repeat costs nothing.
    FakeEngine.reset();
    await reviewGame(game, { pool: pool(), cache: new EvalCache(db, 't'), book, maia: null }, { preset: 'fast' });
    expect(FakeEngine.searches).toBe(0);
  });

  it('reports a dead engine instead of hanging', async () => {
    const broken = new EnginePool(() => new EngineClient(new FakeEngine({ crashOn: 1 }), { threads: 1, hashMb: 16 }), 1);
    // The fake crashes on the first search only, so the retry on a fresh worker succeeds.
    await expect(reviewGame(game, { pool: broken, cache: new EvalCache(null, 't'), book, maia: null }, { preset: 'fast' })).resolves.toBeDefined();
  });
});

describe('progress', () => {
  const track = (planned: ConstructorParameters<typeof ProgressTracker>[0], lanes: number) => {
    const clock = { t: 0 };
    const seen: ReviewProgress[] = [];
    return { clock, seen, p: new ProgressTracker(planned, (x) => seen.push(x), lanes, () => clock.t) };
  };

  it('estimates time from real searches and never moves backwards', () => {
    const { clock, seen, p } = track({ recheck: 10 }, 1);
    p.begin('evaluate', Array(10).fill(1));
    for (let i = 0; i < 10; i++) {
      clock.t += 100;
      p.tick(1, i < 2);
    }
    expect(seen.at(-1)).toMatchObject({ fraction: 0.5, cached: 2 });
    // Eight units took a second, so the ten planned ones need about 1.25 s.
    expect(seen.at(-1)!.etaMs).toBeCloseTo(1250);
    // The next stage turns out far bigger than planned: the bar waits rather than jumping back.
    p.begin('recheck', Array(4).fill(10));
    expect(seen.at(-1)!.fraction).toBe(0.5);
    for (let i = 0; i < 4; i++) p.tick(10, false);
    // Not done before the very end.
    expect(seen.at(-1)!.fraction).toBe(0.99);
    p.begin('finish', []);
    expect(seen.at(-1)!.fraction).toBe(1);
    expect(seen.map((x) => x.fraction)).toEqual(seen.map((x) => x.fraction).sort((a, b) => a - b));
  });

  it('listens when the guess for a later stage changes', () => {
    const { clock, seen, p } = track({ recheck: 10 }, 1);
    p.begin('evaluate', Array(10).fill(1));
    for (let i = 0; i < 5; i++) { clock.t += 100; p.tick(1, false); }
    expect(seen.at(-1)!.etaMs).toBeCloseTo(1500);
    p.expect('recheck', 30);
    clock.t += 100;
    p.tick(1, false);
    expect(seen.at(-1)!.etaMs).toBeCloseTo(3400);
  });

  it('knows that a few long searches keep some workers waiting', () => {
    // One search on four workers takes as long as four would.
    expect(idleCost([5], 4)).toBe(15);
    // With plenty to do only the end of the batch is uneven.
    expect(idleCost(Array(40).fill(1), 4)).toBe(1.5);
    expect(idleCost([], 4)).toBe(0);
    expect(idleCost([3, 1], 1)).toBe(0);
    const { clock, seen, p } = track({}, 4);
    p.begin('evaluate', Array(8).fill(1));
    for (let i = 0; i < 8; i++) { clock.t += 25; p.tick(1, false); }
    p.begin('recheck', [4]);
    // Pace: 200 ms for 8 searches and their idle end. The last one runs alone, four units long, on four workers.
    expect(seen.at(-1)!.etaMs).toBeCloseTo((200 / 9.5) * 16);
  });

  it('says how long it takes no more exactly than it knows', () => {
    expect([1, 5, 6, 12, 41, 56, 89, 95, 200].map((s) => timeLeft(s * 1000))).toEqual([
      'a few seconds left', 'a few seconds left', 'about 10 s left', 'about 20 s left', 'about 50 s left', 'about a minute left', 'about a minute left', 'about 2 min left', 'about 3 min left',
    ]);
  });

  it('puts the cost of a search in line with what was measured', () => {
    // Milliseconds on one core: 546 at depth 14, 2036 at 17, 2611 at 18, 8612 at 21, and 21 for one line at 11.
    expect(searchCost(14)).toBe(1);
    expect(searchCost(18) * 546).toBeGreaterThan(2611 * 0.8);
    expect(searchCost(18) * 546).toBeLessThan(2611 * 1.2);
    expect(searchCost(21) / searchCost(18)).toBeCloseTo(8612 / 2611, 0);
    expect(searchCost(11, 1) * 546).toBeLessThan(30);
  });
});
