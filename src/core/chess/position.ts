/**
 * A small, allocation-light position type for attack queries, exchange evaluation, tactics
 * detection and Maia. chess.js remains the authority on game rules (SAN, draws, PGN).
 *
 * Squares are 0..63 with a1 = 0, h1 = 7, a8 = 56.
 */
export type Side = 0 | 1; // 0 white, 1 black
export type ColorChar = 'w' | 'b';
export type PieceChar = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

/** Exchange values in pawns. The king is priced so that it can never be "won". */
export const VALUE = [0, 1, 3, 3, 5, 9, 100] as const;

export const PIECE_CHARS = ['', 'p', 'n', 'b', 'r', 'q', 'k'] as const;
export const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const;

export interface Position {
  /** Piece code per square: 0 empty, otherwise type | (side << 3). */
  board: Uint8Array;
  turn: Side;
  /** Bits: 1 = K, 2 = Q, 4 = k, 8 = q. */
  castling: number;
  /** En passant target square or -1. */
  ep: number;
  half: number;
  full: number;
}

export interface Move {
  from: number;
  to: number;
  /** Promotion piece type or 0. */
  promo: number;
}

export const typeOf = (code: number): number => code & 7;
export const sideOf = (code: number): Side => (code >> 3) as Side;
export const makeCode = (type: number, side: Side): number => type | (side << 3);
export const fileOf = (sq: number): number => sq & 7;
export const rankOf = (sq: number): number => sq >> 3;
export const other = (side: Side): Side => (side ^ 1) as Side;
export const toSide = (c: ColorChar): Side => (c === 'w' ? 0 : 1);
export const toColor = (s: Side): ColorChar => (s === 0 ? 'w' : 'b');

export const squareName = (sq: number): string => 'abcdefgh'[sq & 7] + ((sq >> 3) + 1);
export const parseSquare = (name: string): number =>
  name.charCodeAt(0) - 97 + (name.charCodeAt(1) - 49) * 8;

export const moveToUci = (m: Move): string =>
  squareName(m.from) + squareName(m.to) + (m.promo ? PIECE_CHARS[m.promo] : '');

export const uciToMove = (uci: string): Move => ({
  from: parseSquare(uci.slice(0, 2)),
  to: parseSquare(uci.slice(2, 4)),
  promo: uci.length > 4 ? PIECE_CHARS.indexOf(uci[4].toLowerCase() as PieceChar) : 0,
});

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function parseFen(fen: string): Position {
  const parts = fen.trim().split(/\s+/);
  const board = new Uint8Array(64);
  const ranks = parts[0].split('/');
  if (ranks.length !== 8) throw new Error('FEN needs eight ranks');
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        file += +ch;
        continue;
      }
      const type = PIECE_CHARS.indexOf(ch.toLowerCase() as PieceChar);
      if (type < 1 || file > 7) throw new Error(`Bad FEN rank "${ranks[r]}"`);
      board[(7 - r) * 8 + file] = makeCode(type, ch === ch.toLowerCase() ? 1 : 0);
      file++;
    }
    if (file !== 8) throw new Error(`Bad FEN rank "${ranks[r]}"`);
  }
  const c = parts[2] ?? '-';
  return {
    board,
    turn: parts[1] === 'b' ? 1 : 0,
    castling:
      (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0),
    ep: parts[3] && parts[3] !== '-' ? parseSquare(parts[3]) : -1,
    half: Number(parts[4] ?? 0) || 0,
    full: Number(parts[5] ?? 1) || 1,
  };
}

export function toFen(pos: Position): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const code = pos.board[r * 8 + f];
      if (!code) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      const ch = PIECE_CHARS[typeOf(code)];
      row += sideOf(code) === 0 ? ch.toUpperCase() : ch;
    }
    if (empty) row += empty;
    rows.push(row);
  }
  const castling =
    (pos.castling & 1 ? 'K' : '') + (pos.castling & 2 ? 'Q' : '') + (pos.castling & 4 ? 'k' : '') + (pos.castling & 8 ? 'q' : '');
  return `${rows.join('/')} ${pos.turn === 0 ? 'w' : 'b'} ${castling || '-'} ${pos.ep >= 0 ? squareName(pos.ep) : '-'} ${pos.half} ${pos.full}`;
}

export const clonePosition = (p: Position): Position => ({ ...p, board: p.board.slice() });

// ---- geometry -----------------------------------------------------------------------------

/** Ray directions as [file step, rank step]. The first four are orthogonal, the rest diagonal. */
export const DIRS: readonly (readonly [number, number])[] = [
  [0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, -1], [-1, 1],
];

