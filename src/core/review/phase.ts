import { PHASE } from '@/config/classification';
import { BISHOP, KING, KNIGHT, parseFen, PAWN, sideOf, typeOf, VALUE, type Position } from '../chess/position';
import type { Phase } from './types';

const HOME_MINORS = [
  [1, KNIGHT], [2, BISHOP], [5, BISHOP], [6, KNIGHT], [57, KNIGHT | 8], [58, BISHOP | 8], [61, BISHOP | 8], [62, KNIGHT | 8],
];

function besidesPawns(p: Position): { value: [number, number]; count: number } {
  const value: [number, number] = [0, 0];
  let count = 0;
  for (const code of p.board) {
    const type = typeOf(code);
    if (!code || type === PAWN || type === KING) continue;
    value[sideOf(code)] += VALUE[type];
    count++;
  }
  return { value, count };
}

/**
 * The phase of each position. The opening ends when most minor pieces are out or several pieces are gone,
 * but not while the game is still in known theory. Phases only move forward.
 */
export function detectPhases(fens: readonly string[], theory: readonly boolean[]): Phase[] {
  const lastTheory = theory.lastIndexOf(true);
  let phase: Phase = 'opening';
  return fens.map((fen, ply) => {
    const p = parseFen(fen);
    const { value, count } = besidesPawns(p);
    if (phase !== 'endgame' && Math.max(...value) <= PHASE.endgameMaterial) phase = 'endgame';
    if (phase === 'opening' && ply > lastTheory) {
      const home = HOME_MINORS.filter(([sq, code]) => p.board[sq] === code).length;
      if (ply >= PHASE.openingMaxPly || 8 - home >= PHASE.developedMinors || 14 - count >= PHASE.tradedPieces) phase = 'middlegame';
    }
    return phase;
  });
}
