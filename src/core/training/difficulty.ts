/**
 * How hard a puzzle from the reader's own games is. Nobody has rated these, so this is an estimate, in two steps:
 *
 * 1. What the position and the move look like is compared with rated puzzles, whose ratings come from thousands of players.
 * 2. Somebody had the position in the game. That the move was missed makes it harder, all the more if the player is strong.
 */
import { AT_THE_BOARD, GOOD_MOVES, HALF, LOOKS, MISSES_BY, PLAIN_CAPTURE, SIGNS, START, UNRATED, type Sign } from '@/config/difficulty';
import { lichessScale } from '@/config/usual';
import {
  applyMove, BISHOP, capturedBy, captureValue, exchangeGain, fileOf, inCheck, isCastling, KING, KNIGHT, legalMoves, materialBalance, nullMove, parseFen, parseSquare, PAWN, QUEEN, rankOf, ROOK, typeOf,
  uciToMove, winnablePieces,
} from '../chess/position';
import { RATING } from '../puzzles/rating';
import { originOf } from '../stats/brief';
import type { GameRecord } from '../types';
import type { Puzzle } from './puzzles';
import { ACCEPT_LOSS, knownAnswer } from './solver';

/** What makes a move easy or hard to find. `moves` is how many there are to find, `mate` whether they end in mate, and `last` where the move before went. */
export function signsOf(fen: string, uci: string, o: { moves: number; mate: boolean; last?: number }): Record<Sign, number> {
  const p = parseFen(fen);
  const m = uciToMove(uci);
  const after = applyMove(p, m);
  const type = typeOf(p.board[m.from]);
  const taken = capturedBy(p, m) > 0;
  const worth = taken ? captureValue(p, m) : 0;
  const check = inCheck(after);
  const legal = legalMoves(p);
  const others = legal.filter((x) => x.from !== m.from || x.to !== m.to || x.promo !== m.promo);
  const men = p.board.reduce((n, c) => n + (c ? 1 : 0), 0);
  const passed = inCheck(p) ? null : nullMove(p);
  const quiet = !check && !taken && !m.promo;
  const is = (x: boolean): number => (x ? 1 : 0);
  const some = (x: number): number => Math.min(8, x) / 4;
  return {
    'mate in 1': is(o.mate && o.moves === 1),
    'mate in 2': is(o.mate && o.moves === 2),
    'mate in 3': is(o.mate && o.moves === 3),
    'mate in 4': is(o.mate && o.moves === 4),
    'mate in 5 or more': is(o.mate && o.moves >= 5),
    'one move': is(!o.mate && o.moves === 1),
    'three moves': is(!o.mate && o.moves === 3),
    'four moves or more': is(!o.mate && o.moves >= 4),
    'check': is(check),
    'winning capture': is(taken && worth >= 1),
    'even capture': is(taken && worth === 0),
    'capture at a loss': is(taken && worth < 0),
    'offer': is(!taken && exchangeGain(after, m.to) >= 1),
    'taking back': is(taken && m.to === o.last),
    'quiet': is(quiet && !o.mate),
    'quiet on the way to mate': is(quiet && o.mate),
    'promotion': is(m.promo === QUEEN),
    'underpromotion': is(m.promo > 0 && m.promo !== QUEEN),
    'castling': is(isCastling(p, m)),
    'en passant': is(type === PAWN && taken && !p.board[m.to]),
    'pawn': is(type === PAWN),
    'knight': is(type === KNIGHT),
    'bishop': is(type === BISHOP),
    'rook': is(type === ROOK),
    'king': is(type === KING),
    'backwards': is((rankOf(m.to) - rankOf(m.from)) * (p.turn === 0 ? 1 : -1) < 0),
    'far': is(Math.max(Math.abs(fileOf(m.to) - fileOf(m.from)), Math.abs(rankOf(m.to) - rankOf(m.from))) >= 4),
    'in check': is(inCheck(p)),
    'choice': Math.log(legal.length) - 3,
    'hardly a choice': is(legal.length <= 3),
    'other checks': some(others.filter((x) => inCheck(applyMove(p, x))).length),
    'other captures': some(others.filter((x) => capturedBy(p, x)).length),
    'something else to take': is(winnablePieces(p).some((x) => x.square !== m.to)),
    'under threat': is(passed !== null && winnablePieces(passed, 2).length > 0),
    'pieces': men / 16 - 1,
    'ending': is(men <= 10),
    'pawn ending': is(p.board.every((c) => !c || typeOf(c) === PAWN || typeOf(c) === KING)),
    'behind': Math.min(9, Math.max(0, -materialBalance(p.board, p.turn))) / 5,
  };
}

