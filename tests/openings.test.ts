// The opening data: every named line is recognised, but only sound ones count as book moves.
import { describe, expect, it } from 'vitest';
import { gameFens } from '@/core/chess/replay';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { nodeBook } from '../scripts/lib/node-data';

const book = nodeBook();
const fens = (moves: string): string[] => gameFens(toRecord(parsePgn(moves)[0], 'pgn'));
/** For each move, whether it is book. */
const theory = (moves: string): boolean[] => fens(moves).slice(1).map((f) => book.lookup(f)?.theory ?? false);

describe('opening book', () => {
  it('has the main lines', () => {
    for (const line of ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'd4 d5 c4 e6 Nc3 Nf6', 'e4 e6 d4 d5 Nc3 Bb4', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'c4 e5 Nc3 Nf6'])
      expect(theory(line).every(Boolean), line).toBe(true);
  });
  it('does not count named moves that just lose something, nor what follows them', () => {
    for (const [line, name] of [['e4 e5 Nf3 Bc5', 'Busch-Gass Gambit'], ['e4 e5 Qh5', 'Wayward Queen Attack'], ['e4 e5 Qf3', 'Napoleon Attack'], ['e4 e5 Nf3 f6', 'Damiano Defense'], ['e4 f6', 'Barnes Defense'], ['e4 d5 Nf3', 'Tennison Gambit'], ['e4 e5 Nf3 Nc6 Nxe5', 'Irish Gambit']]) {
      const judged = theory(line);
      expect(judged.slice(0, -1).every(Boolean), line).toBe(true);
      expect(judged.at(-1), line).toBe(false);
      expect(book.identify(fens(line))?.name).toContain(name);
    }
    expect(theory('e4 e5 Nf3 Bc5 Nxe5 Nc6')).toEqual([true, true, true, false, false, false]);
  });
  it('goes by what Chess.com counts as book where that is known, sound or not', () => {
    for (const line of ['d4 e5', 'e4 b6', 'd4 d5 e4', 'g4', 'e4 d5', 'e4 Nf6', 'e4 e5 f4', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5']) expect(theory(line).every(Boolean), line).toBe(true);
  });
  it('comes back to theory when an odd order of moves reaches a known position', () => {
    expect(theory('e4 a6 d4 e5 Nf3 Nc6').at(-1)).toBe(false);
    expect(theory('Nf3 Nc6 e4 e5 Bb5').at(-1)).toBe(true);
  });
  it('knows nothing about positions off every line', () => {
    expect(book.lookup(fens('a4 h5 a5 h4').at(-1)!)).toBeNull();
  });
});
