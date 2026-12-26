/** Quick move notation, for engine lines and for reading games by the thousand. The tests hold it against chess.js. */
import {
  applyMove, attackersOf, capturedBy, fileOf, inCheck, isLegal, KING, legalMoves, PAWN, parseFen, parseSquare, PIECE_CHARS, pseudoMoves, rankOf, squareName,
  toFen, typeOf, uciToMove,
  type Move, type Position,
} from './position';

export function sanFor(pos: Position, m: Move): string {
  const type = typeOf(pos.board[m.from]);
  const next = applyMove(pos, m);
  const end = inCheck(next) ? (legalMoves(next).length ? '+' : '#') : '';
  if (type === KING && Math.abs(fileOf(m.from) - fileOf(m.to)) === 2) return (m.to > m.from ? 'O-O' : 'O-O-O') + end;
  const to = squareName(m.to);
  const takes = capturedBy(pos, m) !== 0;
  if (type === PAWN) return `${takes ? `${squareName(m.from)[0]}x` : ''}${to}${m.promo ? `=${PIECE_CHARS[m.promo].toUpperCase()}` : ''}${end}`;
  const twins = attackersOf(pos.board, m.to, pos.turn).filter((sq) => sq !== m.from && pos.board[sq] === pos.board[m.from] && isLegal(pos, { from: sq, to: m.to, promo: 0 }));
  let from = '';
  if (twins.length) {
    const name = squareName(m.from);
    if (twins.every((sq) => fileOf(sq) !== fileOf(m.from))) from = name[0];
    else if (twins.every((sq) => rankOf(sq) !== rankOf(m.from))) from = name[1];
    else from = name;
  }
  return `${PIECE_CHARS[type].toUpperCase()}${from}${takes ? 'x' : ''}${to}${end}`;
}

const SAN = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?$/;
const typeNamed = (letter: string): number => PIECE_CHARS.indexOf(letter.toLowerCase() as (typeof PIECE_CHARS)[number]);

/** The one legal move that `san` stands for, without its check sign. Null when there is none, when several fit, or when it is written another way. */
export function moveFor(pos: Position, san: string): Move | null {
  let fits: (m: Move) => boolean;
  if (san === 'O-O' || san === 'O-O-O') {
    const step = san === 'O-O' ? 2 : -2;
    fits = (m) => m.to - m.from === step && typeOf(pos.board[m.from]) === KING;
  } else {
    const [, piece, file, rank, square, promoted] = SAN.exec(san) ?? [];
    if (!square) return null;
    const type = piece ? typeNamed(piece) : PAWN;
    const to = parseSquare(square);
    const promo = promoted ? typeNamed(promoted) : 0;
    fits = (m) => m.to === to && m.promo === promo && typeOf(pos.board[m.from]) === type
      && (!file || squareName(m.from)[0] === file) && (!rank || squareName(m.from)[1] === rank);
  }
  const found = pseudoMoves(pos).filter((m) => fits(m) && isLegal(pos, m));
  return found.length === 1 ? found[0] : null;
}

export interface QuickMove {
  uci: string;
  san: string;
  move: Move;
  color: 'w' | 'b';
  /** Position after the move. */
  pos: Position;
}

/** Plays an engine line. It stops when there is no piece to move or a king would be left in check, and does not check more than that. */
export function quickLine(start: Position | string, ucis: readonly string[]): QuickMove[] {
  let pos = typeof start === 'string' ? parseFen(start) : start;
  const out: QuickMove[] = [];
  for (const uci of ucis) {
    const move = uciToMove(uci);
    const code = pos.board[move.from];
    if (!code || code >> 3 !== pos.turn || !isLegal(pos, move)) break;
    const san = sanFor(pos, move);
    const color = pos.turn === 0 ? 'w' : 'b';
    pos = applyMove(pos, move);
    out.push({ uci, san, move, color, pos });
  }
  return out;
}

export const quickFen = (pos: Position): string => toFen(pos);
