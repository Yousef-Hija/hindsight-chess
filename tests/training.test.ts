import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SRS } from '@/config/training';
import { SERIOUS_ERRORS } from '@/config/labels';
import type { GameReview } from '@/core/review/types';
import { activity, forecast, type Answer } from '@/core/training/activity';
import { buildSession, countPuzzles, matching, mergePuzzles, puzzlesFrom, themesOf, type Puzzle } from '@/core/training/puzzles';
import { gradeFor } from '@/core/training/solver';
import { comesBack, dayAfter, daysBetween, isDue, isLearned, isNew, newSchedule, schedule, type Grade, type Schedule } from '@/core/training/schedule';
import type { GameRecord } from '@/core/types';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const NOW = new Date(2026, 4, 10, 21, 30).getTime();
const DAY = 86_400_000;

/** Answers a puzzle on each day it is due. */
const answer = (grades: Grade[], from = NOW): Schedule[] => {
  const out = [newSchedule(from)];
  let now = from;
  for (const g of grades) {
    const next = schedule(out.at(-1)!, g, now);
    out.push(next);
    now = next.due + 3_600_000;
  }
  return out;
};

describe('spaced repetition', () => {
  it('starts out due and new', () => {
    const s = newSchedule(NOW);
    expect(isNew(s)).toBe(true);
    expect(isDue(s, NOW)).toBe(false);
  });
  it('waits a day, then four, then longer and longer', () => {
    const gaps = answer(['good', 'good', 'good', 'good', 'good']).slice(1).map((s) => s.interval);
    expect(gaps).toEqual([1, 4, 9, 21, 48]);
  });
  it('brings a solved puzzle back when the day starts, not at the same hour', () => {
    const s = schedule(newSchedule(NOW), 'good', NOW);
    expect(new Date(s.due).getHours()).toBe(0);
    expect(daysBetween(NOW, s.due)).toBe(1);
    expect(isDue(s, dayAfter(NOW, 1) + 1000)).toBe(true);
    expect(isDue(s, NOW + 3_600_000)).toBe(false);
  });
  it('starts over after a failure and grows more slowly from then on', () => {
    const s = answer(['good', 'good', 'good', 'again', 'good', 'good', 'good']);
    expect(s[4]).toMatchObject({ interval: 0, streak: 0, lapses: 1 });
    expect(s[4].due - s[4].last!).toBe(SRS.retryMinutes * 60_000);
    expect(s.slice(5).map((x) => x.interval)).toEqual([1, 4, 8]);
    expect(s[7].ease).toBeCloseTo(SRS.ease - SRS.failCost);
  });
  it('grows less when help was needed', () => {
    const [, first, second] = answer(['hard', 'hard']);
    expect([first.interval, second.interval]).toEqual([1, 1]);
    const third = schedule({ ...second, interval: 10, last: NOW, streak: 3 }, 'hard', NOW + 10 * DAY);
    expect(third.interval).toBe(12);
  });
  it('credits half of the time a puzzle was remembered beyond its plan', () => {
    const s: Schedule = { due: 0, interval: 10, ease: 2, streak: 4, seen: 4, lapses: 0, last: NOW };
    expect(schedule(s, 'good', NOW + 10 * DAY).interval).toBe(20);
    expect(schedule(s, 'good', NOW + 30 * DAY).interval).toBe(40);
  });
  it('never drops below the slowest growth or waits more than a year', () => {
    expect(answer(Array(12).fill('again')).at(-1)!.ease).toBe(SRS.easeMin);
    expect(answer(Array(12).fill('good')).at(-1)!.interval).toBe(SRS.maxDays);
    expect(isLearned(answer(['good', 'good', 'good', 'good']).at(-1)!)).toBe(true);
  });
  it('says when a puzzle comes back in words', () => {
    const at = (days: number) => comesBack({ ...newSchedule(NOW), due: dayAfter(NOW, days) }, NOW);
    expect([0, 1, 4, 21, 90, 365].map(at)).toEqual(['later today', 'tomorrow', 'in 4 days', 'in 3 weeks', 'in 3 months', 'in a year']);
  });
});

