/**
 * Finds motifs in the solution of a puzzle that the Lichess database does not tag. Works on the moves alone,
 * without an engine: every line has already been proved best by the people who made the database.
 */
import {
  applyMove, attackersOf, attacksFrom, BISHOP, capturedBy, exchangeGain, fileOf, inCheck, isAttacked, KING, KING_TARGETS, kingSquare, KNIGHT, legalMoves,
  materialBalance, other, parseFen, PAWN, QUEEN, rankOf, ROOK, typeOf, sideOf, uciToMove, VALUE, winnablePieces,
  type Move, type Position, type Side,
} from '../chess/position';

/** Tags worked out here. The others come with the puzzle. */
export type FoundTag =
  | 'material' | 'overloading' | 'desperado' | 'perpetual' | 'stalemate' | 'queenSacrifice' | 'exchangeSacrifice' | 'greekGift' | 'windmill' | 'kingHunt'
  | 'corridorMate' | 'twoRooksMate' | 'queenRookMate' | 'queenBishopMate' | 'queenKnightMate' | 'matingNet' | 'opposition' | 'pawnRace' | 'openingTrap';

export interface SolutionLine {
  /** Before every move, and after the last one. */
  positions: Position[];
  /** The first move is the opponent's. After that the solver has every other one. */
  moves: Move[];
  solver: Side;
}

export function lineOf(fen: string, ucis: readonly string[]): SolutionLine {
  const positions = [parseFen(fen)];
  const moves = ucis.map(uciToMove);
  for (const m of moves) positions.push(applyMove(positions[positions.length - 1], m));
  return { positions, moves, solver: other(positions[0].turn) };
}

const valueOf = (code: number): number => (code ? VALUE[typeOf(code)] : 0);

/** Indexes of the solver's moves. */
const own = (l: SolutionLine): number[] => l.moves.map((_, i) => i).filter((i) => i % 2 === 1);

const takes = (l: SolutionLine, i: number): number => (i < l.moves.length ? capturedBy(l.positions[i], l.moves[i]) : 0);

/** One defender has two jobs: it takes back on one square and has to leave the other. */
function overloading(l: SolutionLine): boolean {
  return own(l).some((i) => {
    const [first, back, second] = [l.moves[i], l.moves[i + 1], l.moves[i + 2]];
    if (!second || !takes(l, i) || back.to !== first.to || second.to === first.to) return false;
    const before = l.positions[i].board;
    // The defender guarded the second square before it was called away, and does so no longer.
    if (typeOf(before[back.from]) === KING || !attacksFrom(before, back.from).includes(second.to)) return false;
    const after = l.positions[i + 2].board;
    if (attacksFrom(after, back.to).includes(second.to)) return false;
    const prize = takes(l, i + 2);
    return isMate(l.positions[i + 3]) || (valueOf(prize) >= 3 && before[second.to] === prize && valueOf(prize) > (isAttacked(after, second.to, other(l.solver)) ? valueOf(after[second.from]) : 0));
  });
}

/** A piece that is lost anyway takes what it can first. */
function desperado(l: SolutionLine): boolean {
  return own(l).some((i) => {
    const m = l.moves[i];
    const p = l.positions[i];
    const type = typeOf(p.board[m.from]);
    const prize = takes(l, i);
    if (!prize || type === PAWN || type === KING || l.moves[i + 1]?.to !== m.to) return false;
    // It hangs where it stands, and it goes for less than it is worth.
    if (exchangeGain({ ...p, turn: other(l.solver), ep: -1 }, m.from) < 2 || valueOf(prize) >= VALUE[type]) return false;
    // Afterwards the solver takes something that was already hanging before.
    const next = l.moves[i + 2];
    return Boolean(next) && next.to !== m.to && takes(l, i + 2) !== 0 && p.board[next.to] === takes(l, i + 2) && valueOf(takes(l, i + 2)) >= 3
      && attackersOf(p.board, next.to, l.solver).includes(next.from);
  });
}

export const isMate = (p: Position | undefined): boolean => p !== undefined && inCheck(p) && !legalMoves(p).length;

/** Far behind for good, and yet it is a draw: then the checks must go on forever. */
function perpetual(l: SolutionLine): boolean {
  const end = l.positions[l.positions.length - 1];
  if (l.moves.length < 4 || !inCheck(end) || !own(l).every((i) => inCheck(l.positions[i + 1]) || takes(l, i))) return false;
  const behind = materialBalance(end.board, l.solver);
  return behind <= -3 && legalMoves(end).some((m) => {
    const next = applyMove(end, m);
    const lost = valueOf(capturedBy(end, m));
    return behind - lost + (winnablePieces(next)[0]?.gain ?? 0) <= -3 && !legalMoves(next).some((x) => x.promo > 0);
  });
}

