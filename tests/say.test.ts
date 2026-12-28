// The sentences above the charts: they have to be true, and they have to be sentences, whatever the games look like.
import { describe, expect, it } from 'vitest';
import type { Brief, Ending } from '@/core/stats/brief';
import {
  castleOf, CASTLES, clockStats, comesFrom, DAYTIMES, daytimeOf, endgameRows, endingRows, firstMoves, gapOf, GAPS, hourCells, leadRows, lengthOf, LENGTHS, monthRows, openingLines, playDays, queensOf, QUEENS,
  pickGames, ratingLines, rowsBy, scoreFor, sessionStats, SPEED_ORDER, streaksIn, weekdayOf, WEEKDAYS, wingOf, WINGS, type Row, type Score,
} from '@/core/stats/career';
import type { ErrorRow } from '@/core/stats/insights';
import {
  calendarFinding, castleFinding, CASTLE_NAMES, clockFinding, colorFinding, DAYTIME_NAMES, endFinding, ENDGAME_NAMES, END_NAMES, errorFinding, expectationFinding, extremes, firstMoveFinding, gapFinding, GAP_NAMES,
  hourFinding, hurryFinding, leadFinding, LENGTH_NAMES, lineName, monthFinding, moodFinding, openingLineFinding, QUEEN_NAMES, sessionFinding, SIDE_NAMES, signed, SPEED_WORDS, stageText, streakText, usualClock, WEEKDAY_NAMES, WING_NAMES,
} from '@/core/stats/say';

const NOW = new Date(2026, 10, 18, 20).getTime();
const DAY = 86_400_000;
let n = 0;
const game = (over: Partial<Brief> = {}): Brief => ({
  id: `b${n++}`, at: NOW - DAY, from: 'chesscom', speed: 'blitz', rated: true, side: 'w', outcome: 'win', end: 'resign', mine: 1200, theirs: 1200, opponent: 'Bo',
  opening: 'Italian Game', start: 'e4 e5', moves: 30, base: 180, lead: 0, behind: 0, final: 0, castled: 'k', castledAt: 6, queensOff: 0, endgame: '', clock: null, ...over,
});
/** So many games, of which the first `won` were won. */
const games = (won: number, of: number, over: Partial<Brief> = {}): Brief[] => Array.from({ length: of }, (_, i) => game({ outcome: i < won ? 'win' : 'loss', ...over }));
/** The same numbers every time. */
const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
const row = <K extends string>(key: K, won: number, of: number, over: Partial<Brief> = {}): Row<K> => ({ key, ...scoreFor(games(won, of, over)) }) as Row<K>;

