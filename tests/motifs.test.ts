import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { parseFen, uciToMove, type Move, type Position } from '@/core/chess/position';
import {
  findDiscovered, findFork, findHanging, findOverloaded, findPin, findSkewer, findTrapped, isBackRankMate, kingWeakening, quietPurpose, structureChange,
} from '@/core/coach/motifs';

const move = (fen: string, san: string): [Position, Move] => {
  const m = new Chess(fen).move(san);
  return [parseFen(fen), uciToMove(m.from + m.to + (m.promotion ?? ''))];
};
const uciLine = (fen: string, sans: string): string[] => {
  const c = new Chess(fen);
  return sans.split(' ').map((s) => { const m = c.move(s); return m.from + m.to + (m.promotion ?? ''); });
};

describe('fork', () => {
  it('sees a knight fork king and rook', () => {
    const f = findFork(...move('r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1', 'Nxc7+'));
    expect(f).toMatchObject({ kind: 'fork', check: true, by: { piece: 'knight', square: 'c7' }, targets: [{ piece: 'king', square: 'e8' }, { piece: 'rook', square: 'a8' }] });
  });
  it('sees a pawn fork two pieces', () => {
    const f = findFork(...move('r1bqk2r/ppp2ppp/2nb1n2/8/3PP3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 1', 'e5'));
    expect(f).toMatchObject({ by: { piece: 'pawn', square: 'e5' } });
    expect(f!.targets.map((t) => t.square).sort()).toEqual(['d6', 'f6']);
  });
  it('sees a queen attack two loose pieces', () => {
    const f = findFork(...move('6k1/5ppp/8/n6b/8/8/5PPP/3Q2K1 w - - 0 1', 'Qd5'));
    expect(f!.targets.map((t) => t.square).sort()).toEqual(['a5', 'h5']);
  });
  it('is not a fork when the forker can be taken', () => {
    expect(findFork(...move('r3k2r/ppp2ppp/1b6/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1', 'Nxc7+'))).toBeNull();
  });
  it('is not a fork when the targets are protected and worth less', () => {
    // The queen attacks two guarded pawns.
    expect(findFork(...move('6k1/1p3ppp/p1p5/8/8/8/5PPP/3Q2K1 w - - 0 1', 'Qd6'))).toBeNull();
  });
});

describe('pin and skewer', () => {
  it('sees a knight pinned to the king', () => {
    expect(findPin(...move('rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/2N5/PPP2PPP/R1BQKBNR b KQkq - 0 1', 'Bb4'))).toMatchObject({
      kind: 'pin', check: true, by: { piece: 'bishop', square: 'b4' }, targets: [{ piece: 'knight', square: 'c3' }, { piece: 'king', square: 'e1' }],
    });
  });
  it('sees a knight pinned to the queen', () => {
    expect(findPin(...move('rnbqkb1r/ppp2ppp/3p1n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 1', 'Bg5'))).toMatchObject({ check: false, targets: [{ piece: 'knight' }, { piece: 'queen' }] });
  });
  it('needs the pinning piece to be safe', () => {
    expect(findPin(...move('rnbqkb1r/ppp2pp1/3p1n1p/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 1', 'Bg5'))).toBeNull();
  });
  it('sees a king skewered to a rook', () => {
    expect(findSkewer(...move('r7/8/2k5/8/8/8/6PP/3B2K1 w - - 0 1', 'Bf3+'))).toMatchObject({ kind: 'skewer', targets: [{ piece: 'king', square: 'c6' }, { piece: 'rook', square: 'a8' }], check: true });
  });
  it('does not call it news when the line was there already', () => {
    expect(findPin(...move('rnbqkb1r/ppp2ppp/3p1n2/4p1B1/3PP3/5N2/PPP2PPP/RN1QKB1R w KQkq - 0 1', 'Bh4'))).toBeNull();
  });
});

describe('discovered attack', () => {
  it('sees the queen uncovered', () => {
    // The bishop leaves d3 with check and the queen on d1 looks at the queen on d4.
    const d = findDiscovered(...move('rnb1kb1r/ppp2ppp/5n2/8/3q4/3B4/PPP2PPP/RNBQK2R w KQkq - 0 1', 'Bb5+'));
    expect(d).toMatchObject({ kind: 'discovered', by: { piece: 'queen', square: 'd1' }, targets: [{ piece: 'queen', square: 'd4' }], check: false });
  });
  it('sees a discovered check', () => {
    const d = findDiscovered(...move('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1', 'Nd6+'));
    expect(d).toMatchObject({ check: true, by: { piece: 'rook', square: 'e1' } });
  });
  it('ignores the piece that moved', () => {
    expect(findDiscovered(...move('4k2r/8/8/8/4N3/8/8/6K1 w - - 0 1', 'Ng5'))).toBeNull();
  });
});

