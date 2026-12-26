import { describe, expect, it } from 'vitest';
import { checkFen, gameId, looksLikeFen, parsePgn, toRecord } from '@/core/pgn/parse';
import { describeTimeControl, formatClock, parseClock, parseTimeControl, pgnClock } from '@/core/pgn/time';

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.03.09"]
[White "ada"]
[Black "Bertrand"]
[Result "1-0"]
[ECO "C50"]
[ECOUrl "https://www.chess.com/openings/Italian-Game-Giuoco-Piano-4.c3"]
[UTCDate "2024.03.09"]
[UTCTime "18:20:11"]
[WhiteElo "1203"]
[BlackElo "1187"]
[TimeControl "600+5"]
[Termination "ada won by checkmate"]
[Link "https://www.chess.com/game/live/1"]

1. e4 {[%clk 0:10:03.2]} 1... e5 {[%clk 0:10:01]} 2. Bc4 {[%clk 0:09:58]} 2... Nc6 {[%clk 0:09:50.5]}
3. Qh5 {[%clk 0:09:55] [%eval 0.1] early queen} 3... Nf6?? {[%clk 0:09:20]} 4. Qxf7# {[%clk 0:09:57]} 1-0`;

describe('PGN import', () => {
  it('reads tags, clocks, comments and annotations', () => {
    const [g] = parsePgn(CHESSCOM);
    expect(g.problem).toBeUndefined();
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(g.moves[0].clock).toBeCloseTo(603.2);
    expect(g.moves[4].comment).toBe('early queen');
    expect(g.moves[5].nags).toEqual([4]);
    const r = toRecord(g, 'chesscom', { usernames: ['ADA'] });
    expect(r.userColor).toBe('w');
    expect(r.white).toMatchObject({ name: 'ada', rating: 1203 });
    expect(r.opening).toBe('Italian Game Giuoco Piano');
    expect(r.timeControl).toMatchObject({ base: 600, increment: 5, speed: 'rapid' });
    expect(new Date(r.playedAt).toISOString()).toMatch(/^2024-03-09/);
    expect(r.url).toBe('https://www.chess.com/game/live/1');
    // Qh5: 9:58 + 5 s increment - 9:55
    expect(r.moves[4].spent).toBeCloseTo(8);
    expect(r.moves[0].spent).toBeCloseTo(1.8);
  });

  it('splits multi-game files, including comments that contain bracketed lines', () => {
    const text = `${CHESSCOM}\n\n[Event "Two"]\n[Result "0-1"]\n\n1. f3 {a note\n[White "not a tag"]\n} e5 2. g4 Qh4# 0-1\n\n\n[Event "Three"]\n\n1. d4 *`;
    const games = parsePgn(text);
    expect(games).toHaveLength(3);
    expect(games[1].moves).toHaveLength(4);
    expect(games[1].headers.White).toBeUndefined();
    expect(games[2].moves[0].san).toBe('d4');
  });

  it('skips variations, including nested ones', () => {
    const [g] = parsePgn('1. e4 (1. d4 d5 (1... Nf6 2. c4) 2. c4) 1... c5 $1 (1... e5) 2. Nf3 *');
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'c5', 'Nf3']);
    expect(g.moves[1].nags).toEqual([1]);
  });

  it('accepts sloppy notation', () => {
    const [g] = parsePgn('1.e4 e5 2.♘f3 Nc6 3.Bc4 Bc5 4.0-0 Nf6 5.d3 0-0');
    expect(g.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6', 'd3', 'O-O']);
    expect(g.result).toBe('*');
  });

  it('keeps the legal prefix and says where it broke', () => {
    const [g] = parsePgn('1. e4 e5 2. Nf3 Nf3 3. d4 *');
    expect(g.moves).toHaveLength(3);
    expect(g.problem).toMatch(/"Nf3" is not a legal move at move 2\.\.\./);
  });

  it('infers the result from a checkmate', () => {
    expect(parsePgn('1. f3 e5 2. g4 Qh4#')[0].result).toBe('0-1');
  });

  it('starts from a FEN tag', () => {
    const [g] = parsePgn('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q *');
    expect(g.moves[0]).toMatchObject({ san: 'a8=Q', uci: 'a7a8q' });
  });

  it('gives the same id for the same game and different ids otherwise', () => {
    const [a] = parsePgn(CHESSCOM);
    const [b] = parsePgn(CHESSCOM.replace('early queen', 'other note'));
    const [c] = parsePgn(CHESSCOM.replace('18:20:11', '18:40:11'));
    expect(gameId(a)).toBe(gameId(b));
    expect(gameId(a)).not.toBe(gameId(c));
  });
});