/** The solver offers something that must not be taken, because the solver would have no move left. Or there is none left already. */
const stalemate = (l: SolutionLine): boolean =>
  own(l).some((i) => {
    const p = l.positions[i + 1];
    const replies = legalMoves(p);
    if (!replies.length) return !inCheck(p);
    return replies.some((m) => {
      if (m.promo && m.promo !== QUEEN) return false;
      const next = applyMove(p, m);
      return !inCheck(next) && !legalMoves(next).length;
    });
  });

/** What the solver gives up in one go: the piece lost, and what came in for it right before and right after. */
function gives(l: SolutionLine, type: number): boolean {
  return own(l).some((i) => {
    const lost = takes(l, i + 1);
    if (typeOf(lost) !== type || i + 2 >= l.moves.length) return false;
    const paid = valueOf(takes(l, i)) + valueOf(takes(l, i + 2)) + (l.moves[i + 2].promo ? 8 : 0);
    if (type === QUEEN) return paid <= 6;
    // The exchange: a rook for a minor piece, or for the pawn in front of one.
    const taker = typeOf(l.positions[i + 1].board[l.moves[i + 1].from]);
    return paid <= 3 && (typeOf(takes(l, i)) === KNIGHT || typeOf(takes(l, i)) === BISHOP || taker === KNIGHT || taker === BISHOP);
  });
}

/** After the gift, the knight or the queen comes with check. */
const follows = (l: SolutionLine, i: number): boolean =>
  i < l.moves.length && inCheck(l.positions[i + 1]) && !takes(l, i)
  && (typeOf(l.positions[i].board[l.moves[i].from]) === KNIGHT || (typeOf(l.positions[i].board[l.moves[i].from]) === QUEEN && fileOf(l.moves[i].to) === 7));

/** The bishop gives itself up for the pawn in front of the castled king. */
function greekGift(l: SolutionLine): boolean {
  const [target, home] = l.solver === 0 ? [55, 62] : [15, 6];
  return own(l).some((i) => {
    const m = l.moves[i];
    const { board } = l.positions[i];
    return m.to === target && typeOf(board[m.from]) === BISHOP && typeOf(board[target]) === PAWN && kingSquare(board, other(l.solver)) === home
      && l.moves[i + 1]?.to === target && follows(l, i + 2);
  });
}

/** One piece checks, moves off with a discovered check, and comes back to check again. */
const windmill = (l: SolutionLine): boolean =>
  own(l).some((i) => {
    const [first, away, back] = [l.moves[i], l.moves[i + 2], l.moves[i + 4]];
    if (!back || away.from !== first.to || back.from !== away.to || back.to !== first.to) return false;
    const after = l.positions[i + 3];
    return inCheck(l.positions[i + 1]) && inCheck(l.positions[i + 5]) && attackersOf(after.board, kingSquare(after.board, other(l.solver)), l.solver).some((sq) => sq !== away.to);
  });

/** Checks drive the king across the board. */
function kingHunt(l: SolutionLine): boolean {
  const them = other(l.solver);
  const steps = l.moves.filter((m, i) => i % 2 === 0 && i > 0 && typeOf(l.positions[i].board[m.from]) === KING && inCheck(l.positions[i])).length;
  if (steps < 3) return false;
  const [from, to] = [kingSquare(l.positions[1].board, them), kingSquare(l.positions[l.positions.length - 1].board, them)];
  return Math.max(Math.abs(fileOf(from) - fileOf(to)), Math.abs(rankOf(from) - rankOf(to))) >= 3;
}

/** The pieces a mate can't do without: the one that checks, and those that alone keep a square from the king or guard the checker. */
function mateTeam(p: Position, solver: Side): { checker: number; team: Set<number>; lane: boolean } | null {
  const king = kingSquare(p.board, other(solver));
  const checkers = attackersOf(p.board, king, solver);
  if (checkers.length !== 1) return null;
  const [checker] = checkers;
  // Without the king in the way, so squares behind it count as covered.
  const open = p.board.slice();
  open[king] = 0;
  const team = new Set([checker]);
  const [df, dr] = [Math.sign(fileOf(checker) - fileOf(king)), Math.sign(rankOf(checker) - rankOf(king))];
  const slides = typeOf(p.board[checker]) !== KNIGHT && typeOf(p.board[checker]) !== PAWN;
  let blocked = 0;
  let lane = slides && (df === 0 || dr === 0);
  for (const sq of KING_TARGETS[king]) {
    const [f, r] = [fileOf(sq) - fileOf(king), rankOf(sq) - rankOf(king)];
    const onLine = slides && f * dr === r * df;
    const code = p.board[sq];
    if (code && sideOf(code) !== solver) {
      if (!onLine) blocked++;
      continue;
    }
    // A piece next to the king has to be guarded.
    const board = code ? open.slice() : open;
    if (code) board[sq] = 0;
    const guards = attackersOf(board, sq, solver).filter((g) => g !== sq);
    if (guards.length === 1) team.add(guards[0]);
    if (!onLine) lane = false;
  }
  return { checker, team, lane: lane && blocked >= 2 };
}

