import { describe, expect, it } from 'vitest';
import { START_FEN } from '@/core/chess/position';
import { moveWords, positionWords, readMove } from '@/core/chess/words';

const move = (fen: string, text: string): string => {
  const m = readMove(fen, text);
  return m.ok ? m.from + m.to + (m.promotion ?? '') : m.problem;
};

describe('typed moves', () => {
  const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  // The b-pawn and a bishop can both reach c4.
  const BOTH = 'rnbqkb1r/ppp1pppp/5n2/8/2p5/1P6/P2PPPPP/RNBQKBNR w KQkq - 0 4';
  const PROMO = '1n5k/P7/8/8/8/8/8/K7 w - - 0 1';
  it.each([
    ['Nf3', 'g1f3'], ['nf3', 'g1f3'], ['1. Nf3', 'g1f3'], ['g1f3', 'g1f3'], ['G1-F3', 'g1f3'], ['e4', 'e2e4'], [' e4 ', 'e2e4'], ['e2 e4', 'e2e4'],
  ])('reads %s', (text, uci) => expect(move(START_FEN, text)).toBe(uci));
  it.each([['O-O', 'e1g1'], ['0-0', 'e1g1'], ['oo', 'e1g1'], ['Bxf7+', 'c4f7'], ['bf7', 'c4f7'], ['Bf7', 'c4f7']])('reads %s in the Italian', (text, uci) => expect(move(ITALIAN, text)).toBe(uci));
  it('takes a small b for the pawn when both would do', () => {
    expect(move(BOTH, 'bc4')).toBe('b3c4');
    expect(move(BOTH, 'bxc4')).toBe('b3c4');
  });
  it('leaves an unnamed promotion open', () => {
    expect(readMove(PROMO, 'a8')).toEqual({ ok: true, from: 'a7', to: 'a8' });
    expect(readMove(PROMO, 'a7a8')).toEqual({ ok: true, from: 'a7', to: 'a8' });
    expect(move(PROMO, 'a8=N')).toBe('a7a8n');
    expect(move(PROMO, 'axb8q')).toBe('a7b8q');
    expect(move(PROMO, 'a7b8r')).toBe('a7b8r');
  });
  it('says why a move does not work', () => {
    expect(move(START_FEN, 'Nf6')).toBe('Nf6 is not a legal move here');
    expect(move(START_FEN, 'O-O')).toBe('Castling is not possible here');
    expect(move(START_FEN, '???')).toBe('??? is not a legal move here');
    expect(move('4k3/8/8/8/8/8/3K4/R6R w - - 0 1', 'Rd1')).toBe('More than one rook can go there. Try Rad1 or Rhd1');
    expect(move('4k3/8/8/8/8/8/3K4/R6R w - - 0 1', 'Rhd1')).toBe('h1d1');
  });
});

describe('words for the board', () => {
  it('names every piece', () => {
    expect(positionWords('4k3/8/8/8/8/8/4P3/R3K2R w KQ - 0 1')).toBe('White has king e1, rooks a1 and h1, pawn e2. Black has king e8.');
  });
  it('names the last move', () => {
    expect(moveWords('rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1', { from: 'g1', to: 'f3' })).toBe('White knight g1 to f3');
    expect(moveWords('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4', { from: 'e1', to: 'g1' })).toBe('White castles kingside');
    expect(moveWords('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', { from: 'd8', to: 'h4' })).toBe('Black queen d8 to h4, checkmate');
  });
});