describe('FEN input', () => {
  it('fills in missing fields', () => {
    expect(checkFen('8/8/8/8/8/4k3/4p3/4K3')).toEqual({ ok: true, fen: '8/8/8/8/8/4k3/4p3/4K3 w - - 0 1' });
  });
  it('explains what is wrong', () => {
    expect(checkFen('8/8/8/8/8/8/8/8 w - - 0 1')).toMatchObject({ ok: false });
    expect(checkFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')).toMatchObject({ ok: false, error: 'the side to move could capture the king' });
  });
  it('tells FEN from PGN', () => {
    expect(looksLikeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(true);
    expect(looksLikeFen('1. e4 e5')).toBe(false);
  });
});

describe('time', () => {
  it.each([
    ['600', 600, 0, 'rapid'], ['60', 60, 0, 'bullet'], ['180+2', 180, 2, 'blitz'], ['15+10', 900, 10, 'rapid'],
    ['30+20', 1800, 20, 'classical'], ['40/7200:3600+30', 7200, 0, 'classical'], ['1/259200', 259200, 0, 'correspondence'],
    ['?', null, 0, 'unknown'],
  ])('reads TimeControl %s', (raw, base, increment, speed) => {
    expect(parseTimeControl(raw)).toMatchObject({ base, increment, speed });
  });
  it('formats and round-trips clocks', () => {
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(9.34)).toBe('0:09.3');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(parseClock(pgnClock(603.2))).toBeCloseTo(603.2);
    expect(describeTimeControl(parseTimeControl('180+2'))).toBe('3+2');
    expect(describeTimeControl(parseTimeControl('1/86400'))).toBe('1 day per move');
  });
});

describe('when a game was played', () => {
  const record = (tags: string, moves = '1. e4 e5') => toRecord(parsePgn(`${tags}\n\n${moves} *`)[0], 'pgn', { now: 5 });
  const day = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  it('is its end, on the day the reader had', () => {
    const daily = record('[UTCDate "2026.11.16"]\n[UTCTime "17:30:36"]\n[EndDate "2026.12.01"]\n[EndTime "03:46:38"]\n[TimeControl "1/259200"]');
    const end = Date.UTC(2026, 11, 1, 3, 46, 38);
    expect(daily).toMatchObject({ playedAt: end, date: day(end) });
    const start = Date.UTC(2026, 11, 25, 23, 30);
    expect(record('[UTCDate "2026.12.25"]\n[UTCTime "23:30:00"]')).toMatchObject({ playedAt: start, date: day(start) });
  });
  it('is the written day when there is no time', () => {
    expect(record('[Date "2026.12.25"]\n[EndTime "9:34:41 GMT+0000"]')).toMatchObject({ date: '2026-12-25', playedAt: Date.UTC(2026, 11, 25, 12) });
    expect(record('[UTCDate "????.??.??"]\n[Date "1858.??.??"]').date).toBe('1858-01-01');
    expect(record('[White "Ann"]')).toMatchObject({ date: null, playedAt: 5 });
  });
  it('has no clock when a move may take days', () => {
    // Chess.com writes how long each reply took there.
    const daily = record('[TimeControl "1/259200"]', '1. d4 {[%clk 0:00:00]} 1... Nf6 {[%clk 0:00:00.3]} 2. c4 {[%clk 0:13:05.9]}');
    expect(daily.moves.map((m) => [m.clock, m.spent])).toEqual([[undefined, undefined], [undefined, undefined], [undefined, undefined]]);
  });
});

describe('links in headers', () => {
  const record = (tags: string) => toRecord(parsePgn(`${tags}\n\n1. e4 e5 *`)[0], 'pgn');
  it('keeps web addresses only', () => {
    expect(record('[Link "https://www.chess.com/game/live/1"]').url).toBe('https://www.chess.com/game/live/1');
    expect(record('[Link "javascript:alert(1)"]\n[Site "https://lichess.org/abcdefgh"]').url).toBe('https://lichess.org/abcdefgh');
    expect(record('[Link "javascript:alert(1)"]').url).toBeUndefined();
  });
  it('reads the opening from its address, without the moves', () => {
    const name = (slug: string) => record(`[ECOUrl "https://www.chess.com/openings/${slug}"]`).opening;
    expect(name('Three-Knights-Opening-3...Bc5-4.Nxe5-Nxe5-5.d4')).toBe('Three Knights Opening');
    expect(name('English-Opening-Anglo-Indian-Anglo-Grunfeld-Defense...4.cxd5-Nxd5-5.e4-Nb6-6.d4')).toBe('English Opening Anglo Indian Anglo Grunfeld Defense');
    expect(name('Modern-Defense-with-1-e4-2.d4-d6-3.Nc3-a6')).toBe('Modern Defense with 1 e4');
  });
  it('survives a damaged opening address', () => {
    expect(record('[ECOUrl "https://www.chess.com/openings/Kings-Pawn-%E0%A4%A"]').opening).toBe('Kings Pawn %E0%A4%A');
  });
});
