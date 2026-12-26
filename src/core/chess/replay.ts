import { Chess } from 'chess.js';
import type { GameRecord } from '../types';

export interface PlayedMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  /** Position after the move. */
  fen: string;
}

/** Positions before move 0, 1, ... n of a game. */
export function gameFens(game: Pick<GameRecord, 'initialFen' | 'moves'>): string[] {
  const chess = new Chess(game.initialFen);
  const fens = [chess.fen()];
  for (const m of game.moves) {
    chess.move(m.san);
    fens.push(chess.fen());
  }
  return fens;
}

/** Plays UCI moves from a position. Stops quietly at the first illegal one. */
export function playUcis(fen: string, ucis: readonly string[]): PlayedMove[] {
  const chess = new Chess(fen);
  const out: PlayedMove[] = [];
  for (const uci of ucis) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push({ san: m.san, uci: m.from + m.to + (m.promotion ?? ''), from: m.from, to: m.to, color: m.color, fen: chess.fen() });
    } catch {
      break;
    }
  }
  return out;
}

export const sanOf = (fen: string, uci: string): string => playUcis(fen, [uci])[0]?.san ?? uci;

/** "12." or "12..." for the move made from `fen`. */
export function moveNumber(fen: string): string {
  const parts = fen.split(' ');
  return `${parts[5] ?? 1}${parts[1] === 'w' ? '.' : '...'}`;
}

/** A line as numbered text: "12. Nf3 e5 13. d4". */
export function lineText(fen: string, sans: readonly string[]): string {
  let full = Number(fen.split(' ')[5] ?? 1);
  let white = fen.split(' ')[1] === 'w';
  return sans
    .map((san, i) => {
      const text = white ? `${full}. ${san}` : i === 0 ? `${full}... ${san}` : san;
      if (!white) full++;
      white = !white;
      return text;
    })
    .join(' ');
}
