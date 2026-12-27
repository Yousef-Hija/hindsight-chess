/**
 * Composes proof games: positions that exactly one game of a given length leads to. Plays short games by chance and keeps the
 * end position if no other game of that length, and no shorter one, gets there:
 *
 *   npx tsx scripts/problems/proof.ts <half-moves> <seconds> <seed> > proof8-1.jsonl
 */
import {
  applyMove, BISHOP, capturedBy, fileOf, inCheck, isCastling, KING, KNIGHT, KNIGHT_TARGETS, legalMoves, moveToUci, other, parseFen, PAWN, QUEEN, rankOf, ROOK, sideOf, START_FEN, toFen, typeOf,
  type Position, type Side,
} from '../../src/core/chess/position';

const [plies, seconds, seed] = process.argv.slice(2).map(Number);
let state = (seed * 9_176_431 + plies * 271 + 17) % 2_147_483_647;
const rnd = (): number => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647;

// ---- fewest moves from square to square on an empty board ------------------------------------------------------

const KNIGHT_MOVES = Array.from({ length: 64 }, (_, from) => {
  const far = new Array<number>(64).fill(99);
  far[from] = 0;
  for (let edge = [from]; edge.length;) {
    const next: number[] = [];
    for (const a of edge) for (const b of KNIGHT_TARGETS[a]) if (far[b] === 99) { far[b] = far[a] + 1; next.push(b); }
    edge = next;
  }
  return far;
});
const NEVER = 99;
const isDark = (sq: number): number => (fileOf(sq) + rankOf(sq)) % 2;

function steps(type: number, side: Side, from: number, to: number): number {
  const df = Math.abs(fileOf(from) - fileOf(to));
  const dr = Math.abs(rankOf(from) - rankOf(to));
  if (from === to) return 0;
  if (type === KNIGHT) return KNIGHT_MOVES[from][to];
  if (type === BISHOP) return isDark(from) !== isDark(to) ? NEVER : df === dr ? 1 : 2;
  if (type === ROOK) return !df || !dr ? 1 : 2;
  if (type === QUEEN) return !df || !dr || df === dr ? 1 : 2;
  if (type === KING) return Math.max(df, dr);
  const up = side === 0 ? rankOf(to) - rankOf(from) : rankOf(from) - rankOf(to);
  if (up < 1 || df > up) return NEVER;
  const home = rankOf(from) === (side === 0 ? 1 : 6);
  return home && up >= 2 && df <= up - 2 ? up - 1 : up;
}

/** At least so many moves does a side need to fill its places in the target. */
function needs(pos: Position, target: Uint8Array, side: Side): number {
  const { board } = pos;
  const own: number[] = [];
  const holes: number[] = [];
  let [here, there] = [0, 0];
  for (let sq = 0; sq < 64; sq++) {
    if (board[sq] && sideOf(board[sq]) === side) { own.push(sq); here++; }
    if (target[sq] && sideOf(target[sq]) === side) { there++; if (board[sq] !== target[sq]) holes.push(sq); }
  }
  if (here < there) return NEVER;
  let sum = 0;
  const home = side === 0 ? 0 : 56;
  for (const hole of holes) {
    const type = typeOf(target[hole]);
    let least = NEVER;
    for (const from of own) {
      const t = typeOf(board[from]);
      if (t === type) least = Math.min(least, steps(type, side, from, hole));
      else if (t === PAWN && type !== KING && type !== PAWN) {
        const up = side === 0 ? 7 - rankOf(from) : rankOf(from);
        least = Math.min(least, up - (rankOf(from) === (side === 0 ? 1 : 6) ? 1 : 0));
      }
    }
    // Castling brings two men to their places at once.
    const rights = pos.castling & (side === 0 ? 3 : 12);
    if (rights && type === KING && (hole === home + 6 || hole === home + 2)) least = Math.min(least, 1);
    if (rights && type === ROOK && (hole === home + 5 || hole === home + 3)) least = 0;
    sum += least;
    if (sum >= NEVER) return NEVER;
  }
  return sum;
}

