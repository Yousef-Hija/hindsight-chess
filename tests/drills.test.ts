import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOTS, climb, DRILL, longestRow, readChallenge, simulate, tally, writeChallenge, type Beat } from '@/core/puzzles/drill';
import { dailyId, dailyResults, dailyStreak, dateOf, dayNumber } from '@/core/puzzles/daily';
import { latest, median, missed, perDay, puzzleOf, solveOf, themeResults, type Solve } from '@/core/puzzles/log';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { slugOf } from '@/core/puzzles/slug';
import { MemoryBackend, setDb } from '@/db/db';

const puzzle = (i: number, rating = 1200, themes = ['fork']): RatedPuzzle => ({ id: `p${String(i).padStart(4, '0')}`, fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', moves: ['h7h6', 'd1d8'], rating, spread: 75, themes, opening: null });
/** Sorted by rating, like a pack. */
const pack = Array.from({ length: 1500 }, (_, i) => puzzle(i, 400 + Math.floor(i * 1.7)));

describe('ladders', () => {
  it('climb from easy to hard without repeating a puzzle', () => {
    const l = climb(pack, 42);
    expect(l).toHaveLength(150);
    expect(new Set(l.map((p) => p.id)).size).toBe(150);
    l.slice(0, 55).forEach((p, i) => expect(Math.abs(p.rating - Math.min(DRILL.top, DRILL.start + DRILL.step * i))).toBeLessThanOrEqual(75));
  });
  it('are the same for the same seed and differ for another', () => {
    const ids = (seed: number) => climb(pack, seed).map((p) => p.id).join();
    expect(ids(7)).toBe(ids(7));
    expect(ids(7)).not.toBe(ids(8));
  });
  it('end when the pack is used up', () => expect(climb(pack.slice(0, 20), 1)).toHaveLength(20));
});

describe('tally', () => {
  const beats: Beat[] = [{ at: 1000, ok: true }, { at: 2000, ok: true }, { at: 3000, ok: false }, { at: 4000, ok: true }, { at: 5000, ok: false }, { at: 6000, ok: false }];
  it('counts up to a moment', () => {
    expect(tally(beats, 2500)).toEqual({ score: 2, misses: 0, over: false });
    expect(tally(beats, 99_999)).toEqual({ score: 3, misses: 3, over: true });
  });
  it('stops at the third mistake', () => expect(tally([...beats, { at: 7000, ok: true }], 99_999).score).toBe(3));
  it('finds the longest row', () => expect(longestRow(beats)).toBe(2));
});

describe('bots', () => {
  it('stay within the clock and the lives, and stronger ones solve more', () => {
    const scores = BOTS.map((b) => {
      const runs = Array.from({ length: 40 }, (_, i) => simulate(b.rating, climb(pack, i), 180, i));
      for (const r of runs) {
        expect(r.every((x, i) => x.at <= 180_000 && (i === 0 || x.at > r[i - 1].at))).toBe(true);
        expect(r.filter((x) => !x.ok).length).toBeLessThanOrEqual(DRILL.lives);
      }
      return runs.reduce((s, r) => s + tally(r, Infinity).score, 0) / runs.length;
    });
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThan(scores[i - 1]);
  });
  it('play the same run for the same seed', () => expect(simulate(1500, climb(pack, 3), 180, 3)).toEqual(simulate(1500, climb(pack, 3), 180, 3)));
});

describe('challenges', () => {
  const beats: Beat[] = Array.from({ length: 40 }, (_, i) => ({ at: 1300 + i * 4100, ok: i % 9 !== 8 }));
  it('come back from their link as they were', () => {
    for (const c of [{ seed: 4_000_000_123, seconds: 300, name: 'Zoë ♞', beats }, { seed: 0, seconds: 0, name: 'Sam', beats: [] }]) expect(readChallenge(writeChallenge(c))).toEqual(c);
  });
  it('fit into a link', () => {
    const code = writeChallenge({ seed: 1, seconds: 180, name: 'Sam', beats });
    expect(code.length).toBeLessThan(130);
    expect(code).toMatch(/^[\w-]+$/);
  });
  it('shorten long names and give a name to those without', () => {
    expect(readChallenge(writeChallenge({ seed: 1, seconds: 180, name: 'x'.repeat(80), beats }))?.name).toBe('x'.repeat(24));
    expect(readChallenge(writeChallenge({ seed: 1, seconds: 180, name: '  ', beats }))?.name).toBe('A friend');
  });
  it('are refused when damaged', () => {
    const code = writeChallenge({ seed: 1, seconds: 180, name: 'Sam', beats });
    expect(readChallenge('')).toBeNull();
    expect(readChallenge('%%%')).toBeNull();
    expect(readChallenge(`Z${code.slice(1)}`)).toBeNull();
    expect(readChallenge('A'.repeat(5000))).toBeNull();
  });
});

describe('puzzle of the day', () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  const solve = (day: number, when: number, result: Solve['result'] = 'good'): Solve => solveOf(puzzle(day), 'daily', result, 5000, when, { day });
  it('changes at midnight and starts its week on Monday', () => {
    expect(dayNumber(at(2026, 11, 30, 0))).toBe(0);
    expect(dayNumber(at(2026, 11, 30, 23))).toBe(0);
    expect(dayNumber(at(2026, 12, 1, 0))).toBe(1);
    expect(dateOf(0).getDay()).toBe(1);
    expect(dayNumber(at(2027, 7, 1))).toBe(213);
  });
  it('goes round when all are used, also before the first day', () => {
    const days = ['a', 'b', 'c'];
    expect([-1, 0, 1, 2, 3, 4].map((d) => dailyId(days, d))).toEqual(['c', 'a', 'b', 'c', 'a', 'b']);
  });
  it('counts days in a row that were solved on their day', () => {
    const today = dayNumber(at(2026, 12, 27));
    const log = [solve(today - 3, at(2026, 12, 24), 'bad'), solve(today - 2, at(2026, 12, 25)), solve(today - 1, at(2026, 12, 26), 'help')];
    expect(dailyStreak(dailyResults(log), today)).toBe(2);
    expect(dailyStreak(dailyResults([...log, solve(today, at(2026, 12, 27))]), today)).toBe(3);
    // Solved afterwards, and the first answer stays.
    expect(dailyStreak(dailyResults([...log, solve(today - 3, at(2026, 12, 27)), solve(today - 4, at(2026, 12, 27))]), today)).toBe(2);
    expect(dailyStreak(new Map(), today)).toBe(0);
  });
});

describe('the log', () => {
  const day = 86_400_000;
  const now = new Date(2026, 11, 27, 12).getTime();
  const log = [
    solveOf(puzzle(1, 1000, ['fork', 'mateIn2']), 'rated', 'bad', 9000, now - 3 * day), solveOf(puzzle(2, 1100, ['fork']), 'rated', 'good', 5000, now - 2 * day),
    solveOf(puzzle(3, 1500, ['pin']), 'set', 'bad', 7000, now - day), solveOf(puzzle(1, 1000, ['fork', 'mateIn2']), 'again', 'good', 4000, now - day), solveOf(puzzle(4, 1300, ['pin']), 'set', 'help', 1000, now),
  ];
  it('gives puzzles back as they were', () => expect(puzzleOf(log[0])).toEqual(puzzle(1, 1000, ['fork', 'mateIn2'])));
  it('knows the last result and what is still open', () => {
    expect(latest(log).get('p0001')?.result).toBe('good');
    expect(missed(log).map((s) => s.id)).toEqual(['p0003']);
  });
  it('counts per theme and per day', () => {
    const r = themeResults(log, 1200);
    expect(r.get('fork')).toMatchObject({ n: 3, solved: 2, ms: 5000 });
    expect(r.get('pin')).toMatchObject({ n: 2, solved: 0 });
    expect(r.get('fork')!.level).toBeGreaterThan(r.get('pin')!.level);
    expect(perDay(log, now, 4).map((d) => [d.n, d.solved])).toEqual([[1, 0], [1, 1], [2, 1], [1, 0]]);
  });
  it('finds the middle of a list', () => expect([median([]), median([3]), median([5, 1, 3]), median([4, 1, 3, 2])]).toEqual([0, 3, 3, 2.5]));
});

describe('addresses', () => {
  it('are plain letters', () => expect(['Queen\'s Gambit Declined', 'Grünfeld Defense', 'Réti Opening'].map(slugOf)).toEqual(['queens-gambit-declined', 'grunfeld-defense', 'reti-opening']));
});

describe('what is kept', () => {
  beforeEach(() => {
    setDb(new MemoryBackend());
    vi.resetModules();
  });
  it('moves the rating for rated puzzles only, and finds everything again', async () => {
    const db = new MemoryBackend();
    const load = async () => {
      vi.resetModules();
      (await import('@/db/db')).setDb(db);
      const { usePractice } = await import('@/store/practice');
      await usePractice.getState().load();
      return usePractice;
    };
    const first = await load();
    first.getState().place(1400, 200);
    expect(first.getState().record(puzzle(1, 1400), 'rated', 'good', 3000)).toBeGreaterThan(20);
    expect(first.getState().record(puzzle(2, 1400), 'set', 'bad', 3000)).toBeNull();
    first.getState().addRun({ id: 'r', at: 5, mode: 'sprint', seconds: 180, score: 12, misses: 1, best: 900, row: 8, ms: 180_000 });
    first.getState().saveMix({ id: 'm', name: 'Forks', themes: ['fork'], opening: null, from: 1000, to: 1400, count: 10, seconds: 0, at: 1 });
    const { value } = first.getState().rating;
    await new Promise((r) => setTimeout(r, 20));
    const again = await load();
    expect(again).not.toBe(first);
    expect(again.getState()).toMatchObject({ placed: true, rating: { value, n: 1 }, runs: [{ id: 'r' }], mixes: [{ id: 'm' }] });
    expect(again.getState().log.map((s) => [s.id, s.after !== undefined])).toEqual([['p0001', true], ['p0002', false]]);
    again.getState().dropMix('m');
    await new Promise((r) => setTimeout(r, 20));
    expect((await load()).getState().mixes).toEqual([]);
  });
});
