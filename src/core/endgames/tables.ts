/**
 * Exact results of small endings: how many moves White needs to mate, with best play on both sides. Worked out backwards from
 * every mate, for a white king with one or two pieces against a black king that may have one piece of its own.
 */
import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK, sideOf, typeOf, type Position } from '@/core/chess/position';

/** White's men, then Black's, without the kings: "BN" for bishop and knight, "Q r" for a queen against a rook. */
export const MATERIALS = ['Q', 'R', 'P', 'RR', 'QR', 'BB', 'BN', 'Q r', 'R b', 'R n'] as const;
export type Material = (typeof MATERIALS)[number];

const KIND: Record<string, number> = { P: PAWN, N: KNIGHT, B: BISHOP, R: ROOK, Q: QUEEN };

// ---- the board, seen once for all ----------------------------------------------------------------------------------

const file = (sq: number): number => sq & 7;
const rank = (sq: number): number => sq >> 3;

/** Squares from square to square: `REACH[kind][from * 64 + to]` says whether the piece could go there on an empty board. */
const REACH: Uint8Array[] = Array.from({ length: 7 }, () => new Uint8Array(4096));
/** Squares in between, as two halves of 32 bits. */
const LOW = new Int32Array(4096);
const HIGH = new Int32Array(4096);
/** The bit of a square in each half. Square 64 stands for no man at all. */
const NONE = 64;
const LOW_BIT = Int32Array.from({ length: 65 }, (_, sq) => (sq < 32 ? 1 << sq : 0));
const HIGH_BIT = Int32Array.from({ length: 65 }, (_, sq) => (sq > 31 && sq < 64 ? 1 << (sq - 32) : 0));

for (let a = 0; a < 64; a++) {
  for (let b = 0; b < 64; b++) {
    if (a === b) continue;
    const [dx, dy] = [file(b) - file(a), rank(b) - rank(a)];
    const [ax, ay] = [Math.abs(dx), Math.abs(dy)];
    const at = a * 64 + b;
    if (ax <= 1 && ay <= 1) REACH[KING][at] = 1;
    if (ax * ay === 2) REACH[KNIGHT][at] = 1;
    if (ax === ay) REACH[BISHOP][at] = REACH[QUEEN][at] = 1;
    if (!ax || !ay) REACH[ROOK][at] = REACH[QUEEN][at] = 1;
    if (dy === 1 && ax === 1) REACH[PAWN][at] = 1;
    if (ax === ay || !ax || !ay) {
      const step = Math.sign(dx) + 8 * Math.sign(dy);
      for (let s = a + step; s !== b; s += step) {
        LOW[at] |= LOW_BIT[s];
        HIGH[at] |= HIGH_BIT[s];
      }
    }
  }
}
/** Where a piece goes on an empty board, ray by ray. A leaper's rays have one square. */
const RAYS: number[][][][] = REACH.map((reach, kind) => Array.from({ length: 64 }, (_, a) => {
  const all: number[][] = [];
  if (kind === PAWN) return all;
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
    const ray: number[] = [];
    for (let [x, y] = [file(a) + dx, rank(a) + dy]; x >= 0 && x < 8 && y >= 0 && y < 8 && reach[a * 64 + y * 8 + x]; x += dx, y += dy) ray.push(y * 8 + x);
    if (ray.length) all.push(ray);
  }
  return all;
}));
const KING_TO: number[][] = RAYS[KING].map((rays) => rays.flat());

/** The eight ways to turn and mirror the board. The first two keep pawns on their way. */
const TURN = new Uint8Array(8 * 64);
for (let sq = 0; sq < 64; sq++) {
  const [x, y] = [file(sq), rank(sq)];
  [[x, y], [7 - x, y], [x, 7 - y], [7 - x, 7 - y], [y, x], [7 - y, x], [y, 7 - x], [7 - y, 7 - x]].forEach(([a, b], t) => (TURN[t * 64 + sq] = b * 8 + a));
}
/** Above the long diagonal from a1 (1), on it (0) or below it (-1). */
const SIDE = Int8Array.from({ length: 64 }, (_, sq) => Math.sign(rank(sq) - file(sq)));
const FLIP = 4;

