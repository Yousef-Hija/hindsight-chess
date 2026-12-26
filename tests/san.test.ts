import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '@/core/samples';
import { parsePgn, readPgn } from '@/core/pgn/parse';
import { legalMoves, moveToUci, parseFen, toFen } from '@/core/chess/position';
import { moveFor, quickLine, sanFor } from '@/core/chess/san';

const FENS = [
  'r3k2r/pPppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', // castling, promotions
  'rnbqkbnr/pp1ppppp/8/2pP4/8/8/PPP1PPPP/RNBQKBNR w KQkq c6 0 3', // en passant
  'k7/8/8/3R1R2/8/8/8/R6K w - - 0 1', // two rooks on a rank
  '7k/8/8/8/1Q5Q/8/8/1Q4K1 w - - 0 1', // three queens, some need the full square
  '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', // mate
  '4k3/8/8/8/1b6/2N3N1/8/4K3 w - - 0 1', // a pinned twin needs no telling apart
  '3k4/P7/8/8/8/8/8/3K4 w - - 0 1',
];

describe('quick notation', () => {
  it('writes every legal move like chess.js does', () => {
    for (const fen of FENS) {
      const chess = new Chess(fen);
      const want = new Map(chess.moves({ verbose: true }).map((m) => [m.from + m.to + (m.promotion ?? ''), m.san]));
      const pos = parseFen(fen);
      const got = new Map(legalMoves(pos).map((m) => [moveToUci(m), sanFor(pos, m)]));
      expect(got).toEqual(want);
    }
  });
  it('reads every move that it writes', () => {
    for (const fen of FENS) {
      const pos = parseFen(fen);
      for (const m of legalMoves(pos)) expect(moveFor(pos, sanFor(pos, m).replace(/[+#]$/, ''))).toEqual(m);
    }
  });
  it('reads nothing into a move that is not legal or not clear', () => {
    const read = (fen: string, san: string) => { const m = moveFor(parseFen(fen), san); return m && moveToUci(m); };
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect([read(start, 'Ng1f3'), read(start, 'Nf3'), read(start, 'Ngf3')]).toEqual(['g1f3', 'g1f3', 'g1f3']);
    expect(['O-O', 'e5', 'Ke2', 'Nd2', 'exd3', 'Nbf3', 'g1f3', 'rubbish', ''].map((san) => read(start, san))).toEqual(Array(9).fill(null));
    // Two rooks can go there. The pawn has to become something.
    expect(read('k7/8/8/3R1R2/8/8/8/R6K w - - 0 1', 'Re5')).toBeNull();
    expect([read('3k4/P7/8/8/8/8/8/3K4 w - - 0 1', 'a8'), read('3k4/P7/8/8/8/8/8/3K4 w - - 0 1', 'a8N')]).toEqual([null, 'a7a8n']);
    // The bishop on b4 pins the knight on c3.
    expect(read('4k3/8/8/8/1b6/2N3N1/8/4K3 w - - 0 1', 'Ne4')).toBe('g3e4');
  });
  it('leaves loose notation to chess.js', () => {
    const [game] = parsePgn('1. e2e4 e7-e5 2. Ng1-f3 Nb8c6 3. Bf1-b5 a6 4. Bb5xc6 d7xc6 5. 0-0 Nf6 *');
    expect(game.problem).toBeUndefined();
    expect(game.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O', 'Nf6']);
    expect(parsePgn('1. e4 e5 2. Ke3 *')[0]).toMatchObject({ problem: '"Ke3" is not a legal move at move 2. Moves after it were left out.', moves: [{ san: 'e4' }, { san: 'e5' }] });
  });
  it('reads long files in steps', async () => {
    const many = Array.from({ length: 300 }, (_, i) => `[White "Player ${i}"]\n\n${SAMPLES[0].pgn.split('\n\n')[1]}`).join('\n\n');
    const seen: number[] = [];
    const games = await readPgn(many, (done, total) => { seen.push(done); expect(total).toBe(300); });
    expect(games).toEqual(parsePgn(many));
    expect(games).toHaveLength(300);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
  it('replays whole games', () => {
    for (const s of SAMPLES) {
      const game = parsePgn(s.pgn)[0];
      const played = quickLine(game.initialFen, game.moves.map((m) => m.uci));
      expect(played.map((m) => m.san)).toEqual(game.moves.map((m) => m.san));
      const chess = new Chess(game.initialFen);
      for (const m of game.moves) chess.move(m.san);
      expect(toFen(played.at(-1)!.pos).split(' ').slice(0, 3)).toEqual(chess.fen().split(' ').slice(0, 3));
    }
  });
  it('stops when a move can not be made', () => {
    expect(quickLine('4k3/8/8/8/8/8/8/4K2R w K - 0 1', ['e1g1', 'a8a7']).map((m) => m.san)).toEqual(['O-O']);
    // The king may not step in front of the rook.
    expect(quickLine('4k3/8/8/8/8/8/8/3RK3 w - - 0 1', ['e1e2', 'e8d8']).map((m) => m.san)).toEqual(['Ke2']);
  });
});
