import { fileOf, KING, KNIGHT, legalMoves, moveToUci, parseFen, rankOf, START_FEN, toFen, typeOf, type Move, type Position } from '../chess/position';
import { INPUT_PLANES } from './weights';

const HISTORY = 8;
const PER_BOARD = 13;
/** Ranks swap for Black, so the network always sees the board from the mover's side. */
const view = (sq: number, black: boolean): number => (black ? sq ^ 56 : sq);

const placement = (fen: string): string => fen.split(' ').slice(0, 3).join(' ');

/**
 * Lc0's classical 112-plane input. `fens` is the game so far, oldest first, ending with the position to
 * predict. Older positions give the network the last moves, which people respond to.
 */
export function encodePlanes(fens: readonly string[]): Float32Array {
  const planes = new Float32Array(INPUT_PLANES * 64);
  const current = parseFen(fens[fens.length - 1]);
  const black = current.turn === 1;
  const seen = new Map<string, number>();
  const repeats = fens.map((f) => {
    const key = placement(f);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n;
  });
  const startsFromInitial = placement(fens[0]) === placement(START_FEN);
  for (let i = 0; i < HISTORY; i++) {
    const at = fens.length - 1 - i;
    // Lc0 leaves planes empty before the normal start, and repeats the first position of a custom one.
    if (at < 0 && startsFromInitial) break;
    const index = Math.max(0, at);
    const { board } = parseFen(fens[index]);
    const base = i * PER_BOARD * 64;
    for (let sq = 0; sq < 64; sq++) {
      const code = board[sq];
      if (!code) continue;
      const theirs = code >> 3 !== current.turn;
      planes[base + (typeOf(code) - 1 + (theirs ? 6 : 0)) * 64 + view(sq, black)] = 1;
    }
    if (repeats[index] >= 1) planes.fill(1, base + 12 * 64, base + 13 * 64);
  }
  const aux = HISTORY * PER_BOARD;
  const fill = (plane: number, value: number) => planes.fill(value, (aux + plane) * 64, (aux + plane + 1) * 64);
  const c = current.castling;
  const [k, q, theirK, theirQ] = black ? [c & 4, c & 8, c & 1, c & 2] : [c & 1, c & 2, c & 4, c & 8];
  if (q) fill(0, 1);
  if (k) fill(1, 1);
  if (theirQ) fill(2, 1);
  if (theirK) fill(3, 1);
  if (black) fill(4, 1);
  fill(5, current.half);
  fill(7, 1);
  return planes;
}

const KNIGHT_ORDER = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const QUEEN_ORDER = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

/** Index of a move in the 80 x 64 policy output. */
export function policyIndex(pos: Position, m: Move): number {
  const black = pos.turn === 1;
  const from = view(m.from, black);
  let to = view(m.to, black);
  const type = typeOf(pos.board[m.from]);
  // Castling is stored as the king taking its own rook.
  if (type === KING && Math.abs(fileOf(m.to) - fileOf(m.from)) === 2) to = rankOf(from) * 8 + (fileOf(to) > fileOf(from) ? 7 : 0);
  const df = fileOf(to) - fileOf(from);
  const dr = rankOf(to) - rankOf(from);
  if (m.promo && m.promo !== KNIGHT) {
    const kind = { 4: 0, 3: 1, 5: 2 }[m.promo]!; // rook, bishop, queen
    return (64 + (df + 1) * 3 + kind) * 64 + from;
  }
  if (type === KNIGHT) return (56 + KNIGHT_ORDER.findIndex(([f, r]) => f === df && r === dr)) * 64 + from;
  const dir = QUEEN_ORDER.findIndex(([f, r]) => f === Math.sign(df) && r === Math.sign(dr));
  const steps = Math.max(Math.abs(df), Math.abs(dr));
  return (dir * 7 + steps - 1) * 64 + from;
}

export interface MoveProbability {
  uci: string;
  prob: number;
}

/** Probabilities over the legal moves, most likely first. */
export function decodePolicy(logits: Float32Array, fen: string): MoveProbability[] {
  const pos = parseFen(fen);
  const moves = legalMoves(pos);
  const raw = moves.map((m) => logits[policyIndex(pos, m)]);
  const top = Math.max(...raw);
  const exp = raw.map((v) => Math.exp(v - top));
  const sum = exp.reduce((a, b) => a + b, 0);
  return moves.map((m, i) => ({ uci: moveToUci(m), prob: exp[i] / sum })).sort((a, b) => b.prob - a.prob);
}

export const historyOf = (fens: readonly string[], ply: number): string[] => fens.slice(0, ply + 1).map((f) => toFen(parseFen(f)));