/** Every pair of kings, turned to one that stands for all its mirror images: its number, and which way it was turned. */
function pairs(pawns: boolean): { count: number; number: Int16Array; turn: Uint8Array; kings: [number, number][]; open: Uint8Array } {
  const number = new Int16Array(4096).fill(-1);
  const turn = new Uint8Array(4096);
  /** Both kings on the diagonal: the other men decide which of two images counts. */
  const open = new Uint8Array(4096);
  const kings: [number, number][] = [];
  const known = new Map<number, number>();
  for (let w = 0; w < 64; w++) {
    for (let b = 0; b < 64; b++) {
      if (w === b || REACH[KING][w * 64 + b]) continue;
      for (let t = 0; t < (pawns ? 2 : 8); t++) {
        const [x, y] = [TURN[t * 64 + w], TURN[t * 64 + b]];
        if (file(x) > 3 || (!pawns && (rank(x) > 3 || SIDE[x] > 0 || (SIDE[x] === 0 && SIDE[y] > 0)))) continue;
        const id = x * 64 + y;
        if (!known.has(id)) { known.set(id, kings.length); kings.push([x, y]); }
        number[w * 64 + b] = known.get(id)!;
        turn[w * 64 + b] = t;
        if (!pawns && !SIDE[x] && !SIDE[y]) open[w * 64 + b] = 1;
        break;
      }
    }
  }
  return { count: kings.length, number, turn, kings, open };
}

const NOT = 255;

/** Squares that are taken, for the next calls of `hits`. Kept outside to save the millions of small objects. */
let low = 0;
let high = 0;
const block = (a: number, b: number, c: number): void => {
  low = LOW_BIT[a] | LOW_BIT[b] | LOW_BIT[c];
  high = HIGH_BIT[a] | HIGH_BIT[b] | HIGH_BIT[c];
};
/** Whether a white man on `from` attacks `to`. The other men are where `block` was told. */
const hits = (kind: number, from: number, to: number): boolean => {
  const at = from * 64 + to;
  return REACH[kind][at] === 1 && !(LOW[at] & low) && !(HIGH[at] & high);
};
const near = (a: number, b: number): boolean => REACH[KING][a * 64 + b] === 1;

export class Table {
  /** Moves to mate with White to move, and with Black to move. 255: White doesn't win, or the position can't be. */
  readonly white: Uint8Array;
  readonly black: Uint8Array;
  /** The longest way to a mate. */
  longest = 0;
  private readonly a: number;
  private readonly b: number;
  /** The second man is Black's. */
  private readonly foe: boolean;
  private readonly twins: boolean;
  private readonly size: number;
  private readonly pair: ReturnType<typeof pairs>;

  constructor(readonly material: Material, private readonly smaller: (m: Material) => Table) {
    const [own, other = ''] = material.split(' ');
    this.a = KIND[own[0]];
    this.b = own[1] ? KIND[own[1]] : other ? KIND[other.toUpperCase()] : 0;
    this.foe = other !== '';
    this.twins = own.length === 2 && own[0] === own[1];
    this.pair = pairs(this.a === PAWN);
    this.size = this.b ? 4096 : 64;
    this.white = new Uint8Array(this.pair.count * this.size).fill(NOT);
    this.black = new Uint8Array(this.pair.count * this.size).fill(NOT);
    this.solve();
  }

  /** The place of a position in the lists, or -1 if the kings touch. Without a second man `b` is 64. */
  at(w: number, k: number, a: number, b = NONE): number {
    const { number, turn, open } = this.pair;
    const both = w * 64 + k;
    const n = number[both];
    if (n < 0) return -1;
    const t = turn[both] * 64;
    a = TURN[t + a];
    if (this.b) b = TURN[t + b];
    const one = this.rest(a, b);
    // With both kings on the diagonal there are two images. The lower number counts.
    const rest = open[both] ? Math.min(one, this.rest(TURN[FLIP * 64 + a], this.b ? TURN[FLIP * 64 + b] : b)) : one;
    return n * this.size + rest;
  }
  private rest(a: number, b: number): number {
    if (!this.b) return a;
    return this.twins && a > b ? b * 64 + a : a * 64 + b;
  }

  /** The black king may stand on `to`. A man that he takes there is gone. */
  private safe(w: number, to: number, a: number, b: number): boolean {
    if (near(w, to)) return false;
    block(w, a, b);
    if (a !== to && hits(this.a, a, to)) return false;
    return !this.b || this.foe || b === to || !hits(this.b, b, to);
  }
  /** With White to move, the black king may not be in check. */
  private calm(w: number, k: number, a: number, b: number): boolean {
    block(w, a, b);
    return !hits(this.a, a, k) && !(this.b && !this.foe && hits(this.b, b, k));
  }
  /** White's king stands in check from Black's man. With Black to move this can't be. */
  private exposed(w: number, k: number, a: number, b: number): boolean {
    if (!this.foe) return false;
    block(k, a, NONE);
    return hits(this.b, b, w);
  }

  /** White's moves to mate after Black took a man, with only `rest` on `sq` left, or 255. */
  private after(w: number, k: number, rest: number, sq: number): number {
    if (rest !== QUEEN && rest !== ROOK) return NOT;
    const t = this.smaller(rest === QUEEN ? 'Q' : 'R');
    const i = t.at(w, k, sq);
    return i < 0 ? NOT : t.white[i];
  }
  /** Black's moves to mate against a lone queen or rook, or 255. */
  private alone(m: 'Q' | 'R', w: number, k: number, sq: number): number {
    const t = this.smaller(m);
    const i = t.at(w, k, sq);
    return i < 0 ? NOT : t.black[i];
  }

