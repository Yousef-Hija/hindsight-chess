/** Playing an ending out: random starts, what a move does to the result, and the toughest answers. */
import { applyMove, inCheck, legalMoves, makeCode, moveToUci, other, parseFen, PAWN, KING, sideOf, toFen, toSide, typeOf, KNIGHT, BISHOP, ROOK, QUEEN, type Move, type Position } from '@/core/chess/position';
import type { Ending, Stage } from './catalog';
import { mateIn, menOf, type Material } from './tables';

export type Random = () => number;
const pick = <T>(all: readonly T[], rnd: Random): T => all[Math.floor(rnd() * all.length)];

/** Whether the reader still gets what the ending asks for. Undefined: no table knows. */
function keepsIn(pos: Position, e: Ending): boolean | undefined {
  const n = mateIn(pos);
  return n === undefined ? undefined : (n !== null) === (e.goal !== 'draw');
}
/** The tables of an ending know this position. */
export const isKnown = (e: Ending, fen: string): boolean => {
  const { material } = menOf(parseFen(fen));
  return material ? (e.tables?.includes(material) ?? false) : mateIn(parseFen(fen)) !== undefined;
};

const MAN: Record<string, number> = { P: PAWN, N: KNIGHT, B: BISHOP, R: ROOK, Q: QUEEN };

/** Puts the men on random squares. Null if that is not a position. */
function scatter(material: Material, turn: 0 | 1, rnd: Random): Position | null {
  const board = new Uint8Array(64);
  const men = [makeCode(KING, 0), makeCode(KING, 1), ...[...material.replace(' ', '')].map((c) => makeCode(MAN[c.toUpperCase()], c === c.toUpperCase() ? 0 : 1))];
  for (const code of men) {
    const pawn = typeOf(code) === PAWN;
    const sq = pawn ? 8 + Math.floor(rnd() * 40) : Math.floor(rnd() * 64);
    if (board[sq]) return null;
    board[sq] = code;
  }
  const pos: Position = { ...parseFen('8/8/8/8/8/8/8/8 w - - 0 1'), board, turn };
  const [w, k] = [board.indexOf(men[0]), board.indexOf(men[1])];
  if (Math.max(Math.abs((w & 7) - (k & 7)), Math.abs((w >> 3) - (k >> 3))) < 2 || inCheck(pos, other(turn))) return null;
  return pos;
}

export interface Start {
  fen: string;
  /** Moves to mate with best play. */
  n: number | null;
}

/** A random start for one stage of an ending. */
export function randomStart(e: Ending, stage: Stage, rnd: Random): Start {
  const { material, single } = e.random!;
  const turn = toSide(e.side);
  for (;;) {
    const pos = scatter(material, turn, rnd);
    if (!pos || inCheck(pos)) continue;
    const n = mateIn(pos)!;
    if (e.goal === 'draw' ? n !== null : n === null || n < stage.from || n > stage.to) continue;
    const moves = legalMoves(pos);
    // A piece that hangs is no exercise.
    if (e.goal === 'alone' && moves.some((m) => pos.board[m.to] && keepsIn(applyMove(pos, m), e))) continue;
    if (single) {
      const right = moves.filter((m) => keepsIn(applyMove(pos, m), e));
      // One right move among several, and not simply taking something.
      if (right.length !== 1 || moves.length < 3 || pos.board[right[0].to]) continue;
    }
    return { fen: toFen(pos), n };
  }
}

export interface Look {
  /** The reader still gets there. */
  keeps: boolean;
  /** Moves to mate with best play, if that is the point. */
  n: number | null;
}

/** What a position is worth to the reader, from the tables. */
export function look(e: Ending, fen: string): Look {
  const pos = parseFen(fen);
  return { keeps: keepsIn(pos, e) === true, n: mateIn(pos) ?? null };
}

/** Moves with which the side to move holds, and how many it has. */
const holding = (pos: Position, e: Ending): number => legalMoves(pos).reduce((n, m) => n + (keepsIn(applyMove(pos, m), e) ? 1 : 0), 0);
const placeKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/**
 * The answer of the reader's opponent. Against a win: the longest way to the mate. Against a defence: the move after which
 * the fewest replies hold, without giving anything away and without going in circles.
 */
