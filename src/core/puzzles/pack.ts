/**
 * The compact form in which puzzles travel: about 35 bytes each. One file holds puzzles sorted by rating, column by
 * column where that helps compression, then every position with its moves as a string of bits.
 */
import { applyMove, BISHOP, KING, KNIGHT, PAWN, parseFen, QUEEN, rankOf, ROOK, sideOf, makeCode, moveToUci, toFen, typeOf, uciToMove, type Position, type Side } from '../chess/position';
import { THEME_IDS } from './themes';

export interface RatedPuzzle {
  /** The id at Lichess. */
  id: string;
  /** The position before the opponent's move that sets the puzzle up. */
  fen: string;
  /** That move, then the solution, both sides, as UCI. */
  moves: string[];
  rating: number;
  /** How sure the rating is: about two in three solvers place the puzzle within this distance. */
  spread: number;
  themes: string[];
  /** Name of the opening, for puzzles from the first twenty moves. */
  opening: string | null;
}

const FORMAT = 1;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

class BitWriter {
  readonly bytes: number[] = [];
  private free = 0;
  put(value: number, bits: number): void {
    for (let i = bits - 1; i >= 0; i--) {
      if (!this.free) {
        this.bytes.push(0);
        this.free = 8;
      }
      this.free--;
      if ((value >> i) & 1) this.bytes[this.bytes.length - 1] |= 1 << this.free;
    }
  }
  align(): void {
    this.free = 0;
  }
}

class BitReader {
  private left = 0;
  constructor(private readonly bytes: Uint8Array, private at: number) {}
  bit(): number {
    if (!this.left) {
      this.left = 8;
      this.at++;
    }
    this.left--;
    return (this.bytes[this.at - 1] >> this.left) & 1;
  }
  take(bits: number): number {
    let v = 0;
    for (let i = 0; i < bits; i++) v = (v << 1) | this.bit();
    return v;
  }
  align(): void {
    this.left = 0;
  }
}

/** Common pieces get short codes. The colour follows as one more bit. */
const CODES: [type: number, code: number, bits: number][] = [[PAWN, 0b10, 2], [KNIGHT, 0b1100, 4], [BISHOP, 0b1101, 4], [ROOK, 0b1110, 4], [QUEEN, 0b11110, 5], [KING, 0b11111, 5]];
const PROMOS = [QUEEN, ROOK, BISHOP, KNIGHT];

function writePosition(w: BitWriter, p: Position): void {
  for (const code of p.board) {
    if (!code) {
      w.put(0, 1);
      continue;
    }
    const [, bits, n] = CODES[typeOf(code) - 1];
    w.put(bits, n);
    w.put(sideOf(code), 1);
  }
  w.put(p.turn, 1);
  w.put(p.castling ? 1 : 0, 1);
  if (p.castling) w.put(p.castling, 4);
  w.put(p.ep >= 0 ? 1 : 0, 1);
  if (p.ep >= 0) w.put(p.ep & 7, 3);
  w.put(Math.min(255, p.full), 8);
}

function readPosition(r: BitReader): Position {
  const board = new Uint8Array(64);
  for (let sq = 0; sq < 64; sq++) {
    if (!r.bit()) continue;
    const type = !r.bit() ? PAWN : !r.bit() ? (r.bit() ? BISHOP : KNIGHT) : !r.bit() ? ROOK : r.bit() ? KING : QUEEN;
    board[sq] = makeCode(type, r.bit() as Side);
  }
  const turn = r.bit() as Side;
  const castling = r.bit() ? r.take(4) : 0;
  const ep = r.bit() ? r.take(3) + (turn === 0 ? 40 : 16) : -1;
  return { board, turn, castling, ep, half: 0, full: Math.max(1, r.take(8)) };
}

const queens = (p: Position, from: number, to: number): boolean => typeOf(p.board[from]) === PAWN && (rankOf(to) === 0 || rankOf(to) === 7);

export function packPuzzles(list: readonly RatedPuzzle[], openings: readonly string[]): Uint8Array {
  const sorted = [...list].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
  const out: number[] = [72, 80, FORMAT, sorted.length & 255, sorted.length >> 8];
  let last = sorted[0]?.rating ?? 0;
  out.push(last & 255, last >> 8);
  for (const p of sorted) {
    let step = p.rating - last;
    last = p.rating;
    for (; step >= 255; step -= 255) out.push(255);
    out.push(step);
  }
  for (const p of sorted) out.push(Math.min(255, p.spread));
  for (const p of sorted) out.push(p.opening ? openings.indexOf(p.opening) + 1 : 0);
  for (const p of sorted) out.push(p.themes.length);
  for (const p of sorted) out.push(...p.themes.map((t) => THEME_IDS.indexOf(t)).sort((a, b) => a - b));
  for (const p of sorted) {
    const n = [...p.id].reduce((sum, c) => sum * 62 + BASE62.indexOf(c), 0);
    out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24);
  }
  const w = new BitWriter();
  for (const p of sorted) {
    let pos = parseFen(p.fen);
    writePosition(w, pos);
    w.put(p.moves.length, 5);
    for (const uci of p.moves) {
      const m = uciToMove(uci);
      w.put(m.from, 6);
      w.put(m.to, 6);
      if (queens(pos, m.from, m.to)) w.put(PROMOS.indexOf(m.promo), 2);
      pos = applyMove(pos, m);
    }
    w.align();
  }
  const bytes = new Uint8Array(out.length + w.bytes.length);
  bytes.set(out);
  bytes.set(w.bytes, out.length);
  return bytes;
}

export function unpackPuzzles(b: Uint8Array, openings: readonly string[]): RatedPuzzle[] {
  if (b[0] !== 72 || b[1] !== 80 || b[2] !== FORMAT) throw new Error('This is not a puzzle file.');
  const count = b[3] | (b[4] << 8);
  let at = 7;
  let rating = b[5] | (b[6] << 8);
  const ratings = Array.from({ length: count }, () => {
    for (; b[at] === 255; at++) rating += 255;
    return (rating += b[at++]);
  });
  const spreads = b.subarray(at, (at += count));
  const from = b.subarray(at, (at += count));
  const sizes = b.subarray(at, (at += count));
  const themes = Array.from(sizes, (n) => Array.from(b.subarray(at, (at += n)), (t) => THEME_IDS[t]));
  const ids = Array.from({ length: count }, () => {
    let n = (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
    at += 4;
    let id = '';
    for (let i = 0; i < 5; i++) {
      id = BASE62[n % 62] + id;
      n = Math.floor(n / 62);
    }
    return id;
  });
  const r = new BitReader(b, at);
  return ids.map((id, i) => {
    let pos = readPosition(r);
    const fen = toFen(pos);
    const moves: string[] = [];
    for (let n = r.take(5); n > 0; n--) {
      const m = { from: r.take(6), to: r.take(6), promo: 0 };
      if (queens(pos, m.from, m.to)) m.promo = PROMOS[r.take(2)];
      moves.push(moveToUci(m));
      pos = applyMove(pos, m);
    }
    r.align();
    return { id, fen, moves, rating: ratings[i], spread: spreads[i], themes: themes[i], opening: from[i] ? (openings[from[i] - 1] ?? null) : null };
  });
}