  /** All of Black's moves: the longest way to mate if White wins against every one of them, 255 if not, -1 without a move. */
  private answers(w: number, k: number, a: number, b: number): number {
    const { white, foe } = this;
    let far = -1;
    const all = KING_TO[k];
    for (let j = 0; j < all.length; j++) {
      const to = all[j];
      if ((foe && to === b) || !this.safe(w, to, a, b)) continue;
      const v = to === a ? (foe || !this.b ? NOT : this.after(w, to, this.b, b)) : to === b ? this.after(w, to, this.a, a) : white[this.at(w, to, a, b)];
      if (v === NOT) return NOT;
      if (v > far) far = v;
    }
    if (foe) {
      for (const ray of RAYS[this.b][b]) {
        for (const to of ray) {
          if (to === k || to === w) break;
          // Taking White's only piece ends all hopes.
          if (to === a) return NOT;
          block(w, to, NONE);
          if (hits(this.a, a, k)) continue;
          const v = white[this.at(w, k, a, to)];
          if (v === NOT) return NOT;
          if (v > far) far = v;
        }
      }
    }
    return far;
  }

  private solve(): void {
    const { a: A, b: B, foe, white, black, size } = this;
    const { kings, count } = this.pair;
    const pawn = A === PAWN;
    /** Black's moves that lead to a position of this table which White is not known to win yet. */
    const left = new Int8Array(count * size);
    /** Positions decided by a move that leaves the table, by the number of moves to mate. */
    const early: number[][] = [];
    const late: number[][] = [];
    const push = (list: number[][], n: number, i: number) => void (list[n] ??= []).push(i);
    let blacks: number[] = [];

    // Every position once: mates, moves to count, and moves that leave the table.
    for (let n = 0; n < count; n++) {
      const [w, k] = kings[n];
      for (let rest = 0; rest < size; rest++) {
        const a = B ? rest >> 6 : rest;
        const b = B ? rest & 63 : NONE;
        if (a === w || a === k || b === w || b === k || a === b || (pawn && (a < 8 || a > 55))) continue;
        const i = n * size + rest;
        // Mirror images and swapped twins are kept only once.
        if (this.at(w, k, a, b) !== i) continue;
        block(w, a, b);
        const check = hits(A, a, k) || (B !== 0 && !foe && hits(B, b, k));
        if (!this.exposed(w, k, a, b)) {
          // Two moves can lead to mirror images of one position, where the diagonal is an axis of the whole board.
          const mirrored = !SIDE[w] && !SIDE[k] && ((!SIDE[a] && (!B || !SIDE[b])) || (this.twins && TURN[FLIP * 64 + a] === b));
          const seen = mirrored ? new Set<number>() : null;
          let [moves, own] = [0, 0];
          const count1 = (next: number) => {
            if (seen?.has(next)) return;
            seen?.add(next);
            own++;
          };
          for (const to of KING_TO[k]) {
            if ((foe && to === b) || !this.safe(w, to, a, b)) continue;
            moves++;
            if (to !== a && to !== b) count1(this.at(w, to, a, b));
          }
          if (foe) {
            for (const ray of RAYS[B][b]) {
              for (const to of ray) {
                if (to === k || to === w) break;
                if (to === a) { moves++; break; }
                block(w, to, NONE);
                if (hits(A, a, k)) continue;
                moves++;
                count1(this.at(w, k, a, to));
              }
            }
          }
          left[i] = own;
          if (!moves && check) {
            black[i] = 0;
            blacks.push(i);
          } else if (moves && !own) {
            // Black can only take something.
            const v = this.answers(w, k, a, b);
            if (v !== NOT) push(late, v, i);
          }
        }
        // White to move: Black can't be in check.
        if (check) continue;
        let best = NOT;
        if (foe) {
          // White takes Black's piece.
          const own = A === QUEEN ? 'Q' : 'R';
          block(w, k, NONE);
          if (hits(A, a, b)) best = this.alone(own, w, k, b);
          if (near(w, b) && !near(k, b)) best = Math.min(best, this.alone(own, b, k, a));
        } else if (pawn && a >= 48 && a + 8 !== w && a + 8 !== k) best = Math.min(this.alone('Q', w, k, a + 8), this.alone('R', w, k, a + 8));
        if (best !== NOT) push(early, best + 1, i);
      }
    }

    for (let n = 1; n < NOT && (blacks.length || early.length > n || late.length > n); n++) {
      // White wins in n wherever a move leads to a position that Black loses in n - 1.
      const whites: number[] = [];
      const wins = (w: number, k: number, a: number, b: number) => {
        const i = this.at(w, k, a, b);
        if (i < 0 || white[i] !== NOT || !this.calm(w, k, a, b)) return;
        white[i] = n;
        whites.push(i);
      };
      for (let j = 0; j < blacks.length; j++) {
        const [w, k] = kings[Math.floor(blacks[j] / size)];
        const rest = blacks[j] % size;
        const a = B ? rest >> 6 : rest;
        const b = B ? rest & 63 : NONE;
        for (const from of KING_TO[w]) if (from !== k && from !== a && from !== b) wins(from, k, a, b);
        if (pawn) {
          const free = (sq: number): boolean => sq !== w && sq !== k;
          if (a > 15 && free(a - 8)) wins(w, k, a - 8, b);
          if (rank(a) === 3 && free(a - 8) && free(a - 16)) wins(w, k, a - 16, b);
        } else for (const ray of RAYS[A][a]) for (const from of ray) { if (from === w || from === k || from === b) break; wins(w, k, from, b); }
        if (B && !foe) for (const ray of RAYS[B][b]) for (const from of ray) { if (from === w || from === k || from === a) break; wins(w, k, a, from); }
      }
      for (const i of early[n] ?? []) if (white[i] === NOT) { white[i] = n; whites.push(i); }
      if (whites.length) this.longest = n;

      // Black loses in n where every move leads to a position that White wins, the last of them found just now.
      blacks = [];
      const loses = (w: number, k: number, a: number, b: number) => {
        const i = this.at(w, k, a, b);
        if (i < 0 || black[i] !== NOT || --left[i] > 0 || this.exposed(w, k, a, b)) return;
        const v = this.answers(w, k, a, b);
        if (v === NOT) return;
        if (v > n) push(late, v, i);
        else { black[i] = n; blacks.push(i); }
      };
      for (let j = 0; j < whites.length; j++) {
        const [w, k] = kings[Math.floor(whites[j] / size)];
        const rest = whites[j] % size;
        const a = B ? rest >> 6 : rest;
        const b = B ? rest & 63 : NONE;
        for (const from of KING_TO[k]) if (from !== w && from !== a && from !== b) loses(w, from, a, b);
        if (foe) for (const ray of RAYS[B][b]) for (const from of ray) { if (from === w || from === k || from === a) break; loses(w, k, a, from); }
      }
      for (const i of late[n] ?? []) if (black[i] === NOT) { black[i] = n; blacks.push(i); }
    }
  }
}