const TEAMS: [FoundTag, number, number][] = [['twoRooksMate', ROOK, ROOK], ['queenRookMate', QUEEN, ROOK], ['queenBishopMate', QUEEN, BISHOP], ['queenKnightMate', QUEEN, KNIGHT]];

function mateTags(l: SolutionLine): FoundTag[] {
  const end = l.positions[l.positions.length - 1];
  if (!isMate(end)) return [];
  const out: FoundTag[] = [];
  if (own(l).slice(0, -1).some((i) => !inCheck(l.positions[i + 1]) && !takes(l, i))) out.push('matingNet');
  const mate = mateTeam(end, l.solver);
  if (!mate) return out;
  const king = kingSquare(end.board, other(l.solver));
  const homeRank = l.solver === 0 ? 7 : 0;
  // On the home rank it is a back-rank mate, which has a tag of its own.
  if (mate.lane && !(rankOf(king) === homeRank && rankOf(mate.checker) === homeRank)) out.push('corridorMate');
  const types = [...mate.team].map((sq) => typeOf(end.board[sq])).filter((t) => t !== KING && t !== PAWN).sort((a, b) => b - a);
  if (types.length === 2 && mate.team.size === 2) for (const [tag, a, b] of TEAMS) if (types[0] === a && types[1] === b) out.push(tag);
  return out;
}

const onlyPawns = (p: Position): boolean => p.board.every((code) => !code || typeOf(code) === PAWN || typeOf(code) === KING);

/** The solver's king steps opposite the other one, which has to give way. */
const opposition = (l: SolutionLine): boolean =>
  own(l).some((i) => {
    const after = l.positions[i + 1];
    if (typeOf(l.positions[i].board[l.moves[i].from]) !== KING || !onlyPawns(after)) return false;
    const [a, b] = [kingSquare(after.board, 0), kingSquare(after.board, 1)];
    const [df, dr] = [Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b))];
    return (df === 0 && dr === 2) || (dr === 0 && df === 2);
  });

/** Both sides run with a pawn, and someone queens. */
function pawnRace(l: SolutionLine): boolean {
  if (!onlyPawns(l.positions[1])) return false;
  const pushes = (mine: boolean) => l.moves.filter((m, i) => i > 0 && (i % 2 === 1) === mine && typeOf(l.positions[i].board[m.from]) === PAWN && !takes(l, i)).length;
  return pushes(true) >= 2 && pushes(false) >= 2 && l.moves.some((m) => m.promo);
}

/** Every motif found in a line. `given` are the tags that came with it. */
export function findTags(l: SolutionLine, given: ReadonlySet<string>): FoundTag[] {
  const out = mateTags(l);
  const add = (tag: FoundTag, found: boolean) => { if (found) out.push(tag); };
  const mates = given.has('mate');
  const start = l.positions[0].board;
  const end = l.positions[l.positions.length - 1].board;
  add('material', !mates && !given.has('equality') && materialBalance(end, l.solver) - materialBalance(start, l.solver) >= 1);
  if (l.moves.length >= 4) {
    add('overloading', overloading(l));
    add('desperado', !mates && !given.has('sacrifice') && desperado(l));
    add('queenSacrifice', given.has('sacrifice') && gives(l, QUEEN));
    add('exchangeSacrifice', given.has('sacrifice') && gives(l, ROOK));
    add('greekGift', greekGift(l));
    add('windmill', windmill(l));
    add('kingHunt', kingHunt(l));
  }
  if (given.has('equality')) {
    add('stalemate', stalemate(l));
    add('perpetual', !out.includes('stalemate') && perpetual(l));
  }
  if (given.has('pawnEndgame')) {
    add('opposition', opposition(l));
    add('pawnRace', pawnRace(l));
  }
  add('openingTrap', l.positions[0].full <= 10);
  return out;
}
