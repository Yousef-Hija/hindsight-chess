/** What a side threatens: let it move twice and see whether that wins something. */
import { THREAT } from '@/config/classification';
import { applyMove, capturedBy, inCheck, isCastling, materialBalance, nullMove, parseFen, toFen, toSide, uciToMove, winnablePieces } from '../chess/position';
import { playUcis } from '../chess/replay';
import { mateFor } from '../engine/uci';
import type { ColorChar } from '../types';
import type { Score } from './types';

/** Pawns won by the side to move over the first few moves of a line, ignoring captures still being answered. */
export function materialSwing(fen: string, line: readonly string[], plies = 6): number {
  const side = toSide(fen.split(' ')[1] as ColorChar);
  const start = materialBalance(parseFen(fen).board, side);
  const steps = playUcis(fen, line.slice(0, plies)).map((m) => materialBalance(parseFen(m.fen).board, side) - start);
  return steps.length ? Math.min(...steps.slice(-2)) : 0;
}

/**
 * What the best second move in a row would win, when that is a threat in the sense players use the word: a mate, or pawns' worth
 * of material. `fen` is the position with the other side to move, `line` and `score` belong to the side that would move again.
 */
export function threatened(fen: string, line: readonly string[], score: Score): 'mate' | number | null {
  const pos = parseFen(fen);
  const passed = nullMove(pos);
  if (!passed || !line.length) return null;
  if ((mateFor(score, passed.turn === 0 ? 'w' : 'b') ?? 0) > 0) return 'mate';
  const move = uciToMove(line[0]);
  const won = materialSwing(toFen(passed), line);
  if (capturedBy(passed, move) || move.promo || inCheck(applyMove(passed, move))) return won >= THREAT.minMaterial ? won : null;
  // A quiet move has to be after something real, and saving a piece that hangs is not a threat.
  return won >= THREAT.quietMaterial && !isCastling(passed, move) && !winnablePieces(pos, 2).some((w) => w.square === move.from) ? won : null;
}

export const isThreat = (fen: string, line: readonly string[], score: Score): boolean => threatened(fen, line, score) !== null;
