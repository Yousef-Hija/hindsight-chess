/** The lines of the lichess chess-openings dataset (data/openings/*.tsv) as positions. */
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { positionKey, START_FEN } from '@/core/chess/position';

export interface OpeningLine {
  eco: string;
  name: string;
  sans: string[];
  /** Positions from the start on, one more than there are moves. */
  fens: string[];
  keys: string[];
}

export function openingLines(): { lines: OpeningLine[]; mating: string[] } {
  const lines: OpeningLine[] = [];
  const mating: string[] = [];
  for (const letter of 'abcde') {
    const rows = readFileSync(new URL(`../../data/openings/${letter}.tsv`, import.meta.url), 'utf8').trim().split('\n').slice(1);
    for (const row of rows) {
      const [eco, name, pgn] = row.split('\t');
      const chess = new Chess();
      chess.loadPgn(pgn);
      // Lines that end in mate are famous blunders (Fool's Mate and friends), not theory.
      if (chess.isCheckmate()) {
        mating.push(`${eco} ${name}: ${pgn}`);
        continue;
      }
      const moves = chess.history({ verbose: true });
      const fens = [START_FEN, ...moves.map((m) => m.after)];
      lines.push({ eco, name, sans: moves.map((m) => m.san), fens, keys: fens.map(positionKey) });
    }
  }
  return { lines, mating };
}

/** Names one move of the dataset, whatever the order of moves that led to it. */
export const moveKey = (from: string, to: string): string => `${from}>${to}`;