/** The rating a puzzle of the database would have if it looked like this. */
export const byLooks = (signs: Record<Sign, number>): number => SIGNS.reduce((sum, s) => sum + signs[s] * LOOKS[s], START);

/** The chance that a player with this rating finds the move of a puzzle with that rating during the game. */
export const foundAtTheBoard = (player: number, puzzle: number): number =>
  (1 - AT_THE_BOARD.slips) / (1 + Math.exp((puzzle - player - AT_THE_BOARD.lead) / AT_THE_BOARD.scale));

type Asked = Pick<Puzzle, 'exercise' | 'answers' | 'index'>;

/** The signs of the engine's first choice. A rated puzzle asks for a whole combination. Here one move is enough, but its point has to be seen. */
export function signsHere(e: Asked['exercise']): Record<Sign, number> {
  const [best] = e.lines;
  const mate = (best.score.mate ?? 0) * (e.side === 'w' ? 1 : -1);
  return signsOf(e.fen, best.pv[0], { moves: mate > 0 ? mate : 2, mate: mate > 0, last: e.lastMove ? parseSquare(e.lastMove.to) : undefined });
}

/** The estimate without knowing who had the position. */
export function atFirstSight({ exercise: e, answers }: Pick<Asked, 'exercise' | 'answers'>): number {
  const signs = signsHere(e);
  // In a trap the first idea fails, so taking something is no matter of course there.
  const plain = e.kind === 'mistake' && (signs['taking back'] || signs['winning capture']);
  return byLooks(signs) + (plain ? PLAIN_CAPTURE : 0) + GOOD_MOVES[Math.max(1, Math.min(GOOD_MOVES.length, answers)) - 1];
}

/** The estimate, and how far to both sides the true difficulty may well be. */
export function difficultyOf(p: Asked, game?: GameRecord): { rating: number; spread: number } {
  const middle = atFirstSight(p);
  const before = game && inTheGame(p, game);
  let [all, sum, squares] = [0, 0, 0];
  for (let d: number = RATING.lowest; d <= RATING.highest; d += 25) {
    const found = before ? foundAtTheBoard(before.rating, d) : 1;
    const weight = Math.exp(-(((d - middle) / MISSES_BY) ** 2) / 2) * (!before || before.found ? found : 1 - found);
    all += weight;
    sum += weight * d;
    squares += weight * d * d;
  }
  const rating = sum / all;
  return { rating: Math.round(rating), spread: Math.round(HALF * Math.sqrt(squares / all - rating * rating)) };
}

/** Who had this position in the game, on the scale of Lichess, and whether they found a good move. Null when the game ended there. */
export function inTheGame({ exercise: e, index }: Pick<Asked, 'exercise' | 'index'>, game: GameRecord): { rating: number; found: boolean } | null {
  const played = game.moves[e.kind === 'trap' ? index + 1 : index]?.uci;
  if (!played) return null;
  const { rating } = e.side === 'w' ? game.white : game.black;
  return {
    rating: rating === null ? UNRATED : originOf(game) === 'chesscom' ? lichessScale(rating) : rating,
    found: e.kind === 'trap' && (knownAnswer(e, played)?.loss ?? 1) <= ACCEPT_LOSS,
  };
}
