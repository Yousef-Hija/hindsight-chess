/** What a board has to know about the game that is played on it. Problems bring their own rules, everything else uses the usual ones. */
import { Chess } from 'chess.js';
import { moveWords, positionWords, readMove, type TypedMove } from '@/core/chess/words';

export interface Target {
  capture: boolean;
  /** What a pawn can become here, by letter. */
  promo?: readonly string[];
}
/** Legal moves by the square a piece leaves, then the one it goes to. */
export type Targets = Map<string, Map<string, Target>>;

export interface BoardRules {
  /** Squares each way. */
  size: number;
  moves(fen: string): Targets;
  /** Square of the king in check, if there is one. */
  checked(fen: string): string | null;
  /** The position and the move that led to it, for screen readers. */
  words(fen: string): string;
  moveWords(fen: string, move: { from: string; to: string }): string;
  /** A typed move. */
  read(fen: string, text: string): TypedMove;
  /** Every move has to cross a line of the grid. */
  grid?: boolean;
  /** The left and the right edge touch. */
  joined?: boolean;
}

export function addTarget(all: Targets, from: string, to: string, capture: boolean, promo?: string): void {
  const own = all.get(from) ?? new Map<string, Target>();
  all.set(from, own);
  const known = own.get(to);
  if (known?.promo && promo) own.set(to, { ...known, promo: [...known.promo, promo] });
  else own.set(to, { capture, ...(promo ? { promo: [promo] } : {}) });
}

export const USUAL: BoardRules = {
  size: 8,
  moves(fen) {
    const all: Targets = new Map();
    for (const m of new Chess(fen).moves({ verbose: true })) addTarget(all, m.from, m.to, Boolean(m.captured), m.promotion);
    return all;
  },
  checked(fen) {
    const chess = new Chess(fen, { skipValidation: true });
    return chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
  },
  words: positionWords,
  moveWords,
  read: readMove,
};
