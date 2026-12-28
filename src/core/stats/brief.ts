/**
 * A short account of a game, seen from the reader's side. The statistics read thousands of them, so everything that needs
 * the moves is worked out once.
 */
import { PHASE, TIME_PRESSURE } from '@/config/classification';
import { lichessScale } from '@/config/usual';
import { applyMove, BISHOP, isCastling, isCheckmate, KING, KNIGHT, legalMoves, materialBalance, parseFen, PAWN, QUEEN, ROOK, sideOf, toSide, typeOf, uciToMove, VALUE, type Position } from '../chess/position';
import { outcomeFor } from '../import/online';
import type { OpeningBook } from '../openings/book';
import { playedOnChesscom } from '../review/scores';
import type { ColorChar, GameRecord, SpeedClass } from '../types';
import { openingOf } from './explorer';

/** Bump when the meaning of a field changes: stored months are then read again. */
export const BRIEF_VERSION = 1;

/** How a game ended. */
export type Ending = 'mate' | 'resign' | 'time' | 'left' | 'stalemate' | 'repetition' | 'agreed' | 'bare' | 'fifty' | 'other';
export type EndgameKind = 'pawn' | 'minor' | 'rook' | 'queen' | 'mixed';

/** Where it was played. Every site has its own rating scale. */
export type Origin = 'chesscom' | 'lichess' | 'here' | 'other';

export interface ClockUse {
  /** Seconds left after the last own move, and after the opponent's. */
  left: number;
  theirs: number;
  /** The own move with which the clock first ran low, or 0. */
  lowAt: number;
  /** Seconds used for moves 1 to 10, 11 to 25 and from 26 on. */
  spent: [number, number, number];
}

export interface Brief {
  /** The same as in the library. */
  id: string;
  /** When it ended, in milliseconds. */
  at: number;
  from: Origin;
  speed: SpeedClass;
  rated: boolean;
  side: ColorChar;
  outcome: 'win' | 'draw' | 'loss';
  end: Ending;
  mine: number | null;
  theirs: number | null;
  opponent: string;
  url?: string;
  /** Full name from the opening book, or an empty text. */
  opening: string;
  /** The first move of either side: "e4 c5". */
  start: string;
  /** Own moves. */
  moves: number;
  /** Starting time in seconds. */
  base: number | null;
  /** The biggest lead in material that lasted for two moves, and the biggest deficit. In pawns, both 0 or more. */
  lead: number;
  behind: number;
  /** Material at the end, from the own side. */
  final: number;
  castled: 'k' | 'q' | '';
  castledAt: number;
  /** The move after which both queens were gone, or 0. */
  queensOff: number;
  /** The kind of endgame that lasted longest, when there was one. */
  endgame: EndgameKind | '';
  clock: ClockUse | null;
  /** Accuracies that Chess.com worked out: own, then the opponent's. */
  site?: [number, number];
}

/** Half-moves that an advantage has to last. Shorter ones are the middle of an exchange. */
const LASTING = 4;
/** Less is enough when the game ended because of it. */
const LASTING_AT_END = 2;
/** Half-moves that make an endgame worth counting. */
const ENDGAME_MIN = 6;
/** Where the opening moves and the middle part end, in full moves. */
export const STAGES = [10, 25] as const;

/** What stands on the board besides kings and pawns, as a kind of endgame. Null when there is too much for one. */
function endgameOf(board: Uint8Array): EndgameKind | null {
  const value = [0, 0];
  let [minors, rooks, queens] = [0, 0, 0];
  for (const code of board) {
    const type = typeOf(code);
    if (!code || type === PAWN || type === KING) continue;
    value[sideOf(code)] += VALUE[type];
    if (type === KNIGHT || type === BISHOP) minors++;
    else if (type === ROOK) rooks++;
    else queens++;
  }
  if (Math.max(...value) > PHASE.endgameMaterial) return null;
  if (!minors && !rooks && !queens) return 'pawn';
  if (!rooks && !queens) return 'minor';
  if (!minors && !queens) return 'rook';
  if (!minors && !rooks) return 'queen';
  return 'mixed';
}

/** The biggest value that was held for a while. Zero when there was none. A queen given up for mate is no lead for the other side. */
function held(values: readonly number[], decided: boolean): number {
  let best = 0;
  for (let i = 0; i < values.length; i++) {
    const part = values.slice(i, i + LASTING);
    if (part.length < (decided ? LASTING_AT_END : LASTING)) break;
    best = Math.max(best, Math.min(...part));
  }
  return best;
}

/** How it ended: from the words in the file, and otherwise from the last position. */
function endingOf(game: GameRecord, last: Position, repeated: boolean): Ending {
  // "Ada won on time". A player may well be called "timeout", so the names go first.
  const text = [game.white.name, game.black.name].reduce((t, name) => t.replace(name.toLowerCase(), ''), (game.termination ?? game.headers.Termination ?? '').toLowerCase());
  const drawn = game.result === '1/2-1/2';
  if (/abandon|disconnect/.test(text)) return 'left';
  if (/\btime\b|forfeit|timeout/.test(text) && !/insufficient/.test(text)) return 'time';
  if (/checkmate/.test(text)) return 'mate';
  if (/resign/.test(text)) return 'resign';
  if (/stalemate/.test(text)) return 'stalemate';
  if (/repetition/.test(text)) return 'repetition';
  if (/insufficient/.test(text)) return 'bare';
  if (/50|fifty/.test(text)) return 'fifty';
  if (/agree/.test(text)) return 'agreed';
  if (!drawn) return isCheckmate(last) ? 'mate' : 'resign';
  if (!legalMoves(last).length) return 'stalemate';
  if (last.half >= 100) return 'fifty';
  if (repeated) return 'repetition';
  return last.board.every((c) => !c || typeOf(c) === KING || typeOf(c) === KNIGHT || typeOf(c) === BISHOP) ? 'bare' : 'agreed';
}

