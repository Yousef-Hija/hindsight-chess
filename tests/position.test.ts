import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  applyMove, attackersOf, captureValue, exchangeGain, legalMoves, moveToUci, nullMove, parseFen, parseSquare,
  positionKey, START_FEN, toFen, uciToMove, winnablePieces, type Position,
} from '@/core/chess/position';

function perft(pos: Position, depth: number): number {
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  return moves.reduce((n, m) => n + perft(applyMove(pos, m), depth - 1), 0);
}

describe('position', () => {
  it.each([
    ['start', START_FEN, 3, 8902],
    ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
    ['endgame pins', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4, 43238],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3, 9467],
    ['discovered checks', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
  ])('counts legal moves like every other engine: %s', (_name, fen, depth, nodes) => {
    expect(perft(parseFen(fen), depth)).toBe(nodes);
  });

  it('agrees with chess.js on FENs through a full game', () => {
    const chess = new Chess();
    let pos = parseFen(START_FEN);
    const sans = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O d5 exd5 Nxd5 Nxc6 bxc6'.split(' ');
    for (const san of sans) {
      const mv = chess.move(san);
      pos = applyMove(pos, uciToMove(mv.from + mv.to + (mv.promotion ?? '')));
      expect(positionKey(toFen(pos))).toBe(positionKey(chess.fen()));
      expect(legalMoves(pos).map(moveToUci).sort()).toEqual(
        chess.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort(),
      );
    }
  });

  it('ignores an en passant square nobody can use when building keys', () => {
    const a = positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    const b = positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(a).toBe(b);
    expect(positionKey('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3')).toContain('e3');
  });

  it('refuses a null move out of check', () => {
    expect(nullMove(parseFen('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1'))).toBeNull();
    expect(nullMove(parseFen(START_FEN))?.turn).toBe(1);
  });
});

describe('exchange evaluation', () => {
  const at = (fen: string, sq: string) => exchangeGain(parseFen(fen), parseSquare(sq));

  it('wins an undefended piece and leaves a defended one', () => {
    expect(at('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd5')).toBe(3);
    expect(at('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1', 'd5')).toBe(0);
  });

  it('sees through batteries', () => {
    // Two rooks against one defender on d5.
    expect(at('3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', 'd5')).toBe(3);
  });

  it('does not count a pinned defender', () => {
    // The e6 pawn is pinned to the king along the e-file and cannot recapture on d5.
    expect(at('4k3/8/4p3/3n4/8/8/8/3QR1K1 w - - 0 1', 'd5')).toBe(3);
  });

  it('prices a queen for a defended pawn as a loss', () => {
    const pos = parseFen('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1');
    expect(captureValue(pos, uciToMove('d1d5'))).toBe(1 - 9);
  });

  it('counts a capture that promotes', () => {
    const pos = parseFen('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(captureValue(pos, uciToMove('a7b8q'))).toBe(5 + 8);
  });

  it('lists what can be won, largest first', () => {
    const list = winnablePieces(parseFen('4k3/8/8/q7/3n4/8/8/R2R3K w - - 0 1'));
    expect(list.map((p) => p.gain)).toEqual([9, 3]);
  });

  it('finds attackers of both kinds', () => {
    const pos = parseFen('4k3/8/8/3p4/4P3/2N5/8/3RK3 w - - 0 1');
    expect(attackersOf(pos.board, parseSquare('d5'), 0)).toHaveLength(3);
  });
});
