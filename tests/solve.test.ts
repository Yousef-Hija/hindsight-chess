import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { MemoryBackend, setDb } from '@/db/db';

const analyse = vi.hoisted(() => vi.fn());
const shelf = vi.hoisted(() => ({ index: vi.fn(), read: vi.fn(), draw: vi.fn() }));
vi.mock('@/workers/engine', () => ({ liveEngine: { analyse, stop: vi.fn(), warm: vi.fn() } }));
vi.mock('@/audio/sound', () => ({ playMove: vi.fn(), soundForSan: () => 'move' }));
vi.mock('@/workers/puzzles', () => ({ shelf }));
vi.stubGlobal('location', { hash: '' });
vi.stubGlobal('history', { replaceState: () => {} });

/** Smothered mate: 1.Qg8+ Rxg8 2.Nf7#. */
const smothered: RatedPuzzle = { id: 'smoth', fen: '3r3k/6pp/7N/8/2Q5/8/p7/6K1 b - - 0 1', moves: ['d8f8', 'c4g8', 'f8g8', 'h6f7'], rating: 1500, spread: 80, themes: ['smotheredMate', 'mateIn2'], opening: null };
/** Two mates in one: Rb8 does as well as the one in the file. */
const twoMates: RatedPuzzle = { id: 'two', fen: '6k1/3p1ppp/8/8/8/8/1R3PPP/R5K1 b - - 0 1', moves: ['d7d6', 'a1a8'], rating: 600, spread: 80, themes: ['mateIn1'], opening: null };

const { solveBoard, useSolve } = await import('@/store/solve');
const { useRun, startMissed } = await import('@/store/run');
const { usePractice } = await import('@/store/practice');
const s = () => useSolve.getState();

beforeEach(() => {
  vi.useFakeTimers();
  setDb(new MemoryBackend());
  analyse.mockResolvedValue({ lines: [{ pv: ['g7h6'] }] });
});
afterEach(() => {
  s().load(null);
  vi.useRealTimers();
});

describe('solving a puzzle', () => {
  it('shows the opponent\'s move first, answers right moves and ends well', () => {
    s().load(smothered);
    expect(s().phase).toBe('set');
    expect(solveBoard(s())).toEqual({ fen: smothered.fen, lastMove: null });
    vi.advanceTimersByTime(600);
    expect(s()).toMatchObject({ phase: 'think', side: 'w', at: 1 });
    vi.advanceTimersByTime(4000);
    s().play('c4g8');
    expect(s().phase).toBe('wait');
    // Too early: the opponent is still answering.
    s().play('h6f7');
    expect(s().at).toBe(2);
    vi.advanceTimersByTime(500);
    expect(s()).toMatchObject({ phase: 'think', at: 3 });
    vi.advanceTimersByTime(1000);
    s().play('h6f7');
    expect(s()).toMatchObject({ phase: 'done', outcome: 'good' });
    // Only the reader's own time counts.
    expect(s().ms).toBeCloseTo(50 + 4000 + 120 + 1000, 0);
  });
  it('keeps the first mistake, shows the answer to it and allows another try', async () => {
    s().load(smothered);
    vi.advanceTimersByTime(600);
    s().play('h6f7');
    expect(s()).toMatchObject({ phase: 'wrong', outcome: 'bad' });
    expect(solveBoard(s())?.lastMove).toEqual({ from: 'h6', to: 'f7' });
    await vi.waitFor(() => expect(s().wrong?.reply).toBe('g7h6'));
    s().retry();
    expect(s()).toMatchObject({ phase: 'think', wrong: null, at: 1 });
    s().play('c4g8');
    vi.advanceTimersByTime(500);
    s().play('h6f7');
    expect(s()).toMatchObject({ phase: 'done', outcome: 'bad' });
  });
  it('knows a solution with hints from one without', () => {
    s().load(twoMates);
    vi.advanceTimersByTime(600);
    s().hint(); s().hint(); s().hint();
    expect(s().hints).toBe(2);
    s().play('a1a8');
    expect(s().outcome).toBe('help');
    // Hints are for one move, but they are not forgotten.
    s().load(smothered);
    vi.advanceTimersByTime(600);
    s().hint();
    s().play('c4g8');
    vi.advanceTimersByTime(500);
    expect(s()).toMatchObject({ phase: 'think', hints: 0 });
    s().play('h6f7');
    expect(s().outcome).toBe('help');
  });
  it('accepts any mate', () => {
    s().load(twoMates);
    vi.advanceTimersByTime(600);
    s().play('b2b8');
    expect(s()).toMatchObject({ phase: 'done', outcome: 'good', mate: { uci: 'b2b8' } });
    expect(solveBoard(s())?.lastMove).toEqual({ from: 'b2', to: 'b8' });
  });
  it('plays the answer by itself, and then lets the reader step through it', () => {
    s().load(smothered);
    vi.advanceTimersByTime(600);
    s().show();
    expect(s()).toMatchObject({ phase: 'show', outcome: 'bad' });
    vi.advanceTimersByTime(5000);
    expect(s()).toMatchObject({ phase: 'done', at: 4 });
    s().go(2);
    expect(solveBoard(s())?.lastMove).toEqual({ from: 'c4', to: 'g8' });
    s().go(9);
    expect(s().at).toBe(2);
  });
  it('gives one try and asks no engine in a drill', () => {
    analyse.mockClear();
    s().load(smothered, true);
    vi.advanceTimersByTime(300);
    s().play('c4c8');
    expect(s()).toMatchObject({ phase: 'wrong', outcome: 'bad' });
    expect(analyse).not.toHaveBeenCalled();
  });
});

