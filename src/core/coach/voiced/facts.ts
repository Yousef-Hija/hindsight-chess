/**
 * What may truthfully be said about each position of a reviewed game. Everything is read off the board and the engine's
 * analysis. A situation that isn't certain is left out, and a general remark takes its place.
 */
import { ERROR_LABELS, SERIOUS_ERRORS, type LabelId } from '@/config/labels';
import {
  applyMove, attackersOf, attacksFrom, BISHOP, capturedBy, captureValue, exchangeGain, inCheck, isAttacked, isCastling, isCheckmate, KING, kingSquare, KING_TARGETS, KNIGHT, makeCode, legalMoves, positionKey,
  other as otherSide, parseFen, parseSquare, PAWN, pieceCount, QUEEN, rankOf, ROOK, sideOf, squareName, typeOf, uciToMove, VALUE, type Move, type Position, type Side,
} from '../../chess/position';
import { quickLine } from '../../chess/san';
import { mateFor } from '../../engine/uci';
import type { GameReview, MoveReview, ThreatInfo } from '../../review/types';
import type { ColorChar, GameRecord } from '../../types';
import { wasRushed } from '../comment';
import { diagnose, ideaOf, meritOf, type Diagnosis, type Idea, type Merit } from '../ideas';
import { pawnFeatures } from '../motifs';
import type { Situation } from './situations';

const GOOD: ReadonlySet<LabelId> = new Set(['brilliant', 'great', 'best', 'excellent', 'good']);
const TOP: ReadonlySet<LabelId> = new Set(['brilliant', 'great', 'best', 'excellent']);

/** The expected points that make a position level, winning, or as good as decided. */
const E = { lost: 0.05, nearlyLost: 0.1, losing: 0.25, behind: 0.35, worse: 0.4, level: 0.5, better: 0.6, ahead: 0.75, winning: 0.85, won: 0.95 } as const;

/** Expected points for one side at every position, beginning with the one before the first move. */
export function course(review: GameReview, you: ColorChar): number[] {
  const first = review.moves[0];
  if (!first) return [0.5];
  return [first.color === you ? first.before : 1 - first.before, ...review.moves.map((m) => (m.color === you ? m.after : 1 - m.after))];
}

// ---- small questions about a position ----------------------------------------------------------------

/** 1 to 8 as the side sees it. */
const rankFor = (sq: number, side: Side): number => (side === 0 ? rankOf(sq) + 1 : 8 - rankOf(sq));

/** The own pawns right in front of a king on its first rank. */
function cover(p: Position, side: Side): number {
  const king = kingSquare(p.board, side);
  return KING_TARGETS[king].filter((sq) => rankFor(sq, side) === rankFor(king, side) + 1 && p.board[sq] === makeCode(PAWN, side)).length;
}

/** The king stands on its first rank, and its own pieces fill every square in front of it. */
function shutIn(p: Position, side: Side): boolean {
  const king = kingSquare(p.board, side);
  const ahead = KING_TARGETS[king].filter((sq) => rankFor(sq, side) === 2);
  return rankFor(king, side) === 1 && cover(p, side) >= 2 && ahead.every((sq) => p.board[sq] && sideOf(p.board[sq]) === side);
}

function roadClear(p: Position, pawn: number, side: Side): boolean {
  for (let sq = pawn + (side === 0 ? 8 : -8); sq >= 0 && sq < 64; sq += side === 0 ? 8 : -8) if (p.board[sq]) return false;
  return true;
}

const MINOR_HOMES: Record<number, readonly number[]> = { [KNIGHT]: [1, 6], [BISHOP]: [2, 5] };
const onHome = (sq: number, type: number, side: Side): boolean => MINOR_HOMES[type]?.includes(side === 0 ? sq : sq - 56) ?? false;
/** How many knights and bishops haven't moved yet. */
const minorsHome = (p: Position, side: Side): number =>
  [KNIGHT, BISHOP].reduce((n, type) => n + MINOR_HOMES[type].filter((sq) => p.board[side === 0 ? sq : sq + 56] === makeCode(type, side)).length, 0);

/** Pieces besides kings and pawns, of one side or of both. */
const pieces = (p: Position, side?: Side): number => [KNIGHT, BISHOP, ROOK, QUEEN].reduce((n, type) => n + pieceCount(p.board, type, side), 0);

const reach = (p: Position, sq: number, side: Side): number => attacksFrom(p.board, sq).filter((t) => !p.board[t] || sideOf(p.board[t]) !== side).length;

/** Castling is still allowed, and nothing stands between the king and that rook. */
function mayCastle(p: Position, side: Side): boolean {
  const [short, long] = side === 0 ? [1, 2] : [4, 8];
  const home = side === 0 ? 0 : 56;
  const free = (...files: number[]) => files.every((f) => !p.board[home + f]);
  return ((p.castling & short) !== 0 && free(5, 6)) || ((p.castling & long) !== 0 && free(1, 2, 3));
}