const men = (board: Uint8Array, side: Side): number => { let n = 0; for (let sq = 0; sq < 64; sq++) if (board[sq] && sideOf(board[sq]) === side) n++; return n; };

/** Games of exactly so many half-moves to the target, no more than `limit`. */
function games(target: Uint8Array, length: number, limit: number): string[][] {
  const out: string[][] = [];
  const line: string[] = [];
  const dead = new Set<string>();
  const wanted = [men(target, 0), men(target, 1)];
  const walk = (pos: Position, left: number): boolean => {
    if (!left) {
      for (let sq = 0; sq < 64; sq++) if (pos.board[sq] !== target[sq]) return false;
      out.push([...line]);
      return true;
    }
    // Moves left for the side to move, and for the other one.
    const mine = (left + 1) >> 1;
    const theirs = left >> 1;
    const { turn } = pos;
    if (needs(pos, target, turn) > mine || needs(pos, target, other(turn)) > theirs) return false;
    // Whoever has too many men needs the other side to take them.
    if (men(pos.board, other(turn)) - wanted[other(turn)] > mine || men(pos.board, turn) - wanted[turn] > theirs) return false;
    const key = left > 2 ? `${left}${toFen(pos).split(' ', 4).join(' ')}` : '';
    if (key && dead.has(key)) return false;
    let found = false;
    for (const m of legalMoves(pos)) {
      line.push(moveToUci(m));
      if (walk(applyMove(pos, m), left - 1)) found = true;
      line.pop();
      if (out.length >= limit) return true;
    }
    if (!found && key) dead.add(key);
    return found;
  };
  walk(parseFen(START_FEN), length);
  return out;
}

// ---- playing by chance --------------------------------------------------------------------------------------------

/** A game in which something happens: captures and checks are likely, and so is a move with a man that has moved before. */
function playout(): { line: string[]; end: Position } {
  let pos = parseFen(START_FEN);
  const line: string[] = [];
  const active = new Set<number>();
  for (let i = 0; i < plies; i++) {
    const moves = legalMoves(pos);
    if (!moves.length) break;
    const weights = moves.map((m) => (capturedBy(pos, m) ? 7 : 1) * (inCheck(applyMove(pos, m)) ? 6 : 1) * (active.has(m.from) ? 2.5 : 1) * (isCastling(pos, m) ? 12 : 1) * (m.promo ? 8 : 1));
    let at = rnd() * weights.reduce((a, b) => a + b, 0);
    let k = 0;
    while (k < moves.length - 1 && (at -= weights[k]) > 0) k++;
    const m = moves[k];
    active.delete(m.from);
    active.add(m.to);
    line.push(moveToUci(m));
    pos = applyMove(pos, m);
  }
  return { line, end: pos };
}

const START = parseFen(START_FEN);
const deadline = performance.now() + seconds * 1000;
const seen = new Set<string>();
let [tried, made] = [0, 0];
while (performance.now() < deadline) {
  const { line, end } = playout();
  if (line.length < plies) continue;
  const target = toFen(end).split(' ')[0];
  if (seen.has(target)) continue;
  seen.add(target);
  // Moves that the position doesn't show: the surprise in a proof game.
  const hidden = (plies + 1 >> 1) - needs(START, end.board, 0) + (plies >> 1) - needs(START, end.board, 1);
  if (hidden < (plies < 6 ? 0 : 1)) continue;
  tried++;
  if (games(end.board, plies, 2).length !== 1) continue;
  let shorter = false;
  for (let n = plies - 1; n > 0 && !shorter; n--) shorter = games(end.board, n, 1).length > 0;
  if (shorter) continue;
  made++;
  const taken = 32 - men(end.board, 0) - men(end.board, 1);
  process.stdout.write(`${JSON.stringify({ recipe: `proof${plies}`, fen: `${target} ${plies % 2 ? 'b' : 'w'} - - 0 1`, line, hidden, taken, special: line.filter((u, i) => u.length > 4 || (/^(e1[cg]1|e8[cg]8)$/.test(u) && i > 5)).length })}\n`);
}
process.stderr.write(`proof${plies} ${seed}: ${made} of ${tried}\n`);
