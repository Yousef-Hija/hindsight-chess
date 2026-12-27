/** Proportions of a board, shared by the page and the pictures. */
import type { LabelId } from '@/config/labels';
import type { BadgeRule, PieceSize } from '@/store/settings';

/** How far a piece fills its square, against its usual size. */
export const PIECE_SCALE: Record<PieceSize, number> = { small: 0.86, normal: 1, large: 1.1 };

/** The part of a piece's 100 x 100 box that is laid over the square. */
export function pieceView(size: PieceSize): string {
  const side = 100 / PIECE_SCALE[size];
  const start = (100 - side) / 2;
  return `${start} ${start} ${side} ${side}`;
}

/** Width of a badge as a share of the board, and where its middle sits in the square of the move. */
export const BADGE = { size: 0.05, x: 0.93, y: 0.07 };

/** The left or upper edge of a badge, from 0 to 1. It may stick out a little, clear of what surrounds the board. */
export const badgeEdge = (square: number, middle: number, size: number, squares = 8): number =>
  Math.max(-0.002, Math.min(1.002 - size, (square + middle) / squares - size / 2));

/** Labels of moves where nothing special happened. */
const EVERYDAY: ReadonlySet<LabelId> = new Set(['best', 'excellent', 'good', 'book', 'forced']);
export const showsBadge = (rule: BadgeRule, label: LabelId): boolean => rule === 'all' || (rule === 'key' && !EVERYDAY.has(label));

/** The king's square in check. */
export const CHECK = 'rgb(235 97 80 / 0.8)';