describe('best and worst', () => {
  const by = (...rows: Row<'w' | 'b'>[]) => extremes(rows, SIDE_NAMES);
  it('names them when the difference is more than chance', () => {
    expect(by(row('w', 70, 100), row('b', 40, 100))).toBe('You score best with White (70%) and worst with Black (40%).');
    expect(by(row('w', 52, 100), row('b', 49, 100))).toBe('No real differences. What you see here can be chance.');
    expect(by(row('w', 5, 5), row('b', 40, 100))).toBe('Too few games to compare yet.');
  });
  it('asks for more certainty among many groups', () => {
    const two = [row('Mon', 70, 100), row('Tue', 58, 100)] as Row<keyof typeof WEEKDAY_NAMES>[];
    expect(extremes(two, WEEKDAY_NAMES)).toMatch(/^You score best on Mondays/);
    const seven = [...two, ...(['Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const).map((d) => row(d, 63, 100))] as Row<keyof typeof WEEKDAY_NAMES>[];
    expect(extremes(seven, WEEKDAY_NAMES)).toMatch(/^No real differences/);
  });
  it('seldom sees something where there is only chance', () => {
    const roll = dice(11);
    const names = WEEKDAYS.map((d) => d);
    let claims = 0;
    for (let i = 0; i < 300; i++) if (extremes(names.map((d) => row(d, Array.from({ length: 50 }, () => roll() < 0.5).filter(Boolean).length, 50)), WEEKDAY_NAMES).startsWith('You score best')) claims++;
    expect(claims / 300).toBeLessThan(0.25);
  });
  it('is not fooled by weaker opponents', () => {
    // More points, but no more than the ratings promise.
    expect(by(row('w', 76, 100, { theirs: 1000 }), row('b', 50, 100))).toMatch(/^No real differences/);
  });
  it('compares with what the ratings promise', () => {
    expect(expectationFinding(scoreFor(games(60, 100)))).toBe('You score 60%. Going by the ratings it would be 50%.');
    expect(expectationFinding(scoreFor(games(51, 100)))).toBe('You score 51%, about what the ratings promise.');
    expect(expectationFinding(scoreFor(games(3, 4, { mine: null, theirs: null })))).toBe('75% of the points in 4 games.');
    expect(gapFinding([row('weaker', 40, 100, { theirs: 1100 }), row('stronger', 60, 100, { theirs: 1300 })])).toBe('You surprise stronger players, but give away points against weaker ones.');
    expect(gapFinding([row('weaker', 64, 100, { theirs: 1100 }), row('stronger', 36, 100, { theirs: 1300 })])).toBe('You score about what the ratings promise, whoever you play.');
    expect(colorFinding([row('w', 60, 100), row('b', 50, 100)])).toMatch(/^You score 60% with White and 50% with Black\./);
  });
});

describe('openings', () => {
  it('trusts many games more than a few lucky ones', () => {
    const rows = [row('Italian Game', 70, 100), row('Rare Opening', 6, 8), row('French Defense', 30, 100)];
    expect(openingLineFinding(rows, 'w')).toBe('Best for you: Italian Game (70%). It goes worst in the French Defense (30%).');
    expect(openingLineFinding([row('Italian Game', 50, 100), row('French Defense', 32, 100)], 'b')).toBe('Things go worst in the French Defense (32%).');
    expect(openingLineFinding([row('Italian Game', 55, 100), row('French Defense', 45, 100)], 'b')).toBe('So far it goes best in the Italian Game (55%) and worst in the French Defense (45%). That can still be chance.');
    expect(openingLineFinding([row('Italian Game', 51, 100), row('French Defense', 49, 100)], 'b')).toBe('You do about equally well in all your openings with Black.');
    expect(openingLineFinding([row('Italian Game', 3, 3)], 'w')).toMatch(/^Play an opening eight times/);
  });
  it('says what somebody plays first', () => {
    const list = [...games(3, 6), ...games(1, 2, { start: 'd4 d5' }), ...games(1, 4, { side: 'b', start: 'e4 c5' }), ...games(1, 1, { side: 'b', start: 'e4 e5' }), ...games(1, 3, { side: 'b', start: 'd4 Nf6' })];
    expect(firstMoveFinding(firstMoves(list, 'w'), 'w')).toBe('You open with e4 in 75% of your games.');
    expect(firstMoveFinding(firstMoves(list, 'b'), 'b')).toBe('Against 1. e4 you answer c5 in 80% of your games.');
  });
});

describe('time', () => {
  it('finds the hours and the days', () => {
    const list = [18, 19, 19, 20].flatMap((h) => Array.from({ length: 4 }, (_, w) => game({ at: new Date(2026, 9, 4 + 7 * w, h, 10).getTime() })));
    expect(hourFinding(hourCells(list))).toBe('You play most between 18:00 and 21:00, and most of all on Sundays.');
    expect(calendarFinding(playDays(list, new Date(2026, 9, 26, 12).getTime(), 4))).toBe('You played on 3 of the last 22 days, 4 games on the busiest one.');
  });
  it('sees what a loss does, for better or worse', () => {
    expect(moodFinding([row('win', 60, 100), row('loss', 40, 100)])).toBe('After a loss you score 40%, after a win 60%. A break can help.');
    expect(moodFinding([row('win', 60, 100), row('loss', 58, 100), row('losses', 21, 60)])).toMatch(/^After two losses in a row you score 35%/);
    expect(moodFinding([row('win', 40, 100), row('loss', 60, 100)])).toMatch(/^You come back stronger/);
    expect(moodFinding([row('win', 51, 100), row('loss', 50, 100)])).toMatch(/^A loss doesn't throw you/);
  });
  it('compares the clock with others of the same level', () => {
    const usual = usualClock('blitz', 1500)!;
    expect(usual.low).toBeGreaterThan(0);
    expect(usualClock('correspondence', 1500)).toBeNull();
    expect(usualClock('blitz', null)).toBeNull();
    const clock = (first: number, lowAt: number) => ({ left: 60, theirs: 60, lowAt, spent: [first, 60, 20] as [number, number, number] });
    const slow = clockStats([...games(10, 40, { clock: clock(90, 28) }), ...games(35, 50, { clock: clock(90, 0) })]);
    expect(clockFinding(slow, usual)).toMatch(/^Your first ten moves take 50% of the time\. At your level \d+% is usual, so you could play them faster\.$/);
    expect(hurryFinding(slow)).toBe('Your clock ran low in 44% of the games. There you score 25%, and 70% otherwise.');
    expect(hurryFinding(clockStats(games(5, 10, { clock: clock(20, 0) })))).toBe('Your clock never ran low.');
  });
});

describe('the rest', () => {
  it('says how games end', () => {
    const ends = (list: [Ending, number][]) => list.map(([end, count]) => ({ end, n: count }));
    expect(endFinding(ends([['mate', 6], ['resign', 4]]), 'win')).toBe('Mostly you give checkmate (60%).');
    expect(endFinding(ends([['time', 4], ['resign', 3], ['mate', 3]]), 'loss')).toBe('Most often your time runs out (40%).');
    expect(endFinding(ends([['repetition', 3]]), 'draw')).toBe('Mostly the moves repeat (100%).');
    expect(endFinding([], 'loss')).toBe('No losses in these games.');
    // Every way a game can end reads as a sentence.
    for (const end of Object.keys(END_NAMES) as Ending[]) for (const outcome of ['win', 'draw', 'loss'] as const) expect(endFinding([{ end, n: 1 }], outcome)).toMatch(/^Mostly [a-z].+ \(100%\)\.$/);
  });
  it('sums up leads, castling, months and streaks', () => {
    expect(leadFinding(scoreFor(games(8, 10)), scoreFor(games(1, 10)), { ahead: 0.76, behind: 0.23 })).toBe('With a clear lead you take 80% of the points, and 76% is usual. Far behind you still get 10%, where 23% is usual.');
    expect(leadFinding(scoreFor([]), scoreFor([]), null)).toBe('Too few games to compare yet.');
    expect(castleFinding([row('soon', 60, 100), row('never', 20, 100)], 0.47)).toBe('You castle by move 10 in 50% of your games, and 47% is usual. You score best when you castle by move 10 (60%) and worst when you don\'t castle (20%).');
    const line = ratingLines([game({ at: new Date(2026, 8, 3).getTime(), mine: 1200 }), game({ at: new Date(2026, 9, 3).getTime(), mine: 1240 }), game({ at: new Date(2026, 10, 3).getTime(), mine: 1230 })]);
    const list = [game({ at: new Date(2026, 8, 3).getTime(), mine: 1200 }), game({ at: new Date(2026, 9, 3).getTime(), mine: 1240 }), game({ at: new Date(2026, 10, 3).getTime(), mine: 1230 })];
    expect(monthFinding(monthRows(list, line[0]), (at) => String(new Date(at).getMonth() + 1))).toBe('Your best month was 10 with +40.');
    expect(streakText(streaksIn([...games(0, 1), ...games(3, 3)]))).toBe('Your last 3 games were wins.');
    expect(streakText(streaksIn(games(0, 1)))).toBe('Your last game was a loss.');
    expect([5, -5, 0].map(signed)).toEqual(['+5', '−5', '±0']);
    expect(lineName(line[0], 1)).toBe('Blitz');
    expect(lineName(line[0], 2)).toBe('Blitz (Chess.com)');
  });
  it('finds the piece that goes wrong', () => {
    const r = (key: string, per100: number, usual: number, enough = true): ErrorRow<string> => ({ key, moves: 200, errors: 9, per100, usual, enough });
    const name = (x: ErrorRow<string>) => `${x.key} moves`;
    expect(errorFinding([r('Queen', 6, 4), r('Rook', 9, 9), r('King', 20, 2, false)], name)).toBe('Queen moves go wrong most often for your level of play: 6.0 in 100, where 4.0 would be usual.');
    expect(errorFinding([r('Queen', 4, 4)], name)).toBe('Your errors are spread the way they usually are.');
    expect(errorFinding([r('Queen', 9, 4, false)], name)).toBe('Too few moves to judge yet.');
    expect(stageText('1 to 10')).toBe('Moves 1 to 10');
  });
});

describe('any games at all', () => {
  const some = (count: number, seed: number): Brief[] => {
    const roll = dice(seed);
    const pick = <T>(...of: T[]): T => of[Math.floor(roll() * of.length)];
    return Array.from({ length: count }, (_, i) => game({
      at: NOW - (count - i) * 7 * 3_600_000 * roll(), from: pick('chesscom', 'lichess', 'here', 'other'), speed: pick('bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'), rated: roll() < 0.7, side: pick('w', 'b'),
      outcome: pick('win', 'loss', 'draw'), end: pick('mate', 'resign', 'time', 'left', 'stalemate', 'repetition', 'agreed', 'bare', 'fifty', 'other'), mine: pick(null, 900, 1500), theirs: pick(null, 800, 1400, 2100),
      opening: pick('', 'Italian Game', 'Sicilian Defense: Najdorf Variation', 'Rare Opening'), start: pick('', 'e4 e5', 'd4 d5', 'e4 c5'), moves: Math.floor(1 + 90 * roll()), lead: pick(0, 2, 5), behind: pick(0, 1, 9),
      castled: pick('k', 'q', ''), castledAt: pick(0, 7, 22), queensOff: pick(0, 12, 40), endgame: pick('', 'pawn', 'rook', 'minor', 'queen', 'mixed'),
      clock: pick(null, { left: 20, theirs: 0, lowAt: pick(0, 30), spent: [20, 60, 80] as [number, number, number] }),
    })).sort((a, b) => a.at - b.at);
  };
  const sentences = (list: Brief[]): string[] => {
    const lines = ratingLines(list);
    const { ahead, behind } = leadRows(list);
    const clock = clockStats(list);
    const level = usualClock('blitz', 1400);
    return [
      expectationFinding(scoreFor(list)), colorFinding(rowsBy(list, (b) => b.side, ['w', 'b'])), gapFinding(rowsBy(list, gapOf, GAPS)), extremes(rowsBy(list, gapOf, GAPS), GAP_NAMES),
      extremes(rowsBy(list, lengthOf, LENGTHS), LENGTH_NAMES), extremes(rowsBy(list, daytimeOf, DAYTIMES), DAYTIME_NAMES), extremes(rowsBy(list, weekdayOf, WEEKDAYS), WEEKDAY_NAMES), extremes(rowsBy(list, queensOf, QUEENS), QUEEN_NAMES),
      extremes(rowsBy(list, wingOf, WINGS), WING_NAMES), extremes(rowsBy(list, castleOf, CASTLES), CASTLE_NAMES), extremes(endgameRows(list), ENDGAME_NAMES), extremes(rowsBy(list, (b) => b.speed, SPEED_ORDER), SPEED_WORDS),
      ...(['win', 'loss', 'draw'] as const).map((o) => endFinding(endingRows(list, o), o)), ...(['w', 'b'] as const).flatMap((s) => [openingLineFinding(openingLines(list, s), s), firstMoveFinding(firstMoves(list, s), s)]),
      hourFinding(hourCells(list)), calendarFinding(playDays(list, NOW, 8)), sessionFinding(sessionStats(list)), moodFinding(sessionStats(list).moods), clockFinding(clock, level), clockFinding(clock, null), hurryFinding(clock),
      leadFinding(ahead, behind, null), leadFinding(ahead, behind, { ahead: 0.7, behind: 0.2 }), castleFinding(rowsBy(list, castleOf, CASTLES), 0.4), monthFinding(monthRows(list, lines[0] ?? null), () => 'May'),
      ...(list.length ? [streakText(streaksIn(list))] : []),
    ];
  };
  it('get whole sentences without holes in them', () => {
    for (const [count, seed] of [[0, 1], [1, 2], [2, 3], [7, 4], [40, 5], [300, 6], [300, 7]]) {
      for (const text of sentences(some(count, seed))) {
        expect(text, `${count} games: ${text}`).toMatch(/^[A-Z\d].*\.$/);
        expect(text).not.toMatch(/undefined|null|NaN|Infinity|\[object|—|–| {2}|\.\./);
      }
    }
  });
});

describe('where games come from', () => {
  it('takes one place, all people, or everything', () => {
    const list = (['chesscom', 'lichess', 'here', 'other'] as const).map((from) => game({ from }));
    const pick = (from: Parameters<typeof comesFrom>[1]) => pickGames(list, { speed: 'any', color: 'any', days: null, from }, NOW).map((b) => b.from);
    expect(pick('people')).toEqual(['chesscom', 'lichess', 'other']);
    expect(pick('here')).toEqual(['here']);
    expect(pick('any')).toHaveLength(4);
    expect(comesFrom('here', 'people')).toBe(false);
    const none: Score = scoreFor([]);
    expect(none).toMatchObject({ games: 0, expected: null });
  });
});