export function toughest(e: Ending, fens: readonly string[], rnd: Random): string {
  const pos = parseFen(fens.at(-1)!);
  const moves = legalMoves(pos);
  const best = (value: (m: Move) => number): string => {
    const rated = moves.map((m) => ({ m, v: value(m) }));
    const top = Math.max(...rated.map((x) => x.v));
    return moveToUci(pick(rated.filter((x) => x.v === top), rnd).m);
  };
  // No table for what comes after the move, such as a promotion to a piece nobody expects: treat it as an escape.
  if (e.goal !== 'draw') return best((m) => mateIn(applyMove(pos, m)) ?? 1000);
  const seen = new Set(fens.map(placeKey));
  return best((m) => {
    const next = applyMove(pos, m);
    const n = mateIn(next);
    if (typeof n === 'number') return 2000 - n;
    const replies = legalMoves(next);
    if (!replies.length) return -900;
    const loses = replies.some((r) => next.board[r.to] && menOf(applyMove(next, r)).name.startsWith(' ') || menOf(applyMove(next, r)).name === '');
    return (loses ? -500 : 0) - holding(next, e) * 10 - (seen.has(placeKey(toFen(next))) ? 45 : 0);
  });
}

/** The reader's best move: the shortest way to the mate, or the defence that stays the safest. */
export function bestMove(e: Ending, fen: string): { uci: string; n: number | null } | null {
  const pos = parseFen(fen);
  const right = legalMoves(pos).map((m) => ({ m, next: applyMove(pos, m) })).filter((x) => keepsIn(x.next, e));
  if (!right.length) return null;
  if (e.goal !== 'draw') {
    const rated = right.map((x) => ({ uci: moveToUci(x.m), n: mateIn(x.next)! }));
    // A pawn that can queen should, even if another move mates sooner.
    const queens = e.goal === 'queen' ? rated.filter((x) => x.uci.length > 4) : [];
    return (queens.length ? queens : rated).reduce((a, b) => (b.n < a.n ? b : a));
  }
  const safety = (next: Position): number => {
    const replies = legalMoves(next);
    return replies.length ? Math.min(...replies.map((r) => { const p = applyMove(next, r); return legalMoves(p).length ? holding(p, e) : 100; })) : 200;
  };
  return { uci: moveToUci(right.map((x) => ({ m: x.m, v: safety(x.next) })).reduce((a, b) => (b.v > a.v ? b : a)).m), n: null };
}

/** What the opponent answers in the main line, if the game has followed it so far. */
export const fromLine = (e: Ending, played: readonly string[]): string | null =>
  e.line && played.length < e.line.length && played.every((m, i) => m === e.line![i]) ? e.line[played.length] : null;

/** Why a game is over by the rules. */
export type RuleEnd = 'mate' | 'mated' | 'stalemate' | 'material' | 'repetition' | 'fifty';

/** The rules that end a game, seen from the reader's side. `fens`: every position from the start on. */
export function ruleEnd(fens: readonly string[], side: Ending['side']): RuleEnd | null {
  const pos = parseFen(fens.at(-1)!);
  if (!legalMoves(pos).length) return !inCheck(pos) ? 'stalemate' : pos.turn === toSide(side) ? 'mated' : 'mate';
  const { name } = menOf(pos);
  if (/^[BN]?$/.test(name) || /^ [bn]$/.test(name)) return 'material';
  const here = placeKey(fens.at(-1)!);
  if (fens.filter((f) => placeKey(f) === here).length >= 3) return 'repetition';
  return pos.half >= 100 ? 'fifty' : null;
}

const pieces = (pos: Position, side: 0 | 1): number => pos.board.reduce((n, code) => n + (code && sideOf(code) === side && typeOf(code) !== PAWN && typeOf(code) !== KING ? 1 : 0), 0);
const men = (pos: Position, side: 0 | 1): number => pos.board.reduce((n, code) => n + (code && sideOf(code) === side ? 1 : 0), 0);

/** The reader has got what the ending asks for, given that the result still holds. Only looked at when the reader is to move. */
export function reachedGoal(e: Ending, start: string, fen: string): boolean {
  const own = toSide(e.side);
  const pos = parseFen(fen);
  if (e.goal === 'draw' || e.goal === 'mate') return false;
  return (e.goal === 'queen' && pieces(pos, own) > pieces(parseFen(start), own)) || (men(pos, other(own)) === 1 && pieces(pos, own) > 0);
}