describe('puzzles from a review', () => {
  const { game, review } = load('trap');
  const puzzles = puzzlesFrom(game, review, NOW);

  it("come from the reader's own serious errors", () => {
    const mine = puzzles.filter((p) => p.kind === 'mistake');
    expect(mine.map((p) => p.index)).toEqual(review.moves.filter((m) => m.color === 'b' && SERIOUS_ERRORS.has(m.label)).map((m) => m.index));
    for (const p of mine) {
      expect(p.exercise.side).toBe('b');
      expect(p.why).toMatch(/\[\[.+\]\]/);
      expect(p.answers).toBeGreaterThan(0);
    }
  });
  it('need to know who the reader is, except for traps', () => {
    expect(puzzlesFrom({ ...game, userColor: null }, review, NOW).map((p) => p.kind)).toEqual(['trap']);
    expect(puzzlesFrom({ ...game, userColor: 'w' }, review, NOW).filter((p) => p.kind === 'mistake').every((p) => p.exercise.side === 'w')).toBe(true);
  });
  it('turn a Tricky move into a trap to spot, seen by the side it was set for', () => {
    const [trap] = puzzles.filter((p) => p.kind === 'trap');
    expect(trap).toMatchObject({ move: '31... Qf8', by: 'b' });
    expect(trap.exercise.side).toBe('w');
    expect(trap.bait.map((b) => b.uci)).toContain(trap.exercise.avoid);
    expect(trap.why).toMatch(/^\[\[Qxe7\+\]\] wins a bishop and looks natural, but \[\[Qxe7\]\]/);
    // Only one or two replies hold, or it would not be a trap.
    expect(trap.answers).toBeGreaterThan(0);
    expect(trap.answers).toBeLessThanOrEqual(2);
  });
  it('keep their schedule when the game is reviewed again', () => {
    const learned = puzzles.map((p) => ({ ...p, schedule: schedule(p.schedule, 'good', NOW) }));
    const stale: Puzzle = { ...learned[0], id: 'gone', index: 3 };
    const { keep, gone } = mergePuzzles([...learned, stale], puzzlesFrom(game, review, NOW + DAY));
    expect(gone).toEqual(['gone']);
    expect(keep.map((p) => p.schedule)).toEqual(learned.map((p) => p.schedule));
  });
});

describe('a training session', () => {
  const { game, review } = load('trap');
  const base = puzzlesFrom(game, review, NOW)[0];
  let n = 0;
  const puzzle = (over: Partial<Puzzle> = {}): Puzzle => ({ ...base, id: `p${n++}`, gameId: `g${n}`, playedAt: NOW - 60 * DAY, answers: 1, ...over });
  const seen = (due: number): Schedule => ({ ...schedule(newSchedule(NOW - 9 * DAY), 'good', NOW - 9 * DAY), due });

  it('starts with what is due, the longest overdue first', () => {
    const late = puzzle({ schedule: seen(NOW - 5 * DAY) });
    const due = puzzle({ schedule: seen(NOW - DAY) });
    const fresh = puzzle();
    const later = puzzle({ schedule: seen(NOW + 3 * DAY) });
    expect(buildSession([later, fresh, due, late], NOW)).toEqual([late, due, fresh]);
    expect(countPuzzles([later, fresh, due, late], NOW)).toEqual({ due: 2, fresh: 1, total: 4 });
  });
  it('prefers costly, recent and sharp errors', () => {
    const small = puzzle({ loss: 0.12 });
    const big = puzzle({ loss: 0.4 });
    const vague = puzzle({ loss: 0.4, answers: 3 });
    const recent = puzzle({ loss: 0.4, playedAt: NOW });
    expect(buildSession([small, vague, big, recent], NOW)).toEqual([recent, big, vague, small]);
  });
  it('does not show two positions of one game in a row when it can help it', () => {
    const a1 = puzzle({ gameId: 'a', loss: 0.5 });
    const a2 = puzzle({ gameId: 'a', loss: 0.45 });
    const b = puzzle({ gameId: 'b', loss: 0.2 });
    expect(buildSession([a1, a2, b], NOW)).toEqual([a1, b, a2]);
  });
  it('can be narrowed to a kind or a theme, and practises ahead when nothing is due', () => {
    const trap = puzzle({ kind: 'trap' });
    const fork = puzzle({ theme: 'fork', schedule: seen(NOW + 9 * DAY) });
    const pin = puzzle({ theme: 'pin', schedule: seen(NOW + 2 * DAY) });
    expect(buildSession([trap, fork, pin], NOW, { kind: 'trap' })).toEqual([trap]);
    expect(buildSession([trap, fork, pin], NOW, { theme: 'fork' })).toEqual([fork]);
    expect(buildSession([fork, pin], NOW)).toEqual([pin, fork]);
  });
  it('stops at its size', () => {
    expect(buildSession(Array.from({ length: 30 }, () => puzzle()), NOW)).toHaveLength(SRS.session);
  });
});

