import { Chess } from 'chess.js';
import type { PositionEval, Score } from '../review/types';

/** The result when the game is over in this position (mate, stalemate, bare kings), else null. */
export function terminalScore(fen: string): Score | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { final: chess.turn() === 'w' ? 0 : 1 };
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { final: 0.5 };
  return null;
}

export const terminalEval = (fen: string, score: Score): PositionEval => ({ fen, depth: 0, asked: 99, multipv: 99, lines: [], score });