/** Seconds under which a clock counts as low, the same as in the review. */
export const lowClock = (base: number): number => Math.min(TIME_PRESSURE.maxSeconds, Math.max(TIME_PRESSURE.minSeconds, base * TIME_PRESSURE.share));

function clockUse(game: GameRecord, side: 0 | 1, first: 0 | 1): ClockUse | null {
  const { base, speed } = game.timeControl;
  const { moves } = game;
  if (base === null || speed === 'correspondence') return null;
  const mine = moves.filter((_, i) => ((i + first) & 1) === side);
  const theirs = moves.filter((_, i) => ((i + first) & 1) !== side);
  if (!mine.length || mine.some((m) => m.clock === undefined)) return null;
  const spent: [number, number, number] = [0, 0, 0];
  mine.forEach((m, i) => { spent[i < STAGES[0] ? 0 : i < STAGES[1] ? 1 : 2] += m.spent ?? 0; });
  return {
    left: mine.at(-1)!.clock!, theirs: theirs.at(-1)?.clock ?? base,
    // Low before a move: the clock after the one before it.
    lowAt: mine.slice(0, -1).findIndex((m) => m.clock! < lowClock(base)) + 1,
    spent: spent.map((s) => Math.round(s)) as [number, number, number],
  };
}

export const originOf = (game: GameRecord): Origin => (game.source === 'played' ? 'here' : playedOnChesscom(game) ? 'chesscom'
  : game.source === 'lichess' || [game.headers.Site, game.url].some((s) => /(^|[/.])lichess\.org\b/i.test(s ?? '')) ? 'lichess' : 'other');

/** The own rating on the scale of the usual numbers, or null when it isn't known. */
export const levelIn = (b: Pick<Brief, 'mine' | 'from'>): number | null => (b.mine === null ? null : b.from === 'chesscom' ? lichessScale(b.mine) : b.mine);

export interface BriefExtra {
  /** Chess.com sorts speeds by its own rules, and ratings go with them. */
  speed?: SpeedClass;
  rated?: boolean;
  /** Chess.com's accuracies for White and Black. */
  accuracies?: { white: number; black: number };
}

/** Null for a game without a known side or result, and for one without moves. */
export function briefOf(game: GameRecord, book: OpeningBook | null, extra: BriefExtra = {}): Brief | null {
  const color = game.userColor;
  if (!color || !game.moves.length) return null;
  const outcome = outcomeFor(game, color);
  if (outcome === 'unknown') return null;
  const side = toSide(color);
  let pos = parseFen(game.initialFen);
  const first = pos.turn;
  const balance: number[] = [];
  const kinds = new Map<EndgameKind, number>();
  const key = (p: Position): string => `${p.board.join()} ${p.turn} ${p.castling}`;
  const seen = new Map([[key(pos), 1]]);
  let repeated = false;
  let [castled, castledAt, queensOff]: [Brief['castled'], number, number] = ['', 0, 0];
  for (const [i, m] of game.moves.entries()) {
    const move = uciToMove(m.uci);
    if (pos.turn === side && !castled && isCastling(pos, move)) {
      castled = (move.to & 7) === 6 ? 'k' : 'q';
      castledAt = pos.full;
    }
    const { full } = pos;
    pos = applyMove(pos, move);
    balance.push(materialBalance(pos.board, side));
    if (!queensOff && !pos.board.some((c) => typeOf(c) === QUEEN)) queensOff = full;
    const kind = endgameOf(pos.board);
    if (kind) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    if (game.result === '1/2-1/2') {
      const times = (seen.get(key(pos)) ?? 0) + 1;
      seen.set(key(pos), times);
      if (i === game.moves.length - 1) repeated = times >= 3;
    }
  }
  const longest = [...kinds].sort((a, b) => b[1] - a[1])[0];
  const lasted = [...kinds.values()].reduce((a, b) => a + b, 0) >= ENDGAME_MIN;
  const [me, them] = color === 'w' ? [game.white, game.black] : [game.black, game.white];
  const { url } = game;
  const event = game.headers.Event ?? '';
  return {
    id: game.id, at: game.playedAt, from: originOf(game), speed: extra.speed ?? game.timeControl.speed,
    rated: extra.rated ?? (game.source !== 'played' && !/\bcasual\b/i.test(event) && me.rating !== null),
    side: color, outcome, end: endingOf(game, pos, repeated), mine: me.rating, theirs: them.rating, opponent: them.name, ...(url ? { url } : {}),
    opening: (book ? openingOf(game, book)?.name : undefined) ?? '',
    start: game.initialFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') ? game.moves.slice(0, 2).map((m) => m.san).join(' ') : '',
    moves: game.moves.filter((_, i) => ((i + first) & 1) === side).length,
    base: game.timeControl.speed === 'correspondence' ? null : game.timeControl.base,
    lead: held(balance, outcome === 'win'), behind: held(balance.map((b) => -b), outcome === 'loss'), final: balance.at(-1)!,
    castled, castledAt, queensOff, endgame: lasted && longest ? longest[0] : '',
    clock: clockUse(game, side, first),
    ...(extra.accuracies ? { site: color === 'w' ? [extra.accuracies.white, extra.accuracies.black] : [extra.accuracies.black, extra.accuracies.white] } : {}),
  };
}
