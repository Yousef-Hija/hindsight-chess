/** Why a king and a pawn win against a king, or why they don't. */
import { applyMove, fileOf, inCheck, KING_TARGETS, kingSquare, legalMoves, makeCode, PAWN, rankOf, squareName, type Position } from '@/core/chess/position';
import type { Random } from './play';
import { mateIn } from './tables';

const distance = (a: number, b: number): number => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

/** The squares from which the white king leads its pawn home, whoever is to move. An edge pawn has them next to the corner. */
export function keySquares(pawn: number): number[] {
  const [f, r] = [fileOf(pawn), rankOf(pawn)];
  if (f === 0 || f === 7) return [6, 7].map((rank) => rank * 8 + (f === 0 ? 1 : 6));
  const ranks = r < 4 ? [r + 2] : r < 6 ? [r + 1, r + 2] : [7];
  const files = r < 6 ? [f - 1, f, f + 1] : [f - 1, f + 1];
  return ranks.flatMap((rank) => files.map((file) => rank * 8 + file)).concat(r === 6 ? [f - 1, f + 1].map((file) => 48 + file) : []);
}

/** The pawn queens without any help: White only pushes it, and the black king comes too late. */
function runsHome(pos: Position): boolean {
  const pawn = pos.board.indexOf(makeCode(PAWN, 0));
  if (pawn < 0) return false;
  if (pos.turn === 1) {
    const moves = legalMoves(pos);
    return moves.length > 0 && moves.every((m) => runsHome(applyMove(pos, m)));
  }
  const push = legalMoves(pos).filter((m) => m.from === pawn && fileOf(m.to) === fileOf(pawn) && (!m.promo || m.promo === 5));
  return push.some((m) => {
    const next = applyMove(pos, m);
    return m.promo ? mateIn(next) !== null : runsHome(next);
  });
}

let falls: Uint8Array | null = null;
const place = (w: number, k: number, p: number, turn: number): number => ((w * 64 + k) * 64 + p) * 2 + turn;

/** Every position in which Black wins the pawn by force, found backwards from the positions where it can be taken. */
function fallTable(): Uint8Array {
  if (falls) return falls;
  const t = new Uint8Array(64 * 64 * 64 * 2);
  const guards = (p: number, sq: number): boolean => rankOf(sq) === rankOf(p) + 1 && Math.abs(fileOf(sq) - fileOf(p)) === 1;
  for (let more = true; more; ) {
    more = false;
    for (let w = 0; w < 64; w++) {
      for (let k = 0; k < 64; k++) {
        if (distance(w, k) < 2) continue;
        for (let p = 8; p < 56; p++) {
          if (p === w || p === k) continue;
          const black = place(w, k, p, 1);
          if (!t[black] && KING_TARGETS[k].some((to) => distance(to, w) > 1 && (to === p || (!guards(p, to) && t[place(w, to, p, 0)])))) t[black] = 1, more = true;
          const white = black - 1;
          if (t[white] || guards(p, k)) continue;
          let any = false;
          let lost = true;
          for (const to of KING_TARGETS[w]) if (to !== p && distance(to, k) > 1) { any = true; lost &&= t[place(to, k, p, 1)] === 1; }
          const free = (sq: number): boolean => sq !== w && sq !== k;
          if (free(p + 8)) {
            any = true;
            // A new queen that is taken at once was only a pawn.
            lost &&= p >= 48 ? distance(k, p + 8) === 1 && distance(w, p + 8) > 1 : t[place(w, k, p + 8, 1)] === 1;
            if (p < 16 && free(p + 16)) lost &&= t[place(w, k, p + 16, 1)] === 1;
          }
          if (any && lost) t[white] = 1, more = true;
        }
      }
    }
  }
  return (falls = t);
}

/** One or two sentences on the result of a position with a white pawn. */
export function whyResult(pos: Position): string {
  const pawn = pos.board.indexOf(makeCode(PAWN, 0));
  const [w, k] = [kingSquare(pos.board, 0), kingSquare(pos.board, 1)];
  const edge = fileOf(pawn) === 0 || fileOf(pawn) === 7;
  const keys = keySquares(pawn);
  const win = mateIn(pos) !== null;
  const facing = fileOf(w) === fileOf(k) && Math.abs(rankOf(w) - rankOf(k)) === 2;
  if (win) {
    if (runsHome(pos)) return 'The pawn runs, and the black king comes too late.';
    if (keys.includes(w) && edge) return 'The white king keeps the black one out of the corner, and nothing else could stop the pawn.';
    if (keys.includes(w)) return `The white king stands on ${squareName(w)}, one of the key squares. From there it leads the pawn home, whoever is to move.`;
    if (pos.turn === 0) {
      const step = legalMoves(pos).find((m) => m.from === w && keys.includes(m.to) && mateIn(applyMove(pos, m)) !== null);
      if (step && !edge) return `The white king gets to ${squareName(step.to)}, one of the key squares. From there it leads the pawn home.`;
    }
    if (facing && rankOf(w) < rankOf(k) && pos.turn === 1) return 'White has the opposition: the kings face each other and Black has to move. The black king must step aside.';
    if (facing && rankOf(w) < rankOf(k) && legalMoves(pos).some((m) => m.from === pawn && mateIn(applyMove(pos, m)) !== null)) return 'White gives the move away with the pawn. Then the kings face each other, and Black has to step aside.';
    return edge ? 'The white king gets to the corner first and keeps the black king out of it.' : 'The white king comes in front of its pawn in time and wins the fight for the key squares.';
  }
  const taken = pos.turn === 1 && legalMoves(pos).some((m) => m.to === pawn);
  if (taken) return 'Black simply takes the pawn.';
  if (fallTable()[place(w, k, pawn, pos.turn)]) return 'The black king reaches the pawn, and the white king comes too late to guard it.';
  if (edge) return 'A pawn at the edge is not enough here: the black king holds the corner, or shuts the white king in.';
  if (facing && rankOf(w) < rankOf(k) && pos.turn === 0) return 'Black has the opposition: the kings face each other and White has to move. The white king can\'t get past.';
  return 'The black king stays in front of the pawn and answers every step. The white king never gets to a key square, and in the end it is stalemate.';
}

/** A position for the question "win or draw?": half of them wins, and each one close to the line between the two. */
export function quizPosition(rnd: Random): Position {
  const want = rnd() < 0.5;
  for (;;) {
    const board = new Uint8Array(64);
    const [w, k, p] = [Math.floor(rnd() * 64), Math.floor(rnd() * 64), 8 + Math.floor(rnd() * 40)];
    if (w === k || w === p || k === p || distance(w, k) < 2) continue;
    board[w] = makeCode(6, 0);
    board[k] = makeCode(6, 1);
    board[p] = makeCode(PAWN, 0);
    const pos: Position = { board, turn: rnd() < 0.5 ? 0 : 1, castling: 0, ep: -1, half: 0, full: 1 };
    if (inCheck(pos, pos.turn ? 0 : 1) || (mateIn(pos) !== null) !== want) continue;
    const moves = legalMoves(pos);
    if (!moves.length || moves.some((m) => m.to === p)) continue;
    // With the other side to move the result would be another one, or only one move keeps it.
    const flipped: Position = { ...pos, turn: pos.turn ? 0 : 1 };
    const turns = !inCheck(flipped, flipped.turn ? 0 : 1) && legalMoves(flipped).length > 0 && (mateIn(flipped) !== null) !== want;
    const mover = want === (pos.turn === 0);
    const single = mover && moves.filter((m) => (mateIn(applyMove(pos, m)) !== null) === want).length === 1;
    if (turns || single) return pos;
  }
}
