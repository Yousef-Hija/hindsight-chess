// What the start page says: a greeting, and one true sentence about the reader's games for each day.
import { describe, expect, it } from 'vitest';
import { greeting } from '@/core/greeting';
import { gameDay } from '@/core/pgn/day';
import type { Brief } from '@/core/stats/brief';
import { tipOf, tipsIn } from '@/core/stats/tip';

const DAY = 86_400_000;
let n = 0;
/** A game in the evening, some days ago. */
const game = (daysAgo: number, over: Partial<Brief> = {}): Brief => ({
  id: `t${n++}`, at: new Date(2026, 10, 18, 20).getTime() - daysAgo * DAY, from: 'chesscom', speed: 'blitz', rated: true, side: 'w', outcome: 'win', end: 'resign', mine: 1200, theirs: 1200, opponent: 'Bo',
  opening: 'Italian Game', start: 'e4 e5', moves: 30, base: 180, lead: 0, behind: 0, final: 0, castled: 'k', castledAt: 6, queensOff: 0, endgame: '', clock: null, ...over,
});
const many = (of: number, over: (i: number) => Partial<Brief>): Brief[] => Array.from({ length: of }, (_, i) => game(i, over(i)));

describe('greeting', () => {
  it('follows the clock of the reader', () => {
    const at = (h: number, m = 0) => greeting(new Date(2026, 5, 3, h, m).getTime());
    expect([at(0), at(4, 59), at(5), at(11, 59), at(12), at(17, 59), at(18), at(23, 59)])
      .toEqual(['Hello', 'Hello', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']);
  });
});

describe('the day of a game', () => {
  const now = new Date(2026, 11, 28, 9).getTime();
  const of = (date: string | null, headers: Record<string, string> = {}, at: number | null = now) => gameDay({ date, headers }, at);
  it('leaves this year out', () => {
    expect(of('2026-12-27', { Date: '2026.12.27' })).toBe('Dec 27');
    expect(of('2025-12-27', { Date: '2025.12.27' })).toBe('Dec 27, 2025');
    expect(of('2026-12-27', { Date: '2026.12.27' }, null)).toBe('Dec 27, 2026');
  });
  it('says no more than the file knows', () => {
    expect(of('1858-01-01', { Date: '1858.??.??' })).toBe('1858');
    expect(of('1851-06-01', { Date: '1851.06.??' })).toBe('Jun 1851');
    expect(of('2026-06-01', { Date: '2026.06.??' })).toBe('Jun 2026');
    expect(of(null)).toBe('');
    // Games from the web can have a day without a header.
    expect(of('2026-12-27')).toBe('Dec 27');
  });
});

describe('insight of the day', () => {
  it('says nothing while there are too few games', () => {
    expect(tipOf([], 5)).toBeNull();
    expect(tipOf(many(15, () => ({})), 5)).toBeNull();
    // Daily games take days, so they say nothing about the hour or the clock.
    expect(tipOf(many(40, () => ({ speed: 'correspondence' })), 5)).toBeNull();
  });
  it('is another one every day, and the same all day', () => {
    const list = many(60, (i) => ({ side: i % 2 ? 'w' : 'b', outcome: i % 2 ? 'win' : 'loss' }));
    const all = tipsIn(list);
    expect(all.length).toBeGreaterThan(4);
    const week = Array.from({ length: all.length }, (_, d) => tipOf(list, d)!.title);
    expect(new Set(week).size).toBe(all.length);
    expect(tipOf(list, 3)).toEqual(tipOf(list, 3 + all.length));
    expect(tipOf(list, -1)).toEqual(all.at(-1));
  });
  it('only says what can be seen in the games', () => {
    const flat = tipsIn(many(60, (i) => ({ outcome: i % 2 ? 'win' : 'loss' }))).map((t) => t.title);
    // All the same length and hour, so there is nothing to compare.
    for (const title of ['Time of day', 'Long and short games', 'Endgames', 'With White', 'With Black', 'Your clock']) expect(flat).not.toContain(title);
    for (const { text } of tipsIn(many(60, (i) => ({ outcome: i % 2 ? 'win' : 'loss' })))) expect(text).not.toMatch(/Too few|undefined|NaN/);
  });
  it('finds what stands out', () => {
    const list = many(120, (i) => ({
      opening: i % 2 ? 'Italian Game' : 'Queen\'s Gambit', outcome: i % 2 ? (i % 10 ? 'win' : 'loss') : i % 10 ? 'loss' : 'win', at: new Date(2026, 10, 18, i % 2 ? 9 : 21).getTime() - i * DAY, theirs: i === 41 ? 1390 : 1200,
    }));
    const by = Object.fromEntries(tipsIn(list).map((t) => [t.title, t]));
    expect(by['With White']).toMatchObject({ page: 'openings', text: expect.stringMatching(/^Best for you: Italian Game \(\d+%\)\. It goes worst in the Queen's Gambit/) });
    expect(by['Time of day']).toMatchObject({ page: 'time', text: expect.stringMatching(/^You score best in the morning/) });
    expect(by['Your best win']).toEqual({ title: 'Your best win', page: 'rating', text: 'On October 8 you beat Bo, rated 1390 and 190 points above you.' });
  });
});
