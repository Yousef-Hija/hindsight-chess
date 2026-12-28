import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SRS } from '@/config/training';
import { SERIOUS_ERRORS } from '@/config/labels';
import { applyMove, parseFen, toFen, uciToMove } from '@/core/chess/position';
import { unpackPuzzles } from '@/core/puzzles/pack';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import type { EngineLine, GameReview } from '@/core/review/types';
import { activity, forecast, type Answer } from '@/core/training/activity';
import { buildSession, countPuzzles, matching, mergePuzzles, puzzlesFrom, themesOf, type Puzzle } from '@/core/training/puzzles';
import { byLooks, difficultyOf, inTheGame, signsOf } from '@/core/training/difficulty';
import { gradeFor, type Exercise } from '@/core/training/solver';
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

describe('how hard a puzzle from a game is', () => {
  const { game, review } = load('trap');
  const lines = (...list: [uci: string, score: EngineLine['score']][]): EngineLine[] => list.map(([uci, score]) => ({ score, depth: 18, pv: [uci] }));
  const exercise = (fen: string, ...list: [uci: string, score: EngineLine['score']][]): Exercise =>
    ({ id: 'x:1', kind: 'mistake', fen, side: fen.split(' ')[1] as 'w' | 'b', lastMove: null, lines: lines(...list), avoid: null, k: 0.0037 });
  const rating = (e: Exercise, answers = 1): number => difficultyOf({ exercise: e, answers, index: 0 }).rating;
  const CALM = 'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8';

  it('is little for a mate on the spot, and more for a calm move', () => {
    const mate = rating(exercise('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8', { mate: 1 }], ['a1a7', { cp: 500 }]));
    expect(mate).toBeLessThan(1000);
    expect(rating(exercise(CALM, ['c3d5', { cp: 90 }], ['h2h3', { cp: -60 }]))).toBeGreaterThan(mate + 500);
  });
  it('reads a mate from the side to move', () => {
    const black = '6k1/5ppp/8/8/8/8/r4PPP/6K1 b - - 0 1';
    expect(rating(exercise(black, ['a2a1', { mate: -1 }]))).toBeLessThan(rating(exercise(black, ['a2a1', { mate: 1 }])));
  });
  it('is less when several moves are good, or when the move only takes back', () => {
    const e = exercise(CALM, ['c3d5', { cp: 90 }], ['h2h3', { cp: -60 }]);
    expect(rating(e, 3)).toBeLessThan(rating(e, 2));
    expect(rating(e, 2)).toBeLessThan(rating(e, 1));
    const takes = exercise('rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', ['d8d5', { cp: 20 }], ['g8f6', { cp: 90 }]);
    expect(rating({ ...takes, lastMove: { from: 'e4', to: 'd5' } })).toBeLessThan(rating(takes));
  });
  it('is more when a strong player went wrong than when a weak one did', () => {
    const p = puzzlesFrom(game, review, NOW).find((x) => x.kind === 'mistake')!;
    const by = (elo: number | null, source: GameRecord['source'] = 'lichess'): number => difficultyOf(p, { ...game, source, black: { name: 'Sam', rating: elo } }).rating;
    expect(p.exercise.side).toBe('b');
    expect(by(900)).toBeGreaterThan(difficultyOf(p).rating);
    expect(by(2200)).toBeGreaterThan(by(900));
    expect(by(null)).toBe(by(1500));
    // The same number stands for more on Chess.com.
    expect(by(900, 'chesscom')).toBe(by(1220));
  });
  it('knows whether the opponent fell for a trap', () => {
    const p = puzzlesFrom(game, review, NOW).find((x) => x.kind === 'trap')!;
    const reply = (uci: string) => ({ ...game, moves: game.moves.map((m, i) => (i === p.index + 1 ? { ...m, uci } : m)) });
    const [fell, saw] = [reply(p.exercise.avoid!), reply(p.exercise.lines[0].pv[0])];
    expect(inTheGame(p, fell)?.found).toBe(false);
    expect(inTheGame(p, saw)?.found).toBe(true);
    expect(difficultyOf(p, fell).rating).toBeGreaterThan(difficultyOf(p, saw).rating);
    expect(inTheGame(p, { ...game, moves: game.moves.slice(0, p.index + 1) })).toBeNull();
  });
  it('comes with an honest range', () => {
    for (const p of puzzlesFrom(game, review, NOW)) {
      const { rating: r, spread } = difficultyOf(p, game);
      expect(r).toBeGreaterThan(400);
      expect(r).toBeLessThan(2800);
      expect(spread).toBeGreaterThan(120);
      expect(spread).toBeLessThan(300);
    }
  });
  it('agrees with the ratings that thousands of players gave', () => {
    const { openings } = JSON.parse(readFileSync(new URL('../public/puzzles/index.json', import.meta.url), 'utf8')) as PuzzleIndex;
    const pack = unpackPuzzles(new Uint8Array(gunzipSync(readFileSync(new URL('../public/puzzles/ladder-0.bin', import.meta.url)))), openings);
    const pairs = pack.map((p) => {
      const start = applyMove(parseFen(p.fen), uciToMove(p.moves[0]));
      const signs = signsOf(toFen(start), p.moves[1], { moves: p.moves.length / 2, mate: p.themes.some((t) => t.startsWith('mateIn')), last: uciToMove(p.moves[0]).to });
      return [byLooks(signs), p.rating];
    });
    const mean = [0, 1].map((i) => pairs.reduce((sum, x) => sum + x[i], 0) / pairs.length);
    const both = (a: number, b: number): number => pairs.reduce((sum, x) => sum + (x[a] - mean[a]) * (x[b] - mean[b]), 0);
    expect(pairs.length).toBeGreaterThan(1000);
    expect(both(0, 1) / Math.sqrt(both(0, 0) * both(1, 1))).toBeGreaterThan(0.55);
  });
});