describe('a row of puzzles', () => {
  const some = (n: number, from = 0): RatedPuzzle[] => Array.from({ length: n }, (_, i) => ({ ...twoMates, id: `x${from + i}`, rating: 1000 + i }));
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); await vi.advanceTimersByTimeAsync(1); };
  const run = () => useRun.getState();
  it('keeps coming, and never the same one twice', async () => {
    let from = 0;
    shelf.draw.mockImplementation(async (_q: unknown, n: number) => { from += n; return some(n, from - n); });
    run().start({ mode: 'set', title: 'Forks', back: { screen: 'puzzles' }, query: { themes: ['fork'], from: 900, to: 1300 } });
    await flush();
    expect(run().items).toHaveLength(6);
    for (let i = 0; i < 9; i++) { run().finish('good', 1000); run().next(); await flush(); }
    expect(new Set(run().items.map((x) => x.puzzle.id)).size).toBe(run().items.length);
    expect(run().items.length - run().at).toBeGreaterThan(1);
    expect(usePractice.getState().log.filter((x) => x.mode === 'set').length).toBeGreaterThanOrEqual(9);
  });
  it('ends after the wanted number', async () => {
    shelf.draw.mockImplementation(async (_q: unknown, n: number) => some(n, 100));
    run().start({ mode: 'mix', title: 'Mine', back: { screen: 'puzzles' }, query: { from: 900, to: 1300 }, count: 4 });
    await flush();
    expect(run().items).toHaveLength(4);
    for (let i = 0; i < 4; i++) { run().finish('good', 1000); run().next(); }
    expect(run().items[run().at]).toBeUndefined();
  });
  it('counts a puzzle once, whatever happens afterwards', async () => {
    run().start({ mode: 'set', title: 'One', back: { screen: 'puzzles' }, puzzles: some(1, 500) });
    const before = usePractice.getState().log.length;
    run().finish('bad', 1000);
    run().finish('good', 1000);
    expect(run().items[0].result).toBe('bad');
    expect(usePractice.getState().log.length).toBe(before + 1);
  });
  it('says so when the puzzles can\'t be loaded, and goes on at the next try', async () => {
    shelf.draw.mockRejectedValueOnce(new Error('The puzzles could not be loaded. Check your connection'));
    run().start({ mode: 'set', title: 'Forks', back: { screen: 'puzzles' }, query: { themes: ['fork'], from: 900, to: 1300 } });
    await flush();
    expect(run()).toMatchObject({ error: 'The puzzles could not be loaded. Check your connection', loading: false });
    shelf.draw.mockImplementation(async (_q: unknown, n: number) => some(n, 700));
    await run().refill();
    expect(run()).toMatchObject({ error: null, items: { length: 6 } });
  });
  it('brings back what went wrong', () => {
    startMissed();
    expect(run().plan).toMatchObject({ mode: 'again' });
    expect(run().items.map((x) => x.puzzle.id)).toEqual(['x500']);
    run().finish('good', 1000);
    run().close();
    const { plan } = run();
    startMissed();
    expect(run().plan).toBe(plan);
  });
});
