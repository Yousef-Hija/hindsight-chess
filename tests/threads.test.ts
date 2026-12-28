import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/core/chess/position';

/** What the scripts do in this browser: answer, break, or say nothing at all. */
type Habit = 'works' | 'breaks' | 'silent';
let habits: Record<string, Habit>;
let started: string[];

/** Just enough of a worker: the test for threads, and an engine that finds one move. */
class FakeWorker {
  onmessage: (e: { data: unknown }) => void = () => {};
  onerror: (e: { message: string; preventDefault: () => void }) => void = () => {};
  private readonly habit: Habit;
  private readonly name: string;
  private gone = false;
  constructor(url: URL | string) {
    this.name = String(url).split('/').pop()!;
    started.push(this.name);
    this.habit = habits[this.name] ?? 'works';
    if (this.habit === 'breaks') this.later(() => this.onerror({ message: 'broken', preventDefault: () => {} }));
    else if (this.name === 'threads.js') this.answer(this.habit === 'works');
  }
  private later(f: () => void): void {
    if (this.habit !== 'silent') setTimeout(() => !this.gone && f(), 1);
  }
  private answer(data: unknown): void {
    this.later(() => this.onmessage({ data }));
  }
  postMessage(line: string): void {
    if (line === 'uci') this.answer('uciok');
    if (line === 'isready') this.answer('readyok');
    if (line.startsWith('go')) this.answer('info depth 1 multipv 1 score cp 20 nodes 1 nps 1 pv e2e4\nbestmove e2e4');
  }
  terminate(): void {
    this.gone = true;
  }
}

const THREADED = 'stockfish-19-lite.js';
const SINGLE = 'stockfish-19-lite-single.js';
const load = async () => ({ ...(await import('@/workers/threads')), ...(await import('@/workers/engine')) });
const question = { fen: START_FEN, depth: 1, multipv: 1 };

describe('threads', () => {
  beforeEach(() => {
    habits = {};
    started = [];
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('crossOriginIsolated', true);
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('are tried out once', async () => {
    const { tryThreads, canThread } = await load();
    const both = Promise.all([tryThreads(), tryThreads()]);
    await vi.advanceTimersByTimeAsync(5);
    expect(await both).toEqual([true, true]);
    expect(canThread()).toBe(true);
    expect(started).toEqual(['threads.js']);
  });

  it('are not tried where the page has no shared memory', async () => {
    vi.stubGlobal('crossOriginIsolated', false);
    const { tryThreads, liveEngine } = await load();
    expect(await tryThreads()).toBe(false);
    const answer = liveEngine.analyse(question);
    await vi.advanceTimersByTimeAsync(20);
    expect((await answer)?.lines[0].pv).toEqual(['e2e4']);
    expect(started).toEqual([SINGLE]);
  });

  it('are left alone when the browser refuses them, or never answers', async () => {
    for (const [habit, ms] of [['breaks', 5], ['silent', 6000]] as const) {
      vi.resetModules();
      started = [];
      habits = { 'threads.js': habit };
      const { liveEngine, canThread } = await load();
      const answer = liveEngine.analyse(question);
      await vi.advanceTimersByTimeAsync(ms + 20);
      expect((await answer)?.lines[0].pv, habit).toEqual(['e2e4']);
      expect(canThread()).toBe(false);
      expect(started).toEqual(['threads.js', SINGLE]);
    }
  });

  it('are given up when an engine breaks or hangs with them, and the question is answered all the same', async () => {
    for (const [habit, ms] of [['breaks', 5], ['silent', 20_000]] as const) {
      vi.resetModules();
      started = [];
      habits = { [THREADED]: habit };
      const { liveEngine, canThread, createEngine } = await load();
      const answer = liveEngine.analyse(question);
      await vi.advanceTimersByTimeAsync(ms + 20);
      expect((await answer)?.lines[0].pv, habit).toEqual(['e2e4']);
      expect(started).toEqual(['threads.js', THREADED, SINGLE]);
      expect(canThread()).toBe(false);
      createEngine(4, 16);
      expect(started.at(-1)).toBe(SINGLE);
    }
  });

  it('are not to blame when an engine is put away while it starts', async () => {
    const { tryThreads, canThread, createEngine } = await load();
    void tryThreads();
    await vi.advanceTimersByTimeAsync(5);
    const engine = createEngine(4, 16);
    engine.dispose();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(started.at(-1)).toBe(THREADED);
    expect(canThread()).toBe(true);
  });

  it('do not hide an engine that breaks for other reasons', async () => {
    habits = { [THREADED]: 'breaks', [SINGLE]: 'breaks' };
    const { liveEngine } = await load();
    const answer = expect(liveEngine.analyse(question)).rejects.toThrow('broken');
    await vi.advanceTimersByTimeAsync(50);
    await answer;
    expect(started).toEqual(['threads.js', THREADED, SINGLE]);
  });
});