describe('back rank, trapped and hanging', () => {
  it('sees a back rank mate', () => {
    expect(isBackRankMate(...move('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'Ra8#'))).toMatchObject({ kind: 'backRank', by: { square: 'a8' } });
  });
  it('is not a back rank mate in the open', () => {
    expect(isBackRankMate(...move('7k/8/5K2/8/8/8/8/6R1 w - - 0 1', 'Kf7'))).toBeNull();
    expect(isBackRankMate(...move('7k/R7/6K1/8/8/8/8/8 w - - 0 1', 'Ra8#'))).toBeNull();
  });
  it('sees a bishop shut in', () => {
    // The greedy bishop on a7, shut in by b6 with the rook coming for it. Taking on b6 gets only a pawn back.
    const p = parseFen('r5k1/B1p2ppp/1p6/8/8/8/5PPP/6K1 w - - 0 1');
    const t = findTrapped(p);
    expect(t).toMatchObject({ kind: 'trapped', targets: [{ piece: 'bishop', square: 'a7' }] });
  });
  it('is not trapped with a way out', () => {
    expect(findTrapped(parseFen('6k1/B1r2ppp/8/8/8/8/5PPP/6K1 w - - 0 1'))).toBeNull();
  });
  it('tells a loose piece from a badly guarded one', () => {
    expect(findHanging(parseFen('6k1/5ppp/8/3n4/8/2N5/5PPP/6K1 w - - 0 1'))).toMatchObject({ loose: true, targets: [{ piece: 'knight', square: 'd5' }] });
    expect(findHanging(parseFen('3r2k1/5ppp/8/3q4/8/2N5/5PPP/6K1 w - - 0 1'))).toMatchObject({ loose: false, by: { piece: 'knight', square: 'c3' }, targets: [{ piece: 'queen' }] });
    expect(findHanging(parseFen('3r2k1/5ppp/8/3n4/8/2N5/5PPP/6K1 w - - 0 1'))).toBeNull();
  });
});

describe('overloaded defender', () => {
  it('sees one piece guarding two', () => {
    // The queen on d8 guards the rook on d1's target d5 and the bishop on g5's target e7.
    const fen = '3qr1k1/4bppp/8/3n4/8/8/4RPPP/3RQ1K1 w - - 0 1';
    const line = uciLine(fen, 'Rxd5 Qxd5 Rxe7');
    expect(findOverloaded(parseFen(fen), line)).toMatchObject({ kind: 'overloaded', by: { piece: 'queen', square: 'd8' }, targets: [{ square: 'd5' }, { square: 'e7' }] });
  });
  it('sees a guard removed', () => {
    // The knight on f6 is all that holds the bishop on d5... once it is gone the bishop falls.
    const fen = '6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1';
    const line = uciLine(fen, 'Bxf6 gxf6 Rxd5');
    expect(findOverloaded(parseFen(fen), line)).toMatchObject({ kind: 'removedGuard', by: { piece: 'knight', square: 'f6' }, targets: [{ piece: 'bishop', square: 'd5' }] });
  });
  it('is quiet about plain trades', () => {
    const fen = '3r2k1/5ppp/8/3n4/8/2N5/5PPP/3R2K1 w - - 0 1';
    expect(findOverloaded(parseFen(fen), uciLine(fen, 'Nxd5 Kf8 h3'))).toBeNull();
  });
});

describe('pawns, kings and quiet moves', () => {
  it('sees a passed pawn appear', () => {
    expect(structureChange(...move('6k1/5ppp/8/2pP4/8/8/5PPP/6K1 w - - 0 1', 'd6'))).toBeNull(); // passed already
    expect(structureChange(...move('6k1/5ppp/4p3/3P4/8/8/5PPP/6K1 w - - 0 1', 'd6'))).toMatchObject({ kind: 'passed', square: 'd6' });
  });
  it('sees doubled and isolated pawns', () => {
    expect(structureChange(...move('rnbqkbnr/pp1ppppp/8/8/8/1p6/P1PPPPPP/RNBQKBNR w KQkq - 0 1', 'cxb3'))).toBeNull();
    expect(structureChange(...move('6k1/ppp2ppp/2p5/8/3n4/4P3/PP3PPP/6K1 w - - 0 1', 'exd4'))).toMatchObject({ kind: 'isolated', file: 'd', whose: 'own' });
  });
  it('sees the king weakened, but not in an endgame', () => {
    const middle = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 1';
    expect(kingWeakening(...move(middle, 'g3'))).toBe('shield');
    expect(kingWeakening(...move(middle, 'a3'))).toBeNull();
    expect(kingWeakening(...move('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1', 'Ke2'))).toBe('castling');
    expect(kingWeakening(...move('6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', 'g4'))).toBeNull();
  });
  it('names the point of quiet moves', () => {
    const open = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
    expect(quietPurpose(...move(open, 'Nf3'), 'opening')).toEqual({ kind: 'develops', piece: 'knight' });
    expect(quietPurpose(...move(open, 'd4'), 'opening')).toEqual({ kind: 'centre' });
    expect(quietPurpose(...move('r3k2r/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQkq - 0 1', 'O-O'), 'middlegame')).toEqual({ kind: 'castles' });
    expect(quietPurpose(...move('6k1/ppp2ppp/8/8/8/8/PPP2PPP/R5K1 w - - 0 1', 'Rd1'), 'endgame')).toEqual({ kind: 'openFile', file: 'd', half: false });
    expect(quietPurpose(...move('6k1/pp3p1p/2p3p1/8/4PN2/8/PP3PPP/6K1 w - - 0 1', 'Kf1'), 'endgame')).toBeNull();
    expect(quietPurpose(...move('6k1/pp3ppp/8/8/4P3/2N5/PP3PPP/6K1 w - - 0 1', 'Nd5'), 'middlegame')).toEqual({ kind: 'outpost', piece: 'knight', square: 'd5' });
  });
});
