/**
 * The board of chess problems: any size up to 8 x 8, fairy pieces, and rules that differ from the usual ones.
 * It is written for searching, so moves are numbers and are made and taken back on one board.
 */

import {
  AMAZON, ARCHBISHOP, BISHOP, BLACK, CAMEL, CHANCELLOR, GRASSHOPPER, KING, kindOf, KNIGHT, LETTERS, NIGHTRIDER, PAWN, QUEEN, ROOK, ZEBRA, type Color,
} from './pieces';

export * from './pieces';

/** Rules that a problem can change. */
export interface Twist {
  /** The a-file and the last file touch, as if the board were rolled up. */
  cylinder?: boolean;
  /** Captured pieces come back on their home squares if those are empty. */
  circe?: boolean;
  /** Pieces that capture change sides, except kings. */
  andernach?: boolean;
  /** A piece attacked by one of its own kind can do nothing, except kings. */
  madrasi?: boolean;
  /** The board has lines after every second file and rank, and every move has to cross one. */
  grid?: boolean;
}

type Step = readonly [number, number];
const ORTHOGONAL: Step[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const DIAGONAL: Step[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
const all8 = (a: number, b: number): Step[] => [[a, b], [b, a], [b, -a], [a, -b], [-a, -b], [-b, -a], [-b, a], [-a, b]];
const HORSE = all8(1, 2);

/** Squares a piece reaches in one leap, and directions it can ride along. */
const LEAPS: Partial<Record<number, Step[]>> = {
  [KNIGHT]: HORSE, [KING]: [...ORTHOGONAL, ...DIAGONAL], [AMAZON]: HORSE, [CHANCELLOR]: HORSE, [ARCHBISHOP]: HORSE, [CAMEL]: all8(1, 3), [ZEBRA]: all8(2, 3),
};
const RIDES: Partial<Record<number, Step[]>> = {
  [BISHOP]: DIAGONAL, [ROOK]: ORTHOGONAL, [QUEEN]: [...ORTHOGONAL, ...DIAGONAL], [NIGHTRIDER]: HORSE,
  [AMAZON]: [...ORTHOGONAL, ...DIAGONAL], [CHANCELLOR]: ORTHOGONAL, [ARCHBISHOP]: DIAGONAL,
};

/** Bits that say which kind of line a ride follows. */
const LINE_ORTHOGONAL = 1;
const LINE_DIAGONAL = 2;
const LINE_HORSE = 4;
const lineOf = ([a, b]: Step): number => (a === 0 || b === 0 ? LINE_ORTHOGONAL : Math.abs(a) === Math.abs(b) ? LINE_DIAGONAL : LINE_HORSE);
const RIDES_ON = Array.from({ length: 16 }, (_, kind) => (RIDES[kind] ?? []).reduce((bits, s) => bits | lineOf(s), 0));

/** Tables for one shape of board, shared by all problems on it. */
interface Shape {
  files: number;
  ranks: number;
  size: number;
  leaps: number[][][];
  rides: number[][][][];
  /** Every ride from a square with its line bit, to look for attackers. */
  lines: { bit: number; squares: number[] }[][];
  /** Lines of a queen, along which grasshoppers jump. */
  hops: number[][][];
  /** By colour: where a pawn goes, where it captures, and from where pawns attack a square. */
  push: [number[], number[]];
  hits: [number[][], number[][]];
  hitBy: [number[][], number[][]];
  /** Number of the grid field of a square. */
  field: number[];
  /** By kind, from square and to square: whether that piece attacks it on an empty board. Pawns have a table for each colour. */
  sight: Uint8Array[];
  /** By two squares: whether a line leads from one to the other. */
  joined: Uint8Array;
}

const shapes = new Map<string, Shape>();

function shapeOf(files: number, ranks: number, cylinder: boolean): Shape {
  const key = `${files} ${ranks} ${cylinder}`;
  const known = shapes.get(key);
  if (known) return known;
  const size = files * ranks;
  /** The square a step away, or -1. */
  const at = (sq: number, df: number, dr: number): number => {
    const r = Math.floor(sq / files) + dr;
    let f = (sq % files) + df;
    if (cylinder) f = ((f % files) + files) % files;
    return f < 0 || f >= files || r < 0 || r >= ranks ? -1 : r * files + f;
  };
  const squares = Array.from({ length: size }, (_, i) => i);
  /** Squares along a direction. On a cylinder a horizontal line comes back to where it began, and stops before that. */
  const ray = (sq: number, [df, dr]: Step): number[] => {
    const out: number[] = [];
    for (let t = at(sq, df, dr); t >= 0 && t !== sq; t = at(t, df, dr)) out.push(t);
    return out;
  };
  const unique = (list: number[]): number[] => [...new Set(list)];
  const forKinds = <T>(make: (kind: number) => T): T[] => Array.from({ length: 16 }, (_, kind) => make(kind));
  const steps = [...ORTHOGONAL, ...DIAGONAL, ...HORSE];
  const hits = ([1, -1] as const).map((dr) => squares.map((sq) => unique([at(sq, -1, dr), at(sq, 1, dr)].filter((t) => t >= 0)))) as [number[][], number[][]];
  const shape: Shape = {
    files, ranks, size,
    leaps: forKinds((kind) => squares.map((sq) => unique((LEAPS[kind] ?? []).map(([a, b]) => at(sq, a, b)).filter((t) => t >= 0 && t !== sq)))),
    rides: forKinds((kind) => squares.map((sq) => (RIDES[kind] ?? []).map((s) => ray(sq, s)).filter((r) => r.length))),
    lines: squares.map((sq) => steps.map((s) => ({ bit: lineOf(s), squares: ray(sq, s) })).filter((l) => l.squares.length)),
    hops: squares.map((sq) => [...ORTHOGONAL, ...DIAGONAL].map((s) => ray(sq, s)).filter((r) => r.length > 1)),
    push: ([1, -1] as const).map((dr) => squares.map((sq) => at(sq, 0, dr))) as [number[], number[]],
    hits,
    hitBy: [0, 1].map((c) => squares.map((sq) => squares.filter((from) => hits[c][from].includes(sq)))) as [number[][], number[][]],
    field: squares.map((sq) => (Math.floor(sq / files) >> 1) * 8 + ((sq % files) >> 1)),
    sight: forKinds(() => new Uint8Array(size * size)),
    joined: new Uint8Array(size * size),
  };
  for (const sq of squares) {
    for (let kind = KNIGHT; kind < 16; kind++) {
      for (const t of shape.leaps[kind][sq]) shape.sight[kind][sq * size + t] = 1;
      for (const line of shape.rides[kind][sq]) for (const t of line) shape.sight[kind][sq * size + t] = 1;
    }
    for (const t of hits[0][sq]) shape.sight[PAWN][sq * size + t] = 1;
    for (const t of hits[1][sq]) shape.sight[0][sq * size + t] = 1;
    for (const line of shape.lines[sq]) if (line.bit !== LINE_HORSE) for (const t of line.squares) shape.joined[sq * size + t] = 1;
  }
  shapes.set(key, shape);
  return shape;
}

// ---- moves as numbers -------------------------------------------------------------------------------------

const PROMO = 14;
const EN_PASSANT = 1 << 18;
const DOUBLE = 1 << 19;
export const fromOf = (m: number): number => m & 127;
export const toOf = (m: number): number => (m >> 7) & 127;
export const promoOf = (m: number): number => (m >> PROMO) & 15;

/** What a move changed, to take it back. */
export interface Undo {
  move: number;
  piece: number;
  captured: number;
  /** Where the captured piece stood. */
  capturedAt: number;
  /** Where it came back, or -1. */
  rebornAt: number;
  ep: number;
}

export class Arena {
  readonly shape: Shape;
  readonly board: Uint8Array;
  readonly twist: Twist;
  turn: Color;
  ep = -1;
  /** King squares by colour, or -1. */
  readonly king: [number, number] = [-1, -1];
  /** Kinds a pawn may become: the usual ones and the fairy pieces of the diagram. */
  readonly promotions: number[];
  /** The diagram has pieces beyond the usual six. */
  readonly fairy: boolean;
  /** Usual pieces under usual rules, where attacks can be found by a shorter way. */
  private readonly plain: boolean;

  constructor(fen: string, twist: Twist = {}) {
    const [rows, turn, , ep] = fen.trim().split(/\s+/);
    const ranks = rows.split('/');
    const files = [...ranks[0]].reduce((n, c) => n + (Number(c) || 1), 0);
    this.twist = twist;
    this.shape = shapeOf(files, ranks.length, Boolean(twist.cylinder));
    this.board = new Uint8Array(this.shape.size);
    ranks.forEach((row, i) => {
      let sq = (ranks.length - 1 - i) * files;
      const end = sq + files;
      for (const c of row) {
        const gap = Number(c);
        if (gap) {
          sq += gap;
          continue;
        }
        const kind = LETTERS.indexOf(c.toLowerCase());
        if (kind < 1 || sq >= end) throw new Error(`Bad position "${fen}"`);
        const color = c === c.toLowerCase() ? 1 : 0;
        this.board[sq] = kind + (color ? BLACK : 0);
        if (kind === KING) this.king[color] = sq;
        sq++;
      }
      if (sq !== end) throw new Error(`Bad position "${fen}"`);
    });
    this.turn = turn === 'b' ? 1 : 0;
    if (ep && ep !== '-') this.ep = this.square(ep);
    const fairy = [...new Set([...this.board].map(kindOf))].filter((k) => k > KING);
    this.promotions = [QUEEN, KNIGHT, ROOK, BISHOP, ...fairy];
    this.fairy = fairy.length > 0;
    this.plain = !this.fairy && !twist.madrasi && !twist.grid;
  }

  square(name: string): number {
    return name.charCodeAt(0) - 97 + (Number(name.slice(1)) - 1) * this.shape.files;
  }
  name(sq: number): string {
    return String.fromCharCode(97 + (sq % this.shape.files)) + (Math.floor(sq / this.shape.files) + 1);
  }

  fen(): string {
    const { files, ranks } = this.shape;
    const rows: string[] = [];
    for (let r = ranks - 1; r >= 0; r--) {
      let row = '';
      let gap = 0;
      for (let f = 0; f < files; f++) {
        const code = this.board[r * files + f];
        if (!code) {
          gap++;
          continue;
        }
        if (gap) row += gap;
        gap = 0;
        const c = LETTERS[kindOf(code)];
        row += code & BLACK ? c : c.toUpperCase();
      }
      rows.push(gap ? row + gap : row);
    }
    return `${rows.join('/')} ${this.turn ? 'b' : 'w'} - ${this.ep >= 0 ? this.name(this.ep) : '-'} 0 1`;
  }

  /** Whether a piece stands under the eye of one of its own kind from the other side, which stops it in Madrasi. */
  private frozen(sq: number): boolean {
    const code = this.board[sq];
    const kind = kindOf(code);
    return kind !== KING && this.sees(sq, code & BLACK ? 0 : 1, kind);
  }

  /** Whether a piece of `by` attacks a square. With `only`, pieces of that kind alone, frozen or not. */
  private sees(sq: number, by: Color, only = 0): boolean {
    const { board, shape, twist } = this;
    const mark = by ? BLACK : 0;
    const counts = (from: number): boolean => !(twist.grid && shape.field[from] === shape.field[sq]) && !(twist.madrasi && !only && this.frozen(from));
    if (!only || only === PAWN) for (const from of shape.hitBy[by][sq]) if (board[from] === PAWN + mark && counts(from)) return true;
    const leaper = (kind: number): boolean => {
      for (const from of shape.leaps[kind][sq]) if (board[from] === kind + mark && counts(from)) return true;
      return false;
    };
    if (!only || only === KNIGHT) if (leaper(KNIGHT)) return true;
    if (!only || only === KING) if (leaper(KING)) return true;
    if (this.fairy) for (let kind = AMAZON; kind <= ZEBRA; kind++) if ((!only || only === kind) && leaper(kind)) return true;
    for (const line of shape.lines[sq]) {
      if (line.bit === LINE_HORSE && !this.fairy) continue;
      for (const from of line.squares) {
        const code = board[from];
        if (!code) continue;
        const kind = kindOf(code);
        if ((code & BLACK) === mark && (RIDES_ON[kind] & line.bit) && (!only || only === kind) && counts(from)) return true;
        break;
      }
    }
    if (this.fairy && (!only || only === GRASSHOPPER)) {
      // A grasshopper lands right behind the first piece on its line, so that piece stands next to the square.
      for (const line of shape.hops[sq]) {
        if (!board[line[0]]) continue;
        for (let i = 1; i < line.length; i++) {
          const code = board[line[i]];
          if (!code) continue;
          if (code === GRASSHOPPER + mark && counts(line[i])) return true;
          break;
        }
      }
    }
    return false;
  }

  private seesPlain(sq: number, by: Color): boolean {
    const { board, shape } = this;
    const mark = by ? BLACK : 0;
    let list = shape.hitBy[by][sq];
    for (let i = 0; i < list.length; i++) if (board[list[i]] === PAWN + mark) return true;
    list = shape.leaps[KNIGHT][sq];
    for (let i = 0; i < list.length; i++) if (board[list[i]] === KNIGHT + mark) return true;
    list = shape.leaps[KING][sq];
    for (let i = 0; i < list.length; i++) if (board[list[i]] === KING + mark) return true;
    const lines = shape.lines[sq];
    for (let n = 0; n < lines.length; n++) {
      const { bit, squares } = lines[n];
      if (bit === LINE_HORSE) break;
      for (let i = 0; i < squares.length; i++) {
        const code = board[squares[i]];
        if (!code) continue;
        if ((code & BLACK) === mark && RIDES_ON[code & 15] & bit) return true;
        break;
      }
    }
    return false;
  }

  attacked(sq: number, by: Color): boolean {
    return this.plain ? this.seesPlain(sq, by) : this.sees(sq, by);
  }

  inCheck(side: Color = this.turn): boolean {
    return this.king[side] >= 0 && this.attacked(this.king[side], (side ^ 1) as Color);
  }

  /** Every move of the side to move, including those that leave its king in check. */
  pseudo(): number[] {
    if (this.plain && !this.twist.cylinder) return this.pseudoPlain();
    const { board, shape, twist, turn } = this;
    const out: number[] = [];
    const mark = turn ? BLACK : 0;
    const last = turn ? 0 : shape.ranks - 1;
    const add = (from: number, to: number, extra = 0): void => {
      if (twist.grid && shape.field[from] === shape.field[to]) return;
      const move = from | (to << 7) | extra;
      // Around the cylinder a square can be reached both ways, which is still one move.
      if (twist.cylinder && out.includes(move)) return;
      out.push(move);
    };
    const pawn = (from: number, to: number, extra = 0): void => {
      if (Math.floor(to / shape.files) === last) for (const p of this.promotions) add(from, to, extra | (p << PROMO));
      else add(from, to, extra);
    };
    for (let from = 0; from < shape.size; from++) {
      const code = board[from];
      if (!code || (code & BLACK) !== mark) continue;
      const kind = kindOf(code);
      if (twist.madrasi && this.frozen(from)) continue;
      if (kind === PAWN) {
        const one = shape.push[turn][from];
        if (one >= 0 && !board[one]) {
          pawn(from, one);
          const home = turn ? shape.ranks - 2 : 1;
          const two = shape.push[turn][one];
          if (shape.ranks === 8 && Math.floor(from / shape.files) === home && !board[two]) add(from, two, DOUBLE);
        }
        for (const to of shape.hits[turn][from]) {
          if (board[to] ? (board[to] & BLACK) !== mark : to === this.ep) pawn(from, to, board[to] ? 0 : EN_PASSANT);
        }
        continue;
      }
      if (kind === GRASSHOPPER) {
        for (const line of shape.hops[from]) {
          const hurdle = line.findIndex((sq) => board[sq]);
          const to = hurdle < 0 ? undefined : line[hurdle + 1];
          if (to !== undefined && (!board[to] || (board[to] & BLACK) !== mark)) add(from, to);
        }
        continue;
      }
      for (const to of shape.leaps[kind][from]) if (!board[to] || (board[to] & BLACK) !== mark) add(from, to);
      for (const ray of shape.rides[kind][from]) {
        for (const to of ray) {
          if (board[to]) {
            if ((board[to] & BLACK) !== mark) add(from, to);
            break;
          }
          add(from, to);
        }
      }
    }
    return out;
  }

  private pseudoPlain(): number[] {
    const { board, shape, turn, ep } = this;
    const { files, size } = shape;
    const out: number[] = [];
    const mark = turn ? BLACK : 0;
    const last = turn ? 0 : shape.ranks - 1;
    const home = shape.ranks === 8 ? (turn ? 6 : 1) : -1;
    for (let from = 0; from < size; from++) {
      const code = board[from];
      if (!code || (code & BLACK) !== mark) continue;
      const kind = code & 15;
      if (kind === PAWN) {
        const one = shape.push[turn][from];
        if (one >= 0 && !board[one]) {
          if (((one / files) | 0) === last) for (let k = 0; k < 4; k++) out.push(from | (one << 7) | (this.promotions[k] << PROMO));
          else {
            out.push(from | (one << 7));
            if (((from / files) | 0) === home) {
              const two = shape.push[turn][one];
              if (!board[two]) out.push(from | (two << 7) | DOUBLE);
            }
          }
        }
        const hits = shape.hits[turn][from];
        for (let i = 0; i < hits.length; i++) {
          const to = hits[i];
          if (board[to]) {
            if ((board[to] & BLACK) === mark) continue;
            if (((to / files) | 0) === last) for (let k = 0; k < 4; k++) out.push(from | (to << 7) | (this.promotions[k] << PROMO));
            else out.push(from | (to << 7));
          } else if (to === ep) out.push(from | (to << 7) | EN_PASSANT);
        }
        continue;
      }
      if (kind === KNIGHT || kind === KING) {
        const list = shape.leaps[kind][from];
        for (let i = 0; i < list.length; i++) if (!board[list[i]] || (board[list[i]] & BLACK) !== mark) out.push(from | (list[i] << 7));
        continue;
      }
      const rays = shape.rides[kind][from];
      for (let n = 0; n < rays.length; n++) {
        const ray = rays[n];
        for (let i = 0; i < ray.length; i++) {
          const to = ray[i];
          if (!board[to]) {
            out.push(from | (to << 7));
            continue;
          }
          if ((board[to] & BLACK) !== mark) out.push(from | (to << 7));
          break;
        }
      }
    }
    return out;
  }

  /** Where a captured piece comes back in Circe. Kings are never captured, except in a line that turns out to be illegal: -1. */
  private homeOf(code: number, at: number): number {
    const { files, ranks } = this.shape;
    const black = Boolean(code & BLACK);
    const kind = kindOf(code);
    const base = black ? (ranks - 1) * files : 0;
    if (kind === KING) return -1;
    if (kind === PAWN) return (black ? ranks - 2 : 1) * files + (at % files);
    if (kind === QUEEN) return base + 3;
    // Fairy pieces come back where they would be promoted.
    if (kind > KING) return (black ? 0 : ranks - 1) * files + (at % files);
    const dark = (sq: number): boolean => ((sq % files) + Math.floor(sq / files)) % 2 === 0;
    const [left, right] = { [KNIGHT]: [1, 6], [BISHOP]: [2, 5], [ROOK]: [0, 7] }[kind]!;
    return dark(base + left) === dark(at) ? base + left : base + right;
  }

  play(move: number): Undo {
    const { board, twist, turn } = this;
    const from = fromOf(move);
    const to = toOf(move);
    const piece = board[from];
    const capturedAt = move & EN_PASSANT ? this.shape.push[turn ^ 1][to] : to;
    const captured = board[capturedAt];
    const undo: Undo = { move, piece, captured, capturedAt, rebornAt: -1, ep: this.ep };
    const promo = promoOf(move);
    let code = promo ? promo + (piece & BLACK) : piece;
    board[from] = 0;
    if (captured) {
      board[capturedAt] = 0;
      if (twist.andernach && kindOf(code) !== KING) code ^= BLACK;
      if (twist.circe) {
        const home = this.homeOf(captured, capturedAt);
        if (home >= 0 && !board[home] && home !== to) {
          board[home] = captured;
          undo.rebornAt = home;
        }
      }
    }
    board[to] = code;
    if (kindOf(piece) === KING) this.king[turn] = to;
    this.ep = move & DOUBLE ? this.shape.push[turn][from] : -1;
    this.turn = (turn ^ 1) as Color;
    return undo;
  }

  /** Whether a move could give check, by its squares alone. Saves playing the others when only a mate counts. */
  mightCheck(m: number): boolean {
    const king = this.king[this.turn ^ 1];
    if (!this.plain || king < 0) return true;
    const { size, sight, joined } = this.shape;
    const from = fromOf(m);
    const kind = promoOf(m) || kindOf(this.board[from]);
    return Boolean(sight[kind === PAWN && this.turn ? 0 : kind][toOf(m) * size + king] || joined[from * size + king] || m & EN_PASSANT);
  }

  undo(u: Undo): void {
    const { board } = this;
    this.turn = (this.turn ^ 1) as Color;
    const from = fromOf(u.move);
    if (u.rebornAt >= 0) board[u.rebornAt] = 0;
    board[toOf(u.move)] = 0;
    board[from] = u.piece;
    if (u.captured) board[u.capturedAt] = u.captured;
    if (kindOf(u.piece) === KING) this.king[this.turn] = from;
    this.ep = u.ep;
  }

  /** Moves that don't leave the own king in check. */
  legal(): number[] {
    const side = this.turn;
    return this.pseudo().filter((m) => {
      const u = this.play(m);
      const ok = !this.inCheck(side);
      this.undo(u);
      return ok;
    });
  }

  hasMove(): boolean {
    const side = this.turn;
    if (this.plain && this.king[side] >= 0) {
      // Most often the king can step somewhere.
      const from = this.king[side];
      for (const to of this.shape.leaps[KING][from]) {
        const code = this.board[to];
        if (code && (code & BLACK) === (side ? BLACK : 0)) continue;
        const u = this.play(from | (to << 7));
        const ok = !this.inCheck(side);
        this.undo(u);
        if (ok) return true;
      }
    }
    for (const m of this.pseudo()) {
      const u = this.play(m);
      const ok = !this.inCheck(side);
      this.undo(u);
      if (ok) return true;
    }
    return false;
  }

  /** A number for the position and the side to move, for remembering results. Below 2^48, so there is room for a small count beside it. */
  key(): number {
    const { board } = this;
    let a = this.turn ? 0x3c6ef372 : 0x1b873593;
    let b = this.ep + 1;
    for (let sq = 0; sq < board.length; sq++) {
      const code = board[sq];
      if (!code) continue;
      a = Math.imul(a ^ (sq * 32 + code), 0x5bd1e995);
      a ^= a >>> 15;
      b = Math.imul(b ^ (code * 128 + sq), 0x27d4eb2f);
      b ^= b >>> 13;
    }
    return (a >>> 0) * 0x10000 + ((b >>> 0) & 0xffff);
  }

  /** The other side may move again, as in series play. */
  pass(): void {
    this.turn = (this.turn ^ 1) as Color;
    this.ep = -1;
  }

  /** The side to move is mated. */
  isMate(): boolean {
    return this.inCheck() && !this.hasMove();
  }
  isStalemate(): boolean {
    return !this.inCheck() && !this.hasMove();
  }

  uci(m: number): string {
    const promo = promoOf(m);
    return this.name(fromOf(m)) + this.name(toOf(m)) + (promo ? LETTERS[promo] : '');
  }
  /** The legal move with this name, or null. */
  read(uci: string): number | null {
    return this.legal().find((m) => this.uci(m) === uci) ?? null;
  }

  /** A move in short notation, for the position before it. */
  san(m: number): string {
    const from = fromOf(m);
    const to = toOf(m);
    const code = this.board[from];
    const kind = kindOf(code);
    const takes = this.board[to] !== 0 || Boolean(m & EN_PASSANT);
    let text: string;
    if (kind === PAWN) text = (takes ? `${this.name(from)[0]}x` : '') + this.name(to);
    else {
      const twins = kind === KING ? [] : this.legal().filter((x) => toOf(x) === to && fromOf(x) !== from && this.board[fromOf(x)] === code).map((x) => this.name(fromOf(x)));
      const own = this.name(from);
      const hint = !twins.length ? '' : twins.every((t) => t[0] !== own[0]) ? own[0] : twins.every((t) => t.slice(1) !== own.slice(1)) ? own.slice(1) : own;
      text = LETTERS[kind].toUpperCase() + hint + (takes ? 'x' : '') + this.name(to);
    }
    const promo = promoOf(m);
    if (promo) text += `=${LETTERS[promo].toUpperCase()}`;
    const u = this.play(m);
    if (u.rebornAt >= 0) text += ` (${kindOf(u.captured) === PAWN ? '' : LETTERS[kindOf(u.captured)].toUpperCase()}${this.name(u.rebornAt)})`;
    if (this.inCheck()) text += this.hasMove() ? '+' : '#';
    this.undo(u);
    return text;
  }
}
