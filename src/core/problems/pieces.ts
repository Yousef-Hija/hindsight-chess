/** Pieces of chess problems: the usual six and seven fairy pieces, as numbers, letters and names. */

export type Color = 0 | 1;

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
export const GRASSHOPPER = 7;
export const NIGHTRIDER = 8;
export const AMAZON = 9;
export const CHANCELLOR = 10;
export const ARCHBISHOP = 11;
export const CAMEL = 12;
export const ZEBRA = 13;

/** Letters in positions, by piece number. Capital letters are White's. */
export const LETTERS = ' pnbrqkghmcalz';
export const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'grasshopper', 'nightrider', 'amazon', 'chancellor', 'archbishop', 'camel', 'zebra'] as const;
/** Black pieces have this bit. */
export const BLACK = 16;

export const kindOf = (code: number): number => code & 15;
export const colorOf = (code: number): Color => (code & BLACK ? 1 : 0);

/** "queen" for "q" or "Q" */
export const pieceName = (letter: string): string => PIECE_NAMES[LETTERS.indexOf(letter.toLowerCase())] ?? '';