describe('grades', () => {
  it('is good only for a first answer without help', () => {
    expect(gradeFor({ solved: true, misses: 0, hints: 0 })).toBe('good');
    expect(gradeFor({ solved: true, misses: 1, hints: 0 })).toBe('hard');
    expect(gradeFor({ solved: true, misses: 0, hints: 1 })).toBe('hard');
  });
  it('counts a move that was given away as not solved', () => {
    expect(gradeFor({ solved: true, misses: 0, hints: 2 })).toBe('again');
    expect(gradeFor({ solved: false, misses: 0, hints: 0 })).toBe('again');
  });
});

describe('activity', () => {
  const at = (daysAgo: number, i = 0): Answer => ({ id: `${daysAgo}-${i}`, puzzleId: 'p', kind: 'mistake', theme: 'fork', grade: 'good', at: NOW - daysAgo * DAY });
  it('counts answers of today and of the last seven days', () => {
    expect(activity([at(0), at(0, 1), at(3), at(6), at(7)], NOW)).toEqual({ today: 2, week: 4, streak: 1 });
    expect(activity([], NOW)).toEqual({ today: 0, week: 0, streak: 0 });
  });
  it('keeps a streak alive until the day is over', () => {
    expect(activity([at(0), at(1), at(2), at(4)], NOW).streak).toBe(3);
    expect(activity([at(1), at(2)], NOW).streak).toBe(2);
    expect(activity([at(2), at(3)], NOW).streak).toBe(0);
  });
  it('goes by calendar days, not by 24 hours', () => {
    const lateLastNight = new Date(2026, 4, 9, 23, 50).getTime();
    expect(activity([{ ...at(0), at: lateLastNight }], new Date(2026, 4, 10, 0, 10).getTime())).toEqual({ today: 0, week: 1, streak: 1 });
  });
  it('shows when puzzles come back, with overdue ones today', () => {
    const { game, review } = load('trap');
    const [a, b, c, d] = [...puzzlesFrom(game, review, NOW), ...puzzlesFrom(game, review, NOW)];
    const seen = (p: Puzzle, days: number): Puzzle => ({ ...p, schedule: { ...p.schedule, seen: 1, interval: 1, due: dayAfter(NOW, days) } });
    expect(forecast([seen(a, -3), seen(b, 0), seen(c, 2), seen(d, 30), a], NOW)).toEqual([2, 0, 1, 0, 0, 0, 0]);
  });
});

describe('themes of puzzles', () => {
  const { game, review } = load('trap');
  const base = puzzlesFrom(game, review, NOW).find((p) => p.kind === 'mistake')!;
  const as = (theme: Puzzle['theme'], i: number, kind: Puzzle['kind'] = 'mistake'): Puzzle => ({ ...base, id: `${theme}${i}`, theme, kind });
  const list = [as('fork', 0), as('missedMate', 0), as('allowedMate', 0), as('missedMate', 1), as('pin', 0, 'trap')];
  it('puts finding a mate and seeing one coming under one name', () => {
    expect(themesOf(list).map((t) => [t.name, t.n])).toEqual([['Checkmate', 3], ['Fork', 1]]);
    expect(matching(list, { theme: 'allowedMate' }).map((p) => p.id)).toEqual(['missedMate0', 'allowedMate0', 'missedMate1']);
  });
  it('leaves traps out', () => {
    expect(themesOf(list).some((t) => t.name === 'Pin')).toBe(false);
  });
});
