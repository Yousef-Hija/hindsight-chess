import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lichessScale, usually } from '@/config/usual';
import { OpeningBook, type BookData } from '@/core/openings/book';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { briefOf, levelIn, type Brief } from '@/core/stats/brief';
import {
  castleOf, clockStats, daytimeOf, edgeOf, endgameRows, endingRows, expectedShare, firstMoves, gapOf, hourCells, leadRows, lengthOf, monthRows, moodsOf, notable, openingLines,
  performanceIn, pickGames, playDays, queensOf, ratingAt, ratingLines, rivals, rowsBy, scoreFor, sessionsOf, sessionStats, streaksIn, weightOf,
} from '@/core/stats/career';
import type { ColorChar, GameSource } from '@/core/types';

const book = new OpeningBook(JSON.parse(readFileSync(new URL('../public/data/openings.json', import.meta.url), 'utf8')) as BookData);
const NOW = new Date(2026, 10, 18, 20).getTime();
const MIN = 60_000;
const DAY = 86_400_000;

interface Tags { result?: string; me?: ColorChar; source?: GameSource; extra?: string; start?: string }
const brief = (moves: string, { result = '1-0', me = 'w', source = 'pgn', extra = '', start = '' }: Tags = {}, more = {}): Brief =>
  briefOf(toRecord(parsePgn(`[White "Ada"]\n[Black "Bo"]\n[Result "${result}"]\n${start ? `[SetUp "1"]\n[FEN "${start}"]\n` : ''}${extra}\n\n${moves} ${result}`)[0], source, { userColor: me }), book, more)!;

const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';

