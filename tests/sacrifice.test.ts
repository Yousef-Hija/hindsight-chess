import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { parseFen, uciToMove } from '@/core/chess/position';
import { findSacrifice } from '@/core/review/sacrifice';

const find = (fen: string, san: string, earlier?: string) => {
  const m = new Chess(fen).move(san);
  return findSacrifice(parseFen(fen), uciToMove(m.from + m.to + (m.promotion ?? '')), earlier ? parseFen(earlier) : null, 2);
};

describe('findSacrifice', () => {
  it('counts what the move itself takes', () => {
    // The Greek gift: bishop for pawn on h7.
    const s = find('rnbq1rk1/pppnbppp/4p3/3pP3/3P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 1', 'Bxh7+');
    expect(s).toMatchObject({ offered: 2, unavoidable: 0, square: 'h7', piece: 'bishop', accept: 'g8h7' });
  });
  it('is nothing when the piece is protected well enough', () => {
    expect(find('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', 'O-O')).toBeNull();
    expect(find('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', 'Bd5')).toBeNull();
  });
  it('finds a rook given up for a knight', () => {
    // Rxc3 wins a knight and is taken back by a pawn: two pawns' worth.
    const s = find('2r3k1/pp3ppp/4p3/8/8/2N5/PPP2PPP/3R2K1 b - - 0 1', 'Rxc3');
    expect(s).toMatchObject({ offered: 2, piece: 'rook', square: 'c3' });
  });
  it('counts a promoted piece as the pawn it was', () => {
    // b8=Q Rxb8 costs a pawn, not a queen.
    expect(find('r5k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1', 'b8=Q')).toBeNull();
    expect(find('5rk1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1', 'b8=Q')).toBeNull();
  });
  it('subtracts what the player was already going to win', () => {
    // Both queens hang. Moving the king is no sacrifice of the queen.
    const s = find('3q2k1/5ppp/8/8/3Q4/8/5PPP/3R2K1 w - - 0 1', 'h3');
    expect(s).toBeNull();
    // Black takes the rook on a1, White takes the rook on h8: level.
    const t = find('6kr/6b1/8/8/8/2P5/1B6/R5K1 w - - 0 1', 'Kg2');
    expect(t).toBeNull();
  });
  it('marks a piece that was already on offer', () => {
    // The knight on g5 was attacked by the h-pawn before Black's last move too.
    const earlier = 'r1bq1rk1/ppp1bpp1/2np1n1p/4p1N1/2B1P3/2NP4/PPP2PPP/R1BQK2R b KQ - 0 1';
    const now = 'r1bq1rk1/1pp1bpp1/p1np1n1p/4p1N1/2B1P3/2NP4/PPP2PPP/R1BQK2R w KQ - 0 2';
    expect(find(now, 'h4')).toMatchObject({ fresh: true, square: 'g5' });
    expect(find(now, 'h4', earlier)).toMatchObject({ fresh: false, square: 'g5' });
  });
  it('sees what taking would cost the opponent elsewhere', () => {
    const net = (s: ReturnType<typeof find>) => s!.offered - s!.regained;
    // Real games. The knight on f3 is pinned to the queen: Nxd4 Nxd4 Bxd1.
    const pinned = find('r2qk2r/ppp2ppp/2n2n2/2bp4/3P1Pb1/1B3N2/PPP3PP/RNBQ1RK1 b kq - 0 8', 'Nxd4');
    expect(pinned).toMatchObject({ square: 'd4', offered: 2, accept: 'f3d4' });
    expect(net(pinned)).toBeLessThan(0);
    // Taking the rook opens the file to the one behind the pawn: Rxb3 axb3 Rxa5.
    expect(net(find('2r3k1/6pp/3Bp3/r3Pp2/p3pP2/RbP1K1P1/1P5P/R7 w - - 6 27', 'Rxb3'))).toBeLessThan(0);
    // The pawn on e6 is all that keeps the queen from the rook on e8: Rxd5 exd5 Qxe8+.
    expect(net(find('4r1k1/pp4pp/4pr2/3p4/8/2q4B/P1P1QPPP/3R1RK1 w - - 0 19', 'Rxd5'))).toBeLessThan(0);
  });
  it('looks for the way of taking that is best for the opponent', () => {
    // The pinned knight again, but now a pawn can take as well.
    expect(find('r2qk2r/ppp2ppp/2n2n2/2bp4/3P1Pb1/1BP2N2/PP4PP/RNBQ1RK1 b kq - 0 8', 'Nxd4')).toMatchObject({ offered: 2, regained: 0, accept: 'c3d4' });
  });
  it('still counts a piece that comes back by a threat and not by a capture', () => {
    // Real game: Rxe6 Qxe6 Bg4 wins the queen, but only with one more quiet move.
    expect(find('2kr3r/pb4pp/1p1bnq2/3p4/5B2/2PP1BP1/P6P/R2QR1K1 w - - 0 21', 'Rxe6')).toMatchObject({ offered: 2, regained: 0, piece: 'rook' });
    // Legal's mate: the queen is left to the bishop.
    expect(find('r2qkbnr/ppp2p1p/2np2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5', 'Nxe5')).toMatchObject({ piece: 'queen', square: 'd1', accept: 'g4d1' });
  });
});
