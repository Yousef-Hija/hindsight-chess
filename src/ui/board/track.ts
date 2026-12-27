/** Gives pieces stable identities between positions, so the board can animate them. */
export interface TrackedPiece {
  id: number;
  /** Colour then type, e.g. "wn". */
  code: string;
  square: string;
}

let nextId = 1;

/** Squares each way on the board of a position. */
export const sizeOf = (fen: string): number => fen.split(' ', 1)[0].split('/').length;

/** Pieces by square, in the order of the squares. Reads boards of other sizes and fairy pieces too. */
export function piecesOf(fen: string): Map<string, string> {
  const out = new Map<string, string>();
  const rows = fen.trim().split(' ', 1)[0].split('/').reverse();
  rows.forEach((row, rank) => {
    let file = 0;
    for (const c of row) {
      if (c >= '1' && c <= '9') file += Number(c);
      else out.set(String.fromCharCode(97 + file++) + (rank + 1), (c < 'a' ? 'w' : 'b') + c.toLowerCase());
    }
  });
  return out;
}

const distance = (a: string, b: string): number =>
  Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1));

export function trackPieces(prev: TrackedPiece[], fen: string): { next: TrackedPiece[]; gone: TrackedPiece[] } {
  const want = piecesOf(fen);
  const edges = `1${sizeOf(fen)}`;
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
    from ??= take((p) => p.code[0] === code[0] && (p.code[1] === 'p') !== (code[1] === 'p') && distance(p.square, square) <= 2 && edges.includes(square[1]), square);
    next.push({ id: from?.id ?? nextId++, code, square });
  }
  return { next: next.sort((a, b) => a.id - b.id), gone: loose };
}