const made = new Map<Material, Table>();
/** Works a table out when it is first needed. */
export function tableOf(m: Material): Table {
  let t = made.get(m);
  if (!t) made.set(m, (t = new Table(m, tableOf)));
  return t;
}

const NAMES: Record<string, Material | undefined> = Object.fromEntries(MATERIALS.map((m) => [m, m]));
const ORDER = [QUEEN, ROOK, BISHOP, KNIGHT, PAWN];
const LETTER: Record<number, string> = { [QUEEN]: 'Q', [ROOK]: 'R', [BISHOP]: 'B', [KNIGHT]: 'N', [PAWN]: 'P' };

/** Which table these men belong to, and where they stand: the kings, then White's pieces, then Black's. */
export function menOf(pos: Position): { name: string; material: Material | null; squares: number[] } {
  let [w, k] = [-1, -1];
  const own: number[] = [];
  const foes: number[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const code = pos.board[sq];
    if (!code) continue;
    if (typeOf(code) === KING) { if (sideOf(code) === 0) w = sq; else k = sq; } else (sideOf(code) === 0 ? own : foes).push(sq);
  }
  const type = (sq: number) => typeOf(pos.board[sq]);
  own.sort((a, b) => ORDER.indexOf(type(a)) - ORDER.indexOf(type(b)));
  const name = own.map((sq) => LETTER[type(sq)]).join('') + (foes.length ? ` ${foes.map((sq) => LETTER[type(sq)].toLowerCase()).join('')}` : '');
  return { name, material: NAMES[name] ?? null, squares: [w, k, ...own, ...foes] };
}

/** With these men White can't even win by accident: a king alone, or with one bishop or knight against a bare king. */
const HOPELESS = /^(| .*|B|N)$/;

/**
 * So many moves does White need to mate, with best play on both sides. Null: White doesn't win.
 * Undefined: no table knows these men.
 */
export function mateIn(pos: Position): number | null | undefined {
  const { name, material, squares: [w, k, a, b = NONE] } = menOf(pos);
  if (!material) return HOPELESS.test(name) ? null : undefined;
  const table = tableOf(material);
  const i = table.at(w, k, a, b);
  const n = i < 0 ? NOT : (pos.turn === 0 ? table.white : table.black)[i];
  return n === NOT ? null : n;
}
