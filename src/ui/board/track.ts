/** Gives pieces stable identities between positions, so the board can animate them. */
import { parseFen, PIECE_CHARS, sideOf, squareName, toColor, typeOf } from '@/core/chess/position';

export interface TrackedPiece {
  id: number;
  /** Colour then type, e.g. "wn". */
  code: string;
  square: string;
}

let nextId = 1;

export function piecesOf(fen: string): Map<string, string> {
  const out = new Map<string, string>();
  const { board } = parseFen(fen);
  for (let sq = 0; sq < 64; sq++) if (board[sq]) out.set(squareName(sq), toColor(sideOf(board[sq])) + PIECE_CHARS[typeOf(board[sq])]);
  return out;
}

const distance = (a: string, b: string): number =>
  Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1));

export function trackPieces(prev: TrackedPiece[], fen: string): { next: TrackedPiece[]; gone: TrackedPiece[] } {
  const want = piecesOf(fen);
  const next: TrackedPiece[] = [];
  let loose: TrackedPiece[] = [];
  for (const p of prev) {
    if (want.get(p.square) === p.code) {
      next.push(p);
      want.delete(p.square);
    } else loose.push(p);
  }
  const take = (match: (p: TrackedPiece) => boolean, square: string): TrackedPiece | undefined => {
    const options = loose.filter(match).sort((a, b) => distance(a.square, square) - distance(b.square, square));
    if (options[0]) loose = loose.filter((p) => p !== options[0]);
    return options[0];
  };
  for (const [square, code] of want) {
    let from = take((p) => p.code === code, square);
    // A pawn that promoted (or a promotion being taken back) keeps its identity.
    from ??= take((p) => p.code[0] === code[0] && (p.code[1] === 'p') !== (code[1] === 'p') && distance(p.square, square) <= 2 && /[18]$/.test(square + p.square), square);
    next.push({ id: from?.id ?? nextId++, code, square });
  }
  return { next: next.sort((a, b) => a.id - b.id), gone: loose };
}