const isCheck = (san: string | null): boolean => san !== null && /[+#]$/.test(san);

// ---- one move ------------------------------------------------------------------------------------------

interface Step {
  m: MoveReview;
  i: number;
  /** The move before, by the other side. */
  last: MoveReview | undefined;
  before: Position;
  after: Position;
  move: Move;
  side: Side;
  /** Type of the piece that moved, and of the one it took, or 0. */
  type: number;
  taken: number;
  /** The same for the move before. */
  lastTaken: number;
  good: boolean;
  error: boolean;
}

/** Everything that was found out along the way. */
interface Course {
  game: GameRecord;
  review: GameReview;
  steps: Step[];
  /** Expected points of "you" by half-moves played. */
  e: number[];
}

function stepsOf(review: GameReview): Step[] {
  const positions = review.positions.map((p) => parseFen(p.fen));
  let lastTaken = 0;
  return review.moves.map((m, i) => {
    const [before, after] = [positions[i], positions[i + 1]];
    const move = uciToMove(m.uci);
    const taken = typeOf(capturedBy(before, move));
    const step: Step = {
      m, i, last: review.moves[i - 1], before, after, move, side: before.turn, type: typeOf(before.board[move.from]), taken, lastTaken,
      good: GOOD.has(m.label), error: ERROR_LABELS.has(m.label),
    };
    lastTaken = taken;
    return step;
  });
}

/** A threat that this move brought about: by the piece that moved, or one that wasn't there a move ago. */
function newThreat(review: GameReview, i: number, merit: Merit): ThreatInfo | null {
  const t = merit.makes;
  if (!t || merit.mates) return null;
  return t.uci.slice(0, 2) === review.moves[i].uci.slice(2, 4) || t.uci !== review.moves[i - 1]?.threat?.uci ? t : null;
}

/** The only move that held the game or won it. */
const onlyMove = (m: MoveReview): boolean => m.label === 'great' && m.second !== null && m.second <= 0.42 && m.after - m.second >= 0.1;

/** A capture that the other side answers by taking back a piece of the same worth. */
const evenPieces = (a: number, b: number): boolean => VALUE[a] >= 3 && VALUE[a] === VALUE[b] && a !== KING;

/** The swap that this capture is half of comes out even: it takes back, or it was really taken back. */
function evenSwap(c: Course, s: Step): boolean {
  if (!s.taken) return false;
  const { moves } = c.review;
  const to = s.m.uci.slice(2, 4);
  const landed = (i: number) => (moves[i]?.san.includes('x') ? moves[i].uci.slice(2, 4) : null);
  // Two captures on one square, and no third one before or after.
  if (landed(s.i - 1) === to) return landed(s.i - 2) !== to && landed(s.i + 1) !== to && s.m.reply[0]?.slice(2, 4) !== to && evenPieces(s.lastTaken, s.taken);
  return landed(s.i + 1) === to && landed(s.i + 2) !== to && evenPieces(s.taken, s.type);
}

/** The second queen has just followed the first one. */
function queensGone(c: Course, s: Step): boolean {
  if (s.i < 1 || pieceCount(s.after.board, QUEEN)) return false;
  const was = c.steps[s.i - 1].before;
  return pieceCount(was.board, QUEEN, 0) === 1 && pieceCount(was.board, QUEEN, 1) === 1;
}

/** The mate at the end of a line comes along the first rank, to a king that its own pawns shut in. */
const backRankMate = (idea: Idea | null, p: Position, victim: Side): boolean => idea !== null && idea.backRank && shutIn(p, victim);

const PATTERNS: ReadonlySet<string> = new Set(['fork', 'pin', 'skewer', 'discovered', 'trapped', 'overloaded']);
type Pattern = 'fork' | 'pin' | 'skewer' | 'discovered' | 'trapped' | 'overloaded';

/** The pattern in the first move of a line. With mate ahead nobody cares, and one that can simply be traded off is none. */
function patternOf(idea: Idea | null, p: Position): Pattern | null {
  if (!idea?.motif || idea.mate !== null || !PATTERNS.has(idea.motif.kind)) return null;
  const kind = idea.motif.kind as Pattern;
  if (kind !== 'fork' && kind !== 'pin' && kind !== 'skewer') return kind;
  const { to } = uciToMove(idea.uci);
  const then = applyMove(p, uciToMove(idea.uci));
  const worth = VALUE[typeOf(then.board[to])];
  return attackersOf(then.board, to, then.turn).some((sq) => VALUE[typeOf(then.board[sq])] <= worth) ? null : kind;
}

/** Mates further off than this are the engine's business. */
const mateNear = (mate: number | null | undefined, most = 6): boolean => typeof mate === 'number' && mate > 0 && mate <= most;

const WORTH: Record<string, number> = { queen: 9, rook: 5, bishop: 3, knight: 3 };
const worthOf = (piece: string): number => WORTH[piece] ?? 0;

const HANGS: Record<string, readonly Situation[]> = {
  queen: ['hung.queen', 'hung.piece'], rook: ['hung.rook', 'hung.piece'], bishop: ['hung.bishop', 'hung.piece'], knight: ['hung.knight', 'hung.piece'],
};
const HANGS_LOOSE: Record<string, readonly Situation[]> = { queen: ['hung.piece.loose'], rook: ['hung.rook.loose', 'hung.piece.loose'], bishop: ['hung.bishop.loose', 'hung.piece.loose'], knight: ['hung.piece.loose'] };

/** What was wrong with a move, or could have been better. */
function yourMistake(c: Course, s: Step, d: Diagnosis, add: (...names: Situation[]) => void): void {
  const { m, before, after, side, move } = s;
  const { review } = c;
  const enemy = otherSide(side);
  const [was, is] = [m.before, m.after];

  // Mate, for one side or the other.
  const missedMate = d.about === 'missed' && d.missed?.mate ? d.missed.mate : null;
  if (missedMate === 1) add('mate1.missed');
  else if (mateNear(missedMate)) {
    add('mate.missed');
    const line = quickLine(before, m.bestLine);
    if (line.at(-1)?.san.endsWith('#') && line.every((x, n) => n % 2 === 1 || isCheck(x.san))) add('mate.missed.check');
  }
  if (mateNear(missedMate) && backRankMate(d.missed, before, enemy)) add('backrank.missed');
  if (d.about === 'allowed' && mateNear(d.allowed?.mate, 8) && d.allowed) {
    add('mate.allowed');
    if (isCheck(d.allowed.san)) add('mate.allowed.check');
    if (backRankMate(d.allowed, after, side)) add('backrank.allowed');
  }

  // Material: what hangs, what the reply does, and what was there to win.
  const h = d.hanging;
  if (h && h.piece in HANGS && worthOf(h.piece) - VALUE[s.taken] >= 2) {
    add(...HANGS[h.piece]);
    if (h.loose) add(...HANGS_LOOSE[h.piece]);
    if (h.how === 'left') add('left.piece');
    if (h.how === 'unguarded' && h.loose) add('unguarded');
  }
  if (d.about === 'allowed') {
    const p = patternOf(d.allowed, after);
    if (p) add(`${p}.allowed`);
  }
  if (d.ignored) add('threat.ignored');
  if (d.about === 'missed' && !missedMate) {
    const p = patternOf(d.missed, before);
    if (p) add(`${p}.missed`);
    const target = d.missed?.motif;
    if (target?.kind === 'hanging' && target.loose && target.targets[0].piece !== 'pawn') add('free.missed');
  }
  if (missedMate !== 1 && !mateNear(missedMate) && was >= 0.8 && is >= 0.3 && is <= (m.label === 'miss' ? 0.72 : 0.65)) add('win.missed');
  if (m.label === 'miss' && s.last && s.last.label !== 'book' && s.last.loss >= 0.1) add('gift.missed');

  // What became of the game.
  if (was >= E.ahead && is <= 0.56) add(...(is >= E.behind ? (['lead.lost', 'lead.level'] as const) : (['lead.lost'] as const)));
  const earlier = review.moves.slice(0, m.index).filter((x) => x.color === m.color);
  if (m.label === 'blunder' && earlier.some((x) => x.label === 'blunder')) add('blunder.again');
  if (SERIOUS_ERRORS.has(m.label) && earlier.filter((x) => SERIOUS_ERRORS.has(x.label)).length >= 2) add('mistake.again');
  if (m.bestUci && !isCastling(before, uciToMove(m.bestUci)) && m.label !== 'miss' && !isCastling(before, move)) add(m.bestUci.slice(0, 2) === m.uci.slice(0, 2) ? 'better.same' : 'better.other');

  // Phases.
  if (m.phase === 'opening') add('opening');
  if (m.phase === 'middlegame') add('middle.bad');
  if (m.phase === 'endgame' && pieces(before) <= 4) {
    add('endgame');
    if (pieces(before, side) <= 1 && pieceCount(before.board, PAWN, side) <= 3 && pieces(before) + pieceCount(before.board, PAWN) <= 6) add('endgame.bare');
  }

  // King.
  const best = m.bestUci ? uciToMove(m.bestUci) : null;
  if (d.king === 'castling' && best && typeOf(before.board[best.from]) !== KING) add('castling.lost');
  if (d.king === 'shield') add('king.front');
  if (d.king === 'walk' && m.phase !== 'endgame' && !cover(after, side)) add('king.walk');
  if (isCheck(m.san) && !isCheck(m.bestSan)) add('check.bad');

  // Clock.
  const { spent } = c.game.moves[m.index];
  const { base } = c.game.timeControl;
  if (wasRushed(c.game, m.index)) add('rushed');
  if (spent !== undefined && base !== null && spent >= Math.max(20, base * 0.05)) add('slow');
  if (m.timePressure) add('clock.low');

  if (s.last?.label === 'tricky' && s.last.trap?.sprung) add('fell.trap');

  if (d.about === 'neither' && idle(s, meritOf(review, m.index))) add('aimless');
}

/** A piece shuffles about: it takes, attacks, guards and frees nothing, and it wasn't at home before. */
function idle({ m, before, after, side, move, type, taken }: Step, merit: Merit): boolean {
  if (type === PAWN || type === KING || taken || m.threat || onHome(move.from, type, side)) return false;
  if (merit.check || merit.quiet || merit.makes || merit.saves || merit.attackers || merit.active || (merit.idea?.gain ?? 0) >= 1) return false;
  if (reach(after, move.to, side) > reach(before, move.from, side) + 1) return false;
  const was = new Set(attacksFrom(before.board, move.from));
  return !attacksFrom(after.board, move.to).some((sq) => {
    const code = after.board[sq];
    if (!code || was.has(sq)) return false;
    return sideOf(code) !== side || isAttacked(after.board, sq, otherSide(side));
  });
}

/** Rules of thumb that a move went against. They hold for mistakes and for moves a touch below the best. */
function yourHabits(s: Step, d: Diagnosis, add: (...names: Situation[]) => void): void {
  const { m, before, after, side, move, type, taken } = s;
  const best = m.bestUci ? uciToMove(m.bestUci) : null;
  const p = d.principle?.kind;
  const quiet = !taken && !isCheck(m.san);
  if (m.phase === 'opening' && type === QUEEN && !taken && squareName(move.from) === (side === 0 ? 'd1' : 'd8') && rankFor(move.to, side) >= 3 && minorsHome(before, side) >= 3) add('queen.early', ...(minorsHome(before, side) === 4 ? (['queen.first'] as const) : []));
  if (p === 'sameTwice' && (type === KNIGHT || type === BISHOP) && best && best.from !== move.from) add('same.piece');
  if (p === 'develop' && minorsHome(before, side) >= 2) add('undeveloped');
  if (best && best.from !== move.from && isCastling(before, best) && m.loss >= 0.02 && mayCastle(after, side)) add('castle.late');
  if (p === 'pushPasser' && best && roadClear(before, best.from, side)) add('pushpasser.missed');
  if (p === 'kingActive' && rankFor(kingSquare(before.board, side), side) <= 2) add('king.passive');
  if (p === 'tradeBehind') add('trade.behind');
  if (p === 'rim') add('rim');
  if (p === 'passive') add('passive');
  const [had, has] = [pawnFeatures(before, side), pawnFeatures(after, side)];
  const fresh = (now: Set<number>, then: Set<number>) => [...now].some((f) => !then.has(f));
  if (type === PAWN && fresh(has.doubled, had.doubled)) add('doubled');
  if (type === PAWN && fresh(has.isolated, had.isolated)) add('isolated');
  if (quiet && best && type !== PAWN && type !== KING && rankFor(move.from, side) >= 4 && rankFor(move.to, side) <= 3 && !isAttacked(before.board, move.from, otherSide(side))
    && rankFor(best.to, side) >= rankFor(best.from, side)) add('retreat');
}

/** The threat before the move is gone: they play something else, and what they were after can no longer be taken. */
function threatStopped(m: MoveReview, threat: ThreatInfo, after: Position): boolean {
  const { from, to, promo } = uciToMove(threat.uci);
  if (m.reply[0] === threat.uci) return false;
  const stillThere = after.board[from] && sideOf(after.board[from]) === after.turn && attacksFrom(after.board, from).includes(to);
  return !stillThere || !after.board[to] || captureValue(after, { from, to, promo }) < 1;
}

/** What is good about a good move. */
function yourMerits(c: Course, s: Step, merit: Merit, habits: boolean, add: (...names: Situation[]) => void): void {
  const { m, i, before, after, side, move, type, taken, last } = s;
  const { idea } = merit;
  const enemy = otherSide(side);
  const e = c.e[i + 1];
  const pays = idea !== null && idea.gain >= 1;
  const p = patternOf(idea, before);
  if (p === 'pin') add('pin.found', ...(idea!.motif!.targets[1].piece === 'king' ? (['pin.found.king'] as const) : []));
  else if (p && pays) add(`${p}.found`);
  if (!merit.mates && mateNear(idea?.mate) && backRankMate(idea, after, enemy)) add('backrank.found');
  if (onlyMove(m)) add('great.only');
  if (m.label === 'best' && m.uci === m.bestUci) add('best.engine');
  const own = c.review.moves[i - 2];
  if (own && SERIOUS_ERRORS.has(own.label)) add('best.after');
  if (merit.check && !merit.mates) add('check.good');
  if (gaveUp(m) && e >= 0.45) add('sacrifice', ...bigOffer(m));
  if (m.timePressure) add('clock.good');

  // Captures.
  const lastWon = last?.san.includes('x') ? VALUE[s.lastTaken] : 0;
  if (taken >= KNIGHT && !merit.recapture && lastWon < 3 && !attackersOf(after.board, move.to, enemy).length && (idea?.gain ?? 0) >= 2) add('took.free');
  else if (taken && !merit.recapture && !evenSwap(c, s) && !merit.mates && e >= E.worse) add('capture');

  // Threats, and pieces that were in danger. Nothing was saved when their best line wins something all the same.
  const safe = !merit.recapture && (ideaOf(c.review.positions[i + 1].fen, m.reply, m.score)?.gain ?? 0) < 1;
  if (merit.meets && safe && threatStopped(m, merit.meets, after)) add('meets.threat');
  if (newThreat(c.review, i, merit) && !merit.check) add('makes.threat');
  if (merit.saves && safe && (merit.saves.how === 'moves' || (!taken && !merit.check))) add('saves.piece');
  if ((merit.attackers ?? 0) >= 3 && !merit.mates) add('attackers');

  // Pawns, king and phases.
  const passed = type === PAWN && !move.promo && m.phase !== 'opening' && pawnFeatures(after, side).passed.has(move.to) && roadClear(after, move.to, side);
  if (passed && exchangeGain(after, move.to) === 0) add('passed.pawn');
  if (habits) return;
  if (merit.quiet?.kind === 'kingActive' && !inCheck(before)) add('king.active');
  if (m.phase === 'opening') add('opening.good');
  const quiet = !taken && !merit.check && !move.promo;
  if (m.phase === 'middlegame' && quiet && type !== PAWN && type !== KING && !m.threat && e >= 0.45 && reach(after, move.to, side) >= reach(before, move.from, side)) add('middle.good');
  if (m.phase === 'endgame' && quiet && e >= E.level && pieces(before) <= 4) add('endgame.good');
}

/** A piece or more given up of one's own free will, and not simply taken back. */
const gaveUp = ({ label, sacrifice: o }: MoveReview): boolean => o !== undefined && o.fresh && TOP.has(label) && o.offered - Math.max(o.regained, o.unavoidable) >= 2;

/** The queen or a rook, for much less than it is worth. */
function bigOffer({ sacrifice: o }: MoveReview): Situation[] {
  const cost = o ? o.offered - o.regained : 0;
  return o?.piece === 'queen' && cost >= 4 ? ['sacrifice.queen'] : o?.piece === 'rook' && cost >= 3 ? ['sacrifice.rook'] : [];
}

/** Openings that people have an opinion about, by the start of their name in the book, or by a part of it. */
const OPENINGS: readonly (readonly [Situation, RegExp])[] = [
  ['opening.friedliver', /Fried Liver/], ['opening.stafford', /Stafford Gambit/], ['opening.london', /London System/], ['opening.bongcloud', /^Bongcloud/],
  ['opening.wayward', /Wayward Queen|Napoleon Attack/],
  ['opening.sicilian', /^Sicilian Defense/], ['opening.french', /^French Defense/], ['opening.caro', /^Caro-Kann/], ['opening.italian', /^Italian Game/], ['opening.spanish', /^Ruy Lopez/],
  ['opening.scandinavian', /^Scandinavian/], ['opening.queensgambit', /^Queen's Gambit/], ['opening.kingsgambit', /^King's Gambit/], ['opening.vienna', /^Vienna/],
  ['opening.english', /^English Opening/], ['opening.englund', /^Englund/], ['opening.pirc', /^(Pirc|Modern) Defense/], ['opening.kingsindian', /^King's Indian Defense/],
  ['opening.dutch', /^Dutch Defense/], ['opening.grob', /^Grob/],
];

/** The famous name that the opening has got with this move. One that comes back later is no news. */
function openingNamed(review: GameReview, i: number): Situation | null {
  const name = review.moves[i].opening;
  const found = name && OPENINGS.find(([, words]) => words.test(name));
  if (!found) return null;
  return review.moves.slice(0, i).some((m) => m.opening && found[1].test(m.opening)) ? null : found[0];
}

/** Pawns that may take another one in passing. */
const passersBy = (p: Position): Move[] => (p.ep < 0 ? [] : legalMoves(p).filter((m) => m.to === p.ep && typeOf(p.board[m.from]) === PAWN));

/** A king that sets out this early, of its own free will, is a joke in itself. */
const KING_OUT = 6;

/** Moves that everybody knows, whatever they were worth. */
function famous(c: Course, s: Step, mine: boolean): Situation[] {
  const { i, before, move, type } = s;
  const { review } = c;
  const out: Situation[] = [];
  const passing = passersBy(before);
  if (passing.length) {
    const taken = type === PAWN && move.to === before.ep;
    out.push(taken ? (mine ? 'enpassant' : 'their.enpassant') : mine ? 'enpassant.declined' : 'their.enpassant.declined');
    if (taken && mine && s.m.label === 'forced') out.push('enpassant.forced');
  }
  // Only games from the first move on have a move number that says something.
  if (type === KING && !isCastling(before, move) && !inCheck(before) && before.full <= KING_OUT && i < KING_OUT * 2) out.push(mine ? 'king.early' : 'their.king.early');
  if (move.promo && move.promo !== QUEEN && s.m.reply[0]?.slice(2, 4) !== s.m.uci.slice(2, 4)) out.push(mine ? 'underpromotion' : 'their.underpromotion');
  if (i >= 3 && review.moves.slice(i - 3, i + 1).every((m) => m.san.includes('x'))) out.push('takes');
  if (i >= 4 && [i, i - 2, i - 4].every((n) => isCheck(review.moves[n].san))) out.push(mine ? 'checks' : 'their.checks');
  const opening = openingNamed(review, i);
  if (opening) out.push(opening);
  return out;
}

function yourMove(c: Course, s: Step): Situation[] {
  const { m, i, last, before, after, side, move, taken } = s;
  const out = new Set<Situation>();
  const add = (...names: Situation[]) => names.forEach((n) => out.add(n));
  const merit = meritOf(c.review, i);

  if (m.label === 'forced') return ['forced', ...famous(c, s, true)];
  if (s.error) yourMistake(c, s, diagnose(c.review, i), add);
  const found = out.size;
  if ((s.error || m.label === 'good') && m.loss >= 0.02) yourHabits(s, diagnose(c.review, i), add);
  const habits = out.size > found;
  if (s.good) yourMerits(c, s, merit, habits, add);

  if (!s.error) {
    if (isCastling(before, move) && cover(after, side) >= 2 && c.e[i + 1] >= E.worse) add('castle');
    if (move.promo === QUEEN && m.reply[0]?.slice(2, 4) !== m.uci.slice(2, 4)) add('promotion');
    if (taken && merit.recapture) add('recapture');
    if (evenSwap(c, s)) add('trade.even');
    if ((s.good || m.label === 'book') && !habits) {
      if (merit.quiet?.kind === 'develops') add('develops');
      if (merit.quiet?.kind === 'centre') add('centre');
    }
  }
  if (last?.label === 'book' && m.label !== 'book' && !c.review.moves.slice(i).some((x) => x.label === 'book')) add('left.book');
  add(...famous(c, s, true));

  // The label comes last. A miss has no remarks of its own: it is about a mate, a win or a gift, or else it counts by what it cost.
  if (m.label !== 'miss') add(m.label);
  else if (!['gift.missed', 'win.missed', 'mate.missed', 'mate1.missed'].some((n) => out.has(n as Situation))) add(m.loss >= 0.2 ? 'blunder' : m.loss >= 0.1 ? 'mistake' : 'inaccuracy');
  return [...out];
}

// ---- their moves ----------------------------------------------------------------------------------------

const TAKEN: Record<number, Situation> = { [KNIGHT]: 'lost.knight', [BISHOP]: 'lost.bishop', [ROOK]: 'lost.rook', [QUEEN]: 'lost.queen' };

function theirMove(c: Course, s: Step): Situation[] {
  const { m, i, last, before, after, side, move, taken } = s;
  const { review } = c;
  const out = new Set<Situation>();
  const add = (...names: Situation[]) => names.forEach((n) => out.add(n));
  const merit = meritOf(review, i);
  const you = otherSide(side);
  const e = c.e[i + 1];
  const serious = SERIOUS_ERRORS.has(m.label);

  if (onlyMove(m)) add('their.great.only');
  if (m.label === 'brilliant') add('their.sacrifice');
  if (m.label === 'miss' && mateNear(mateFor(m.bestScore, m.color))) add('their.miss.mate');
  if (m.label === 'blunder' && e >= E.worse) {
    if (e >= E.ahead) add('their.blunder.winning');
    if (review.moves.slice(0, i).some((x) => x.color !== m.color && SERIOUS_ERRORS.has(x.label))) add('their.blunder.after');
  }
  if (s.error && e >= E.worse) {
    if (wasRushed(c.game, i)) add('their.rushed');
    if (m.timePressure) add('their.clock.low');
  }
  if (last?.label === 'tricky' && last.trap) {
    if (last.trap.sprung && s.error) add('trap.worked');
    else if (last.trap.sprung === false && last.trap.holds.includes(m.san)) add('trap.seen');
  }

  if (!s.error) {
    const { idea } = merit;
    const p = patternOf(idea, before);
    const pays = idea !== null && idea.gain >= 1;
    if (p === 'pin') {
      const [front, back] = idea!.motif!.targets.map((t) => VALUE[typeOf(after.board[parseSquare(t.square)])]);
      if (idea!.motif!.targets[1].piece === 'king' || back - front >= 3) add('their.pin');
    } else if (p && p !== 'overloaded' && pays) add(`their.${p}`);
    if (newThreat(review, i, merit) && !merit.check) add('their.threat');
    if (s.good && e <= E.behind) add('their.ahead');
  }
  if (merit.check && !merit.mates) add('their.check');
  if (isCastling(before, move) && cover(after, side) >= 2) add('their.castle');
  if (move.promo === QUEEN && m.reply[0]?.slice(2, 4) !== m.uci.slice(2, 4)) add('their.promotion');

  if (taken && !s.error) {
    const lastWon = last?.san.includes('x') ? VALUE[s.lastTaken] : 0;
    if (merit.recapture) {
      if (VALUE[s.lastTaken] === VALUE[taken]) add('their.recapture');
    } else if (merit.trade && evenPieces(taken, s.type)) add('their.trade');
    else {
      add('their.capture');
      if (taken >= KNIGHT) add('their.capture.piece');
      // Taken for nearly nothing: hardly anything can be taken back, and nothing was taken the move before.
      const back = Math.max(exchangeGain(after, move.to), ideaOf(review.positions[i + 1].fen, m.reply, m.score)?.gain ?? 0);
      if (taken in TAKEN && back + lastWon <= 1 && captureValue(before, move) >= VALUE[taken] - 1 && e < E.level && (taken !== QUEEN || !pieceCount(after.board, QUEEN, you))) add(TAKEN[taken], 'lost.piece');
    }
  }

  add(...famous(c, s, false));

  // Behind as you are, their mistake is no gift yet.
  if ((m.label === 'mistake' || m.label === 'blunder') && e < E.worse) add('their.slip');
  else add(`their.${m.label}`);
  if (serious && last && SERIOUS_ERRORS.has(last.label)) add('both.bad', 'both.bad.theirs');
  return [...out];
}

// ---- how it ended ------------------------------------------------------------------------------------------

export type Outcome = 'won' | 'lost' | 'drawn' | null;

export const outcomeFor = (game: GameRecord, you: ColorChar): Outcome =>
  (game.result === '*' ? null : game.result === '1/2-1/2' ? 'drawn' : (game.result === '1-0') === (you === 'w') ? 'won' : 'lost');

/** The words in the file about the end, without the players' names: one of them may be called "timeout". */
const endWords = (game: GameRecord): string =>
  [game.white.name, game.black.name].filter(Boolean).reduce((t, name) => t.replaceAll(name.toLowerCase(), ''), (game.termination ?? game.headers?.Termination ?? '').toLowerCase());

/** The best and the worst that "you" stood, up to the last move. */
const span = (e: readonly number[]): { best: number; worst: number } => ({ best: Math.max(...e), worst: Math.min(...e) });

/** Checkmate before the game has really begun. */
const QUICK = 12;
const quick = (last: Step): boolean => last.before.full <= QUICK && last.i < QUICK * 2;

/** The last position had been there twice before. */
function cameThrice(review: GameReview): boolean {
  const last = positionKey(review.positions.at(-1)!.fen);
  return review.positions.filter((p) => positionKey(p.fen) === last).length >= 3;
}

function ending(c: Course, you: ColorChar): Situation[] {
  const { game, e } = c;
  const outcome = outcomeFor(game, you);
  const last = c.steps.at(-1);
  if (!outcome || !last) return [];
  const words = endWords(game);
  const now = e.at(-1)!;
  // A finished game has a score of its own, which says nothing about how it stood.
  const stood = isCheckmate(last.after) || !legalMoves(last.after).length ? e.at(-2)! : now;
  const { best, worst } = span(e.slice(0, -1));
  const mate = isCheckmate(last.after);
  const resigned = /resign/.test(words) || (/normal/.test(words) && !mate);
  if (outcome === 'drawn') {
    if (!legalMoves(last.after).length) return ['draw', 'stalemate', ...(last.m.color === you && last.m.before >= 0.9 ? (['stalemate.thrown'] as const) : [])];
    return ['draw', ...(cameThrice(c.review) ? (['draw.repeat'] as const) : []), ...(worst <= 0.15 ? (['draw.saved'] as const) : []), ...(best >= E.winning ? (['draw.thrown'] as const) : [])];
  }
  if (outcome === 'won') {
    const out: Situation[] = ['won'];
    if (mate) out.push('you.mated', ...(quick(last) ? (['you.mated.early'] as const) : []));
    else if (/abandon|disconnect/.test(words)) out.push('won.left');
    else if (/\btime\b|forfeit|timeout/.test(words)) out.push('won.time', ...(stood <= E.better ? (['won.time.lucky'] as const) : []));
    else if (resigned && stood >= E.ahead) out.push('won.resigned');
    if (worst <= E.nearlyLost) out.push('won.comeback');
    if (worst <= E.losing) out.push('won.lucky');
    return out;
  }
  const out: Situation[] = ['lost'];
  if (mate) out.push('mated', ...(quick(last) ? (['mated.early'] as const) : []));
  else if (/\btime\b|forfeit|timeout/.test(words)) out.push('flagged');
  else if (resigned && stood <= 0.12) out.push('resigned');
  else if (resigned && stood >= 0.42) out.push('resigned.early');
  if (best >= E.winning) out.push('lost.thrown');
  return out;
}

// ---- the whole game -------------------------------------------------------------------------------------------

/** The situations that are true at each position, by half-moves played. The last ones say how the game ended. */
export function truths(game: GameRecord, review: GameReview, you: ColorChar): Situation[][] {
  const e = course(review, you);
  const c: Course = { game, review, steps: stepsOf(review), e };
  let run = 0;
  let low = false;
  const plies = c.steps.map((s): Situation[] => {
    const mine = s.m.color === you;
    const out = mine ? yourMove(c, s) : theirMove(c, s);
    if (queensGone(c, s) && !s.error) out.push('queens.off');
    if (mine) {
      if (s.error) run = 0;
      else if (s.good) run++;
      if (s.good && run >= 5 && (run - 5) % 4 === 0) out.push('streak');
      const now = e[s.i + 1];
      if (!s.error && now >= E.won) out.push('crushing');
      if (s.m.before <= E.nearlyLost && now <= E.lost) out.push('hopeless');
      if (SERIOUS_ERRORS.has(s.m.label) && s.last && SERIOUS_ERRORS.has(s.last.label)) out.push('both.bad', 'both.bad.yours');
    }
    // Once, at the first position that is level again.
    if (e[s.i + 1] <= E.nearlyLost) low = true;
    else if (low && e[s.i + 1] >= E.level) {
      low = false;
      out.push('comeback');
    }
    return out;
  });
  const end = ending(c, you);
  if (end.length) plies[plies.length - 1] = end;
  return [['intro'], ...plies];
}

const SERIOUS = 3;
/** Accuracy on the scale of the report. */
export const ACCURACY_BANDS = { low: 60, middling: 65, high: 88 } as const;

const seriousErrors = (review: GameReview, you: ColorChar): number => review.moves.filter((m) => m.color === you && SERIOUS_ERRORS.has(m.label)).length;

/** A game that looked lost and wasn't, or the other way round. */
export function turns(game: GameRecord, review: GameReview, you: ColorChar): { comeback: boolean; thrown: boolean } {
  const outcome = outcomeFor(game, you);
  const { best, worst } = span(course(review, you).slice(0, -1));
  return { comeback: worst <= E.nearlyLost && (outcome === 'won' || outcome === 'drawn'), thrown: best >= E.winning && (outcome === 'lost' || outcome === 'drawn') };
}

/** What is true about the game as a whole, for the words above the report. */
export function reportTruths(game: GameRecord, review: GameReview, you: ColorChar): Situation[] {
  const out: Situation[] = ['intro'];
  const outcome = outcomeFor(game, you);
  const { accuracy } = review.sides[you];
  const errors = seriousErrors(review, you);
  const length = Math.ceil(review.moves.length / 2);
  if (errors >= SERIOUS) out.push('intro.messy');
  if (!errors && accuracy >= 75) out.push('intro.clean');
  if (review.moves.some((m) => m.color === you && m.label === 'brilliant')) out.push('intro.brilliant');
  if (length <= 25) out.push('intro.short');
  if (length >= 55) out.push('intro.long');
  if (game.timeControl.base !== null && game.timeControl.base <= 300 && game.timeControl.speed !== 'correspondence') out.push('intro.fast');
  // Without a player who is known to be the reader, nobody here won or lost.
  if (!game.userColor) return out;
  if (game.source === 'played') out.push('intro.bot');
  if (outcome) out.push(outcome === 'won' ? 'intro.won' : outcome === 'lost' ? 'intro.lost' : 'intro.draw');
  const { comeback, thrown } = turns(game, review, you);
  if (comeback) out.push('intro.comeback');
  if (thrown) out.push('intro.thrown');
  if (accuracy < ACCURACY_BANDS.low) out.push('low', ...(outcome === 'lost' ? (['low.lost'] as const) : outcome === 'won' ? (['low.won'] as const) : []));
  if (accuracy >= ACCURACY_BANDS.high && !errors) out.push('high', ...(outcome === 'lost' ? (['high.lost'] as const) : []));
  if (outcome === 'lost' && !review.moves.some((m) => m.phase === 'endgame')) out.push('no.endgame');
  return out;
}