describe('a short account of a game', () => {
  it('sees the game from the reader\'s side', () => {
    const w = brief(OPERA);
    expect(w).toMatchObject({ side: 'w', outcome: 'win', end: 'mate', moves: 17, castled: 'q', castledAt: 12, queensOff: 0, endgame: '', start: 'e4 e5', opponent: 'Bo', final: -10, lead: 0, clock: null, from: 'other' });
    expect(w.opening).toMatch(/^Philidor Defense/);
    const b = brief(OPERA, { me: 'b' });
    expect(b).toMatchObject({ side: 'b', outcome: 'loss', end: 'mate', moves: 16, castled: '', castledAt: 0, final: 10, opponent: 'Ada' });
    // White gave the queen away for the mate. That was no lead.
    expect(b.lead).toBeLessThan(3);
  });
  it('knows why a game ended, whatever the players are called', () => {
    const end = (text: string, result = '1-0') => brief('1. e4 e5', { result, extra: `[Termination "${text}"]` }).end;
    expect(end('Ada won on time')).toBe('time');
    expect(end('Ada won by resignation')).toBe('resign');
    expect(end('Ada won by checkmate')).toBe('mate');
    expect(end('Ada won - game abandoned')).toBe('left');
    expect(end('Time forfeit')).toBe('time');
    expect(end('Game drawn by timeout vs insufficient material', '1/2-1/2')).toBe('bare');
    expect(end('Game drawn by repetition', '1/2-1/2')).toBe('repetition');
    expect(end('Game drawn by agreement', '1/2-1/2')).toBe('agreed');
    expect(end('Game drawn by stalemate', '1/2-1/2')).toBe('stalemate');
    expect(end('Game drawn by 50-move rule', '1/2-1/2')).toBe('fifty');
    const named = briefOf(toRecord(parsePgn('[White "timeout_king"]\n[Black "Bo"]\n[Result "1-0"]\n[Termination "timeout_king won by resignation"]\n\n1. e4 e5 1-0')[0], 'pgn', { userColor: 'b' }), book)!;
    expect(named.end).toBe('resign');
  });
  it('works the end of a game out from the board when nothing is said', () => {
    expect(brief('1. e4 e5').end).toBe('resign');
    expect(brief('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8', { result: '1/2-1/2' }).end).toBe('repetition');
    expect(brief('1. Kf7', { result: '1/2-1/2', start: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1' }).end).not.toBe('stalemate');
    expect(brief('1. Qg6', { result: '1/2-1/2', start: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1' }).end).toBe('stalemate');
    expect(brief('1. Kxe5', { result: '1/2-1/2', start: '7k/8/5K2/4p3/8/8/8/8 w - - 0 1' }).end).toBe('bare');
    expect(brief('1. e4 e5', { result: '1/2-1/2' }).end).toBe('agreed');
  });
  it('counts a lead only when it lasts, or ends the game', () => {
    // The queen is taken, and White gives up after one more move.
    expect(brief('1. e4 e5 2. Qh5 Nf6 3. Qxe5+ Be7 4. Nc3 Nc6 5. Nf3 Nxe5 6. Nxe5', { result: '0-1' }).behind).toBeGreaterThan(4);
    // Black takes a knight and White takes one back at once: nobody was ahead.
    expect(brief('1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4 d6 6. Nc3 Nf6')).toMatchObject({ lead: 0, behind: 0 });
    // A queen for nothing.
    const won = brief('1. e4 e5 2. Qh5 Nf6 3. Qxe5+ Be7 4. Nc3 Nc6 5. Nf3 Nxe5 6. Nxe5 O-O 7. d3 d6 8. Nf3 Bg4', { result: '0-1' });
    expect(won.behind).toBeGreaterThanOrEqual(4);
    expect(won.lead).toBeLessThanOrEqual(1);
  });
  it('notes endgames, queens and castling', () => {
    const e = brief('1. Rd7 b6 2. Rxa7 h6 3. Ra3 Rd8 4. f3 g6 5. Kf2 Kg7', { start: '1r4k1/pp3ppp/8/8/8/8/PP3PPP/3R2K1 w - - 0 20' });
    expect(e).toMatchObject({ endgame: 'rook', queensOff: 20, castled: '' });
    expect(e.start).toBe('');
    const q = brief('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 O-O');
    expect(q).toMatchObject({ castled: 'k', castledAt: 4 });
    expect(brief('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. d3 O-O', { me: 'b' })).toMatchObject({ castled: 'k', castledAt: 5 });
  });
  it('reads the clocks of both sides', () => {
    const b = brief('1. e4 {[%clk 0:00:58]} e5 {[%clk 0:00:55]} 2. Nf3 {[%clk 0:00:40]} Nc6 {[%clk 0:00:50]} 3. Bb5 {[%clk 0:00:09]} a6 {[%clk 0:00:48]} 4. Ba4 {[%clk 0:00:05]}', { extra: '[TimeControl "60"]' });
    expect(b.clock).toEqual({ left: 5, theirs: 48, lowAt: 3, spent: [55, 0, 0] });
    expect(b).toMatchObject({ base: 60, speed: 'bullet' });
    // The clock of the last move doesn't matter any more: nothing had to be played with it.
    const calm = brief('1. e4 {[%clk 0:00:58]} e5 {[%clk 0:00:55]} 2. Nf3 {[%clk 0:00:09]}', { extra: '[TimeControl "60"]' });
    expect(calm.clock!.lowAt).toBe(0);
    expect(brief('1. e4 e5', { extra: '[TimeControl "60"]' }).clock).toBeNull();
    expect(brief('1. e4 {[%clk 23:00:00]} e5', { extra: '[TimeControl "1/86400"]' })).toMatchObject({ clock: null, base: null, speed: 'correspondence' });
  });
  it('keeps what the site knows, and its scale', () => {
    const extra = '[WhiteElo "1000"]\n[BlackElo "1100"]\n[Site "Chess.com"]\n[TimeControl "600+5"]';
    const b = brief('1. e4 e5', { source: 'chesscom', me: 'b', extra }, { speed: 'rapid', rated: false, accuracies: { white: 71.2, black: 83.4 } });
    expect(b).toMatchObject({ from: 'chesscom', mine: 1100, theirs: 1000, rated: false, site: [83.4, 71.2] });
    expect(levelIn(b)).toBeCloseTo(1100 + 280);
    expect(levelIn({ mine: 1100, from: 'lichess' })).toBe(1100);
    expect(brief('1. e4 e5', { source: 'lichess', extra: '[Event "Casual blitz game"]\n[WhiteElo "1500"]' }).rated).toBe(false);
    expect(brief('1. e4 e5', { source: 'played' })).toMatchObject({ from: 'here', rated: false });
  });
  it('leaves out games without a side, a result or moves', () => {
    const g = (text: string, userColor: ColorChar | null) => briefOf(toRecord(parsePgn(text)[0], 'pgn', { userColor }), book);
    expect(g('[Result "*"]\n\n1. e4 *', 'w')).toBeNull();
    expect(g('[Result "1-0"]\n\n1. e4 1-0', null)).toBeNull();
  });
});

let n = 0;
/** A game as the statistics see it. */
const game = (over: Partial<Brief> = {}): Brief => ({
  id: `b${n++}`, at: NOW - DAY, from: 'chesscom', speed: 'blitz', rated: true, side: 'w', outcome: 'win', end: 'resign', mine: 1200, theirs: 1200, opponent: 'Bo', opening: 'Italian Game', start: 'e4 e5',
  moves: 30, base: 180, lead: 0, behind: 0, final: 0, castled: 'k', castledAt: 6, queensOff: 0, endgame: '', clock: null, ...over,
});
/** Results in a row, ten minutes apart: "wld". */
const run = (text: string, from = NOW - DAY, over: Partial<Brief> = {}): Brief[] => [...text].map((c, i) => game({ at: from + i * 10 * MIN, outcome: c === 'w' ? 'win' : c === 'l' ? 'loss' : 'draw', ...over }));

describe('scores', () => {
  it('compares points with what the ratings promise', () => {
    expect(expectedShare(1500, 1500)).toBe(0.5);
    expect(expectedShare(1500, 1900)).toBeCloseTo(1 / 11);
    const s = scoreFor([game({ theirs: 1600 }), game({ theirs: 1600, outcome: 'loss' }), game({ mine: null, outcome: 'draw' })]);
    expect(s).toMatchObject({ games: 3, win: 1, draw: 1, loss: 1, share: 0.5, got: 0.5 });
    expect(s.expected).toBeCloseTo(1 / 11);
    expect(edgeOf(s)).toBeCloseTo(0.5 - 1 / 11);
    expect(edgeOf(scoreFor([game({ mine: null })]))).toBe(0.5);
    expect(scoreFor([])).toMatchObject({ share: 0, got: null });
  });
  it('knows how much chance does', () => {
    expect(weightOf(0.1, 100)).toBeGreaterThan(2);
    expect(weightOf(0.1, 9)).toBeLessThan(1);
    expect(weightOf(0.5, 0)).toBe(0);
  });
  it('filters and groups', () => {
    const list = [game({ at: NOW - 40 * DAY, side: 'b' }), game({ speed: 'rapid' }), game({ from: 'lichess', outcome: 'loss' })];
    const all = { speed: 'any', color: 'any', days: null, from: 'any' } as const;
    expect(pickGames(list, all, NOW)).toHaveLength(3);
    expect(pickGames(list, { ...all, days: 30 }, NOW)).toHaveLength(2);
    expect(pickGames(list, { ...all, speed: 'rapid' }, NOW)).toHaveLength(1);
    expect(pickGames(list, { ...all, color: 'b' }, NOW)).toHaveLength(1);
    expect(pickGames(list, { ...all, from: 'lichess' }, NOW)).toHaveLength(1);
    expect(rowsBy(list, (b) => b.speed).map((r) => [r.key, r.games])).toEqual([['blitz', 2], ['rapid', 1]]);
    expect(rowsBy(list, (b) => (b.speed === 'rapid' ? null : b.speed)).length).toBe(1);
  });
  it('works out a performance rating', () => {
    expect(performanceIn(run('wl').map((b) => ({ ...b, theirs: 1500 })))).toBeCloseTo(1500, -1);
    expect(performanceIn(run('wwwwwwww').map((b) => ({ ...b, theirs: 1500 })))!).toBeGreaterThan(1700);
    expect(performanceIn([game({ theirs: null })])).toBeNull();
  });
});

describe('ratings', () => {
  const list = [
    game({ at: NOW - 40 * DAY, mine: 1100 }), game({ at: NOW - 40 * DAY + MIN, mine: 1108 }), game({ at: NOW - 10 * DAY, mine: 1190 }), game({ at: NOW - DAY, mine: 1170 }),
    game({ at: NOW - DAY, mine: 1650, from: 'lichess' }), game({ at: NOW, mine: 900, rated: false }), game({ mine: 1300, from: 'here' }),
  ];
  const lines = ratingLines(list);
  it('draws one line for each site and speed', () => {
    expect(lines.map((l) => [l.id, l.games])).toEqual([['chesscom-blitz', 4], ['lichess-blitz', 1]]);
    expect(lines[0].points.map((p) => p.value)).toEqual([1108, 1190, 1170]);
    expect(lines[0]).toMatchObject({ now: 1170, best: { value: 1190 }, low: { value: 1100 } });
    expect(ratingAt(lines[0], NOW - 20 * DAY)).toBe(1108);
    // To the game, and the first one known for the time before it.
    expect(ratingAt(lines[0], NOW - 40 * DAY)).toBe(1100);
    expect(ratingAt(lines[0], NOW - 400 * DAY)).toBe(1100);
  });
  it('sums up months', () => {
    const rows = monthRows(list.filter((b) => b.rated && b.from === 'chesscom'), lines[0]);
    expect(rows.map((r) => [new Date(r.from).getMonth(), r.games, r.change])).toEqual([[9, 2, 8], [10, 2, 62]]);
    expect(monthRows(list, null).every((r) => r.change === null)).toBe(true);
  });
  it('finds the best wins and the worst losses', () => {
    const some = [game({ theirs: 1400 }), game({ theirs: 1600 }), game({ theirs: 900, outcome: 'loss' }), game({ theirs: 2000, from: 'here' })];
    expect(notable(some, 'win').map((x) => [x.brief.theirs, x.gap])).toEqual([[1600, 400], [1400, 200]]);
    expect(notable(some, 'loss')[0].gap).toBe(-300);
  });
});

describe('how games go', () => {
  it('sorts opponents by strength', () => {
    expect([800, 1100, 1200, 1300, 1600].map((theirs) => gapOf(game({ theirs })))).toEqual(['much weaker', 'weaker', 'equal', 'stronger', 'much stronger']);
    expect(gapOf(game({ theirs: null }))).toBeNull();
    const list = [...run('wl', NOW, { opponent: 'Cy' }), game({ opponent: 'cy' }), game({ opponent: 'Di' })];
    expect(rivals(list)).toMatchObject([{ name: 'cy', games: 3, win: 2, loss: 1 }]);
  });
  it('sorts by length and by end', () => {
    expect([15, 16, 35, 36, 51].map((moves) => lengthOf(game({ moves })))).toEqual(['1 to 15', '16 to 25', '26 to 35', '36 to 50', '51 and more']);
    expect(endingRows([game({ end: 'time' }), game({ end: 'time' }), game(), game({ outcome: 'loss', end: 'mate' })], 'win')).toEqual([{ end: 'time', n: 2 }, { end: 'resign', n: 1 }]);
  });
  it('looks at leads, castling, queens and endgames', () => {
    const list = [game({ lead: 5 }), game({ lead: 3, outcome: 'loss' }), game({ behind: 4, outcome: 'draw' }), game({ lead: 2 })];
    expect(leadRows(list)).toMatchObject({ ahead: { games: 2, share: 0.5 }, behind: { games: 1, share: 0.5 } });
    expect([game(), game({ castledAt: 14 }), game({ castled: '', castledAt: 0 }), game({ moves: 6 })].map(castleOf)).toEqual(['soon', 'later', 'never', null]);
    expect([game(), game({ queensOff: 12 }), game({ queensOff: 30 }), game({ moves: 6 })].map(queensOf)).toEqual(['stayed', 'early', 'later', null]);
    expect(endgameRows([game({ endgame: 'rook' }), game({ endgame: 'pawn' }), game()]).map((r) => r.key)).toEqual(['pawn', 'rook']);
  });
  it('splits openings by colour', () => {
    const list = [game({ opening: 'Sicilian Defense: Najdorf Variation', start: 'e4 c5' }), game({ opening: 'Sicilian Defense', start: 'e4 c5', side: 'b' }), game({ opening: '', start: '' })];
    expect(openingLines(list, 'w').map((r) => r.key).sort()).toEqual(['Other starts', 'Sicilian Defense']);
    expect(firstMoves(list, 'w').map((r) => r.key)).toEqual(['e4']);
    expect(firstMoves(list, 'b').map((r) => r.key)).toEqual(['e4 c5']);
  });
});

describe('when games are played', () => {
  it('counts hours of the week and days of the calendar', () => {
    const wednesday = new Date(2026, 10, 18, 21, 30).getTime();
    const cells = hourCells([game({ at: wednesday }), game({ at: wednesday, outcome: 'loss' }), game({ at: wednesday, speed: 'correspondence' })]);
    expect(cells).toHaveLength(168);
    expect(cells.find((c) => c.games)).toEqual({ day: 2, hour: 21, games: 2, points: 1 });
    expect(daytimeOf(game({ at: wednesday }))).toBe('evening');
    expect(daytimeOf(game({ at: new Date(2026, 10, 18, 3).getTime() }))).toBe('night');
    const days = playDays([game({ at: wednesday }), game({ at: NOW - 200 * DAY })], NOW, 2);
    // From Monday the 9th to Wednesday the 18th.
    expect(days).toHaveLength(10);
    expect(new Date(days[0].from).getDate()).toBe(9);
    expect(days.at(-1)).toMatchObject({ games: 1, points: 1 });
  });
  it('joins games to sessions and remembers what came before', () => {
    const list = [...run('wllwd', NOW - 2 * DAY), ...run('ll', NOW - DAY), game({ speed: 'correspondence', at: NOW - DAY + 5 })].sort((a, b) => a.at - b.at);
    const sessions = sessionsOf(list);
    expect(sessions.map((s) => s.length)).toEqual([5, 2]);
    const moods = moodsOf(sessions);
    expect(sessions[0].map((b) => moods.get(b))).toEqual(['first', 'win', 'loss', 'losses', 'win']);
    const stats = sessionStats(list);
    expect(stats).toMatchObject({ sessions: 2, longest: 5 });
    expect(stats.places.map((p) => [p.key, p.games])).toEqual([['1st', 2], ['2nd and 3rd', 3], ['4th to 6th', 2]]);
    expect(stats.moods.map((m) => [m.key, m.games])).toEqual([['first', 2], ['win', 2], ['loss', 2], ['losses', 1]]);
  });
  it('finds streaks', () => {
    const s = streaksIn(run('wwwdlllwd'));
    expect([s.wins.n, s.losses.n, s.unbeaten.n]).toEqual([3, 3, 4]);
    expect(s.now).toEqual({ outcome: 'draw', n: 1 });
    expect(s.wins.to - s.wins.from).toBe(20 * MIN);
    expect(streaksIn([]).now).toBeNull();
  });
});

describe('the clock', () => {
  const clock = { left: 90, theirs: 45, lowAt: 0, spent: [18, 36, 36] as [number, number, number] };
  it('compares time as shares of the start', () => {
    const c = clockStats([
      game({ clock, moves: 40 }), game({ clock: { ...clock, left: 0, lowAt: 20 }, moves: 40, outcome: 'loss', end: 'time', final: 1 }), game({ outcome: 'loss', end: 'time', final: -9 }), game({ outcome: 'win', end: 'time' }),
      game({ clock: { ...clock, spent: [90, 0, 0] }, moves: 5 }),
    ]);
    expect(c).toMatchObject({ games: 3, flagged: 2, thrown: 1, flagWins: 1, low: { games: 1, share: 0 }, calm: { games: 2 } });
    // Short games say nothing about how the time is shared out.
    expect(c.spent).toEqual([0.1, 0.2, 0.2]);
    expect(c.left.win).toEqual([0.5, 0.25]);
    expect(c.left.draw).toBeNull();
  });
});

describe('usual numbers', () => {
  it('lie between the measured ones', () => {
    expect(usually('ahead', 800)).toBe(0.707);
    expect(usually('ahead', 100)).toBe(0.707);
    expect(usually('ahead', 3000)).toBe(0.787);
    expect(usually('ahead', 1100)).toBeCloseTo((0.729 + 0.742) / 2);
    expect(usually('quickLoss', 1000)).toBe(0.158);
  });
  it('raise ratings of Chess.com to the other scale, less and less', () => {
    expect(lichessScale(600)).toBe(950);
    expect(lichessScale(1500)).toBe(1700);
    expect(lichessScale(2600)).toBe(2600);
  });
});