function buildLeaps(steps: readonly (readonly [number, number])[]): number[][] {
  return Array.from({ length: 64 }, (_, sq) =>
    steps
      .map(([df, dr]) => [fileOf(sq) + df, rankOf(sq) + dr])
      .filter(([f, r]) => f >= 0 && f < 8 && r >= 0 && r < 8)
      .map(([f, r]) => r * 8 + f),
  );
}

export const KNIGHT_TARGETS = buildLeaps([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
export const KING_TARGETS = buildLeaps(DIRS);

/** RAYS[dir][sq] lists the squares seen from sq in that direction, nearest first. */
export const RAYS: number[][][] = DIRS.map(([df, dr]) =>
  Array.from({ length: 64 }, (_, sq) => {
    const out: number[] = [];
    let f = fileOf(sq) + df;
    let r = rankOf(sq) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      out.push(r * 8 + f);
      f += df;
      r += dr;
    }
    return out;
  }),
);

/** Squares a pawn of `side` on `sq` attacks. */
export const PAWN_ATTACKS: number[][][] = [0, 1].map((side) =>
  Array.from({ length: 64 }, (_, sq) => {
    const r = rankOf(sq) + (side === 0 ? 1 : -1);
    if (r < 0 || r > 7) return [];
    return [fileOf(sq) - 1, fileOf(sq) + 1].filter((f) => f >= 0 && f < 8).map((f) => r * 8 + f);
  }),
);

export const slidesOrthogonally = (type: number): boolean => type === ROOK || type === QUEEN;
export const slidesDiagonally = (type: number): boolean => type === BISHOP || type === QUEEN;
export const isSlider = (type: number): boolean => type === BISHOP || type === ROOK || type === QUEEN;
/** Can a piece of this type slide along direction index `dir`? */
export const slidesAlong = (type: number, dir: number): boolean =>
  dir < 4 ? slidesOrthogonally(type) : slidesDiagonally(type);

/** Squares attacked by the piece on `sq` (own pieces included, as those are "defended"). */
export function attacksFrom(board: Uint8Array, sq: number): number[] {
  const code = board[sq];
  const type = typeOf(code);
  if (type === PAWN) return PAWN_ATTACKS[sideOf(code)][sq];
  if (type === KNIGHT) return KNIGHT_TARGETS[sq];
  if (type === KING) return KING_TARGETS[sq];
  const out: number[] = [];
  for (let d = 0; d < 8; d++) {
    if (!slidesAlong(type, d)) continue;
    for (const t of RAYS[d][sq]) {
      out.push(t);
      if (board[t]) break;
    }
  }
  return out;
}

/** Squares holding pieces of `side` that attack `sq`. */
export function attackersOf(board: Uint8Array, sq: number, side: Side): number[] {
  const out: number[] = [];
  for (const t of PAWN_ATTACKS[other(side)][sq]) if (board[t] === makeCode(PAWN, side)) out.push(t);
  for (const t of KNIGHT_TARGETS[sq]) if (board[t] === makeCode(KNIGHT, side)) out.push(t);
  for (const t of KING_TARGETS[sq]) if (board[t] === makeCode(KING, side)) out.push(t);
  for (let d = 0; d < 8; d++) {
    for (const t of RAYS[d][sq]) {
      const code = board[t];
      if (!code) continue;
      if (sideOf(code) === side && slidesAlong(typeOf(code), d)) out.push(t);
      break;
    }
  }
  return out;
}

export function isAttacked(board: Uint8Array, sq: number, side: Side): boolean {
  for (const t of PAWN_ATTACKS[other(side)][sq]) if (board[t] === makeCode(PAWN, side)) return true;
  for (const t of KNIGHT_TARGETS[sq]) if (board[t] === makeCode(KNIGHT, side)) return true;
  for (const t of KING_TARGETS[sq]) if (board[t] === makeCode(KING, side)) return true;
  for (let d = 0; d < 8; d++) {
    for (const t of RAYS[d][sq]) {
      const code = board[t];
      if (!code) continue;
      if (sideOf(code) === side && slidesAlong(typeOf(code), d)) return true;
      break;
    }
  }
  return false;
}

export const kingSquare = (board: Uint8Array, side: Side): number => board.indexOf(makeCode(KING, side));

export function inCheck(pos: Position, side: Side = pos.turn): boolean {
  const k = kingSquare(pos.board, side);
  return k >= 0 && isAttacked(pos.board, k, other(side));
}

// ---- moves --------------------------------------------------------------------------------

const CASTLE_CLEAR: Record<number, number> = { 0: ~2, 4: ~3, 7: ~1, 56: ~8, 60: ~12, 63: ~4 };

/** Applies a move without checking legality and returns a new position. */
export function applyMove(pos: Position, m: Move): Position {
  const board = pos.board.slice();
  const code = board[m.from];
  const side = sideOf(code);
  const type = typeOf(code);
  const captured = board[m.to];
  board[m.to] = m.promo ? makeCode(m.promo, side) : code;
  board[m.from] = 0;
  let isCapture = captured !== 0;
  if (type === PAWN && m.to === pos.ep && fileOf(m.from) !== fileOf(m.to) && !captured) {
    board[m.to + (side === 0 ? -8 : 8)] = 0;
    isCapture = true;
  }
  if (type === KING && Math.abs(m.to - m.from) === 2 && rankOf(m.to) === rankOf(m.from)) {
    const kingside = m.to > m.from;
    const rookFrom = kingside ? m.from + 3 : m.from - 4;
    const rookTo = kingside ? m.from + 1 : m.from - 1;
    board[rookTo] = board[rookFrom];
    board[rookFrom] = 0;
  }
  let castling = pos.castling;
  if (CASTLE_CLEAR[m.from] !== undefined) castling &= CASTLE_CLEAR[m.from];
  if (CASTLE_CLEAR[m.to] !== undefined) castling &= CASTLE_CLEAR[m.to];
  let ep = -1;
  if (type === PAWN && Math.abs(m.to - m.from) === 16) {
    const target = (m.from + m.to) / 2;
    // Only record the square when a capture is possible, so equal positions share one key.
    if (PAWN_ATTACKS[side][target].some((t) => board[t] === makeCode(PAWN, other(side)))) ep = target;
  }
  return {
    board,
    turn: other(side),
    castling,
    ep,
    half: isCapture || type === PAWN ? 0 : pos.half + 1,
    full: pos.full + (side === 1 ? 1 : 0),
  };
}

function pushPawn(out: Move[], from: number, to: number): void {
  const r = rankOf(to);
  if (r === 0 || r === 7) for (const promo of [QUEEN, KNIGHT, ROOK, BISHOP]) out.push({ from, to, promo });
  else out.push({ from, to, promo: 0 });
}

/** Every move that the pieces can make, including those that leave the own king in check. */
export function pseudoMoves(pos: Position): Move[] {
  const { board, turn } = pos;
  const out: Move[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const code = board[sq];
    if (!code || sideOf(code) !== turn) continue;
    const type = typeOf(code);
    if (type === PAWN) {
      const step = turn === 0 ? 8 : -8;
      const one = sq + step;
      if (one >= 0 && one < 64 && !board[one]) {
        pushPawn(out, sq, one);
        if (rankOf(sq) === (turn === 0 ? 1 : 6) && !board[one + step]) out.push({ from: sq, to: one + step, promo: 0 });
      }
      for (const t of PAWN_ATTACKS[turn][sq]) {
        if ((board[t] && sideOf(board[t]) !== turn) || t === pos.ep) pushPawn(out, sq, t);
      }
      continue;
    }
    for (const t of attacksFrom(board, sq)) {
      if (board[t] && sideOf(board[t]) === turn) continue;
      out.push({ from: sq, to: t, promo: 0 });
    }
    if (type === KING && sq === (turn === 0 ? 4 : 60)) {
      const enemy = other(turn);
      const kingside = pos.castling & (turn === 0 ? 1 : 4);
      const queenside = pos.castling & (turn === 0 ? 2 : 8);
      if ((kingside || queenside) && !isAttacked(board, sq, enemy)) {
        const rook = makeCode(ROOK, turn);
        if (kingside && board[sq + 3] === rook && !board[sq + 1] && !board[sq + 2] && !isAttacked(board, sq + 1, enemy))
          out.push({ from: sq, to: sq + 2, promo: 0 });
        if (queenside && board[sq - 4] === rook && !board[sq - 1] && !board[sq - 2] && !board[sq - 3] && !isAttacked(board, sq - 1, enemy))
          out.push({ from: sq, to: sq - 2, promo: 0 });
      }
    }
  }
  return out;
}

export function isLegal(pos: Position, m: Move): boolean {
  const next = applyMove(pos, m);
  return !inCheck(next, pos.turn);
}

export const legalMoves = (pos: Position): Move[] => pseudoMoves(pos).filter((m) => isLegal(pos, m));

export function isCheckmate(pos: Position): boolean {
  return inCheck(pos) && legalMoves(pos).length === 0;
}

export const isCastling = (pos: Position, m: Move): boolean => typeOf(pos.board[m.from]) === KING && Math.abs(fileOf(m.from) - fileOf(m.to)) === 2;

/** The same position with the other side to move. Null when the side to move is in check. */
export function nullMove(pos: Position): Position | null {
  if (inCheck(pos)) return null;
  const next = clonePosition(pos);
  next.turn = other(pos.turn);
  next.ep = -1;
  return inCheck(next, pos.turn) ? null : next;
}

// ---- material -----------------------------------------------------------------------------

export function material(board: Uint8Array, side: Side): number {
  let sum = 0;
  for (let sq = 0; sq < 64; sq++) {
    const code = board[sq];
    if (code && sideOf(code) === side && typeOf(code) !== KING) sum += VALUE[typeOf(code)];
  }
  return sum;
}

export const materialBalance = (board: Uint8Array, side: Side): number =>
  material(board, side) - material(board, other(side));

export function pieceCount(board: Uint8Array, type: number, side?: Side): number {
  let n = 0;
  for (let sq = 0; sq < 64; sq++) {
    const code = board[sq];
    if (code && typeOf(code) === type && (side === undefined || sideOf(code) === side)) n++;
  }
  return n;
}

/** What `m` captures in `pos`: a piece code or 0. Understands en passant. */
export function capturedBy(pos: Position, m: Move): number {
  if (pos.board[m.to]) return pos.board[m.to];
  if (m.to === pos.ep && typeOf(pos.board[m.from]) === PAWN && fileOf(m.from) !== fileOf(m.to))
    return makeCode(PAWN, other(pos.turn));
  return 0;
}

// ---- static exchange evaluation -------------------------------------------------------------

/** Least valuable piece of the side to move that can legally capture on `sq`, as a move. */
function cheapestCapture(pos: Position, sq: number): Move | null {
  const from = attackersOf(pos.board, sq, pos.turn).sort(
    (a, b) => VALUE[typeOf(pos.board[a])] - VALUE[typeOf(pos.board[b])],
  );
  for (const f of from) {
    const lastRank = rankOf(sq) === (pos.turn === 0 ? 7 : 0);
    const m: Move = { from: f, to: sq, promo: typeOf(pos.board[f]) === PAWN && lastRank ? QUEEN : 0 };
    if (isLegal(pos, m)) return m;
  }
  return null;
}

/** Net material the side to move wins by exchanging on `sq` (never negative: it may decline). */
export function exchangeGain(pos: Position, sq: number): number {
  const m = cheapestCapture(pos, sq);
  if (!m || !pos.board[sq]) return 0;
  return Math.max(0, captureValue(pos, m));
}

/** Net material won by playing capture `m` and then the best exchange on that square. */
export function captureValue(pos: Position, m: Move): number {
  const captured = capturedBy(pos, m);
  const gain = (captured ? VALUE[typeOf(captured)] : 0) + (m.promo ? VALUE[m.promo] - 1 : 0);
  return gain - exchangeGain(applyMove(pos, m), m.to);
}

export interface EnPrise {
  square: number;
  type: number;
  /** Net material the opponent wins by taking it. */
  gain: number;
  /** The capture that wins it. */
  capture: Move;
}

/** Every capture that wins material for the side to move, counting the exchange on that square. */
export function winningCaptures(pos: Position, minGain = 1): EnPrise[] {
  const out: EnPrise[] = [];
  const enemy = other(pos.turn);
  for (let sq = 0; sq < 64; sq++) {
    const code = pos.board[sq];
    if (!code || sideOf(code) !== enemy || typeOf(code) === KING) continue;
    for (const from of attackersOf(pos.board, sq, pos.turn)) {
      const lastRank = rankOf(sq) === (pos.turn === 0 ? 7 : 0);
      const m: Move = { from, to: sq, promo: typeOf(pos.board[from]) === PAWN && lastRank ? QUEEN : 0 };
      if (!isLegal(pos, m)) continue;
      const gain = captureValue(pos, m);
      if (gain >= minGain) out.push({ square: sq, type: typeOf(code), gain, capture: m });
    }
  }
  return out;
}

/** Pieces the side to move can win right now, biggest gain first. */
export function winnablePieces(pos: Position, minGain = 1): EnPrise[] {
  const best = new Map<number, EnPrise>();
  for (const c of winningCaptures(pos, minGain)) if (c.gain > (best.get(c.square)?.gain ?? 0)) best.set(c.square, c);
  return [...best.values()].sort((a, b) => b.gain - a.gain);
}

/** Stable key for a position: board, turn, castling, and en passant only when a capture exists. */
export function positionKey(fen: string): string {
  const pos = parseFen(fen);
  if (pos.ep >= 0 && !PAWN_ATTACKS[other(pos.turn)][pos.ep].some((t) => pos.board[t] === makeCode(PAWN, pos.turn))) pos.ep = -1;
  return toFen(pos).split(' ').slice(0, 4).join(' ');
}
