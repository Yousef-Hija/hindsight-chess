/**
 * What a move or a line is about. Patterns come from motifs.ts and material claims are read off the engine's
 * own line, so the coach never says a move wins something the line does not show.
 */
import {
  applyMove, attackersOf, attacksFrom, BISHOP, capturedBy, captureValue, fileOf, inCheck, isCheckmate, KING, KNIGHT, makeCode, materialBalance, other, parseFen, PAWN, PIECE_NAMES,
  QUEEN, ROOK, sideOf, squareName, toFen, toSide, typeOf, uciToMove, VALUE, winnablePieces, type Move, type Position, type Side,
} from '../chess/position';
import { quickLine, type QuickMove } from '../chess/san';
import { mateFor } from '../engine/uci';
import type { GameReview, MoveReview, Score, ThreatInfo } from '../review/types';
import {
  findDiscovered, findFork, findOverloaded, findPin, findSkewer, findTrapped, isBackRankMate, kingAttackers, kingWeakening, passTurn, pawnFeatures, quietPurpose, structureChange,
  type KingNote, type Motif, type MotifKind, type PieceAt, type QuietNote, type StructureNote,
} from './motifs';

/** Half-moves of a line taken seriously. Further on it is speculation. */
const LOOK = 8;

export interface Idea {
  uci: string;
  san: string;
  /** Moves to mate for the side playing the line. */
  mate: number | null;
  /** The mate at the end is on the back rank. */
  backRank: boolean;
  /** The pattern in the first move. */
  motif: Motif | null;
  /** Or in the second, after the expected answer. */
  next: { reply: string; san: string; motif: Motif } | null;
  /** Net pawns won once things are quiet. Negative when the line costs material. */
  gain: number;
  /** The same in words: "a pawn", "the exchange". */
  wins: string | null;
}

// ---- material in words --------------------------------------------------------------------------

type Counts = Record<'queen' | 'rook' | 'minor' | 'pawn', number>;

function counts(p: Position, side: Side): Counts {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const code of p.board) if (code && sideOf(code) === side) n[typeOf(code)]++;
  return { queen: n[QUEEN], rook: n[ROOK], minor: n[KNIGHT] + n[BISHOP], pawn: n[PAWN] };
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
export const numberWord = (n: number): string => NUMBERS[n] ?? String(n);

const listed = (c: Counts): string => {
  const parts: string[] = [];
  const add = (n: number, one: string, many: string) => { if (n > 0) parts.push(n === 1 ? one : `${numberWord(n)} ${many}`); };
  add(c.queen, 'the queen', 'queens');
  add(c.rook, 'a rook', 'rooks');
  add(c.minor, 'a piece', 'pieces');
  add(c.pawn, 'a pawn', 'pawns');
  return joinList(parts);
};
export const joinList = (items: readonly string[]): string => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** Names the difference between two positions for one side: "the exchange", "a piece for a pawn". */
export function materialWords(start: Position, end: Position, side: Side): string | null {
  const [mine, theirs] = [counts(start, side), counts(start, other(side))];
  const [mineNow, theirsNow] = [counts(end, side), counts(end, other(side))];
  if (mineNow.queen > mine.queen) return 'a new queen';
  const won: Counts = { queen: 0, rook: 0, minor: 0, pawn: 0 };
  const lost: Counts = { queen: 0, rook: 0, minor: 0, pawn: 0 };
  for (const k of ['queen', 'rook', 'minor', 'pawn'] as const) {
    const net = theirs[k] - theirsNow[k] - (mine[k] - mineNow[k]);
    if (net > 0) won[k] = net;
    else lost[k] = -net;
  }
  const value = (c: Counts) => c.queen * 9 + c.rook * 5 + c.minor * 3 + c.pawn;
  if (value(won) <= value(lost)) return null;
  const size = (c: Counts) => c.queen + c.rook + c.minor + c.pawn;
  if (!size(lost)) return size(won) > 4 ? 'a lot of material' : listed(won);
  // Rook for a minor piece has its own name.
  if (won.rook === 1 && lost.minor === 1 && !won.queen && !won.minor && !lost.queen && !lost.rook) return `the exchange${won.pawn ? ` and ${listed({ ...won, rook: 0 })}` : lost.pawn ? ` for ${listed({ ...lost, minor: 0 })}` : ''}`;
  if (size(won) + size(lost) > 5) return 'material';
  return `${listed(won)} for ${listed(lost)}`;
}

/** Material result of a line, read at the last point where nothing is left to take. */
function outcome(start: Position, played: readonly QuickMove[]): { gain: number; wins: string | null } {
  const side = start.turn;
  const balance = (p: Position) => {
    let sum = 0;
    for (const code of p.board) if (code && typeOf(code) !== KING) sum += sideOf(code) === side ? VALUE[typeOf(code)] : -VALUE[typeOf(code)];
    return sum;
  };
  const from = balance(start);
  let end: Position | null = null;
  let last: Position = start;
  for (const m of played.slice(0, LOOK)) {
    last = m.pos;
    if (!winnablePieces(last, 1).length) end = last;
  }
  if (end) return { gain: balance(end) - from, wins: balance(end) - from >= 1 ? materialWords(start, end, side) : null };
  // Never quiet: count what the side to move can still take against the side that played the line.
  const hot = last.turn === side ? 0 : (winnablePieces(last, 1)[0]?.gain ?? 0);
  return { gain: balance(last) - from - hot, wins: null };
}

// ---- patterns in a line ----------------------------------------------------------------------------

const at = (p: Position, sq: number): PieceAt => ({ piece: PIECE_NAMES[typeOf(p.board[sq])], square: squareName(sq) });

function patternOf(before: Position, line: readonly string[], gain: number, mating: boolean): Motif | null {
  const m = uciToMove(line[0]);
  const back = isBackRankMate(before, m);
  if (back) return back;
  const after = applyMove(before, m);
  if (isCheckmate(after)) return null;
  if (before.board[m.to] && gain >= 2 && captureValue(before, m) >= 2)
    return { kind: 'hanging', by: at(before, m.from), targets: [at(before, m.to)], loose: attackersOf(before.board, m.to, after.turn).length === 0 };
  const pays = gain >= 1 || mating;
  const overloaded = gain >= 2 ? findOverloaded(before, line) : null;
  if (overloaded) return overloaded;
  if (pays) {
    const found = findFork(before, m) ?? findSkewer(before, m) ?? findDiscovered(before, m);
    if (found) return found;
    const trapped = gain >= 2 ? findTrapped(after) : null;
    // A piece already lost before the move is not trapped by it.
    if (trapped && !winnablePieces(before, 2).some((w) => squareName(w.square) === trapped.targets[0].square)) return trapped;
  }
  return findPin(before, m);
}

/** The same lines come up again and again while one game is discussed. */
const known = new Map<string, Idea | null>();

/** Reads a line of play for the side to move. `score` is the engine's, from White's side. */
export function ideaOf(fen: string, pv: readonly string[], score: Score | null): Idea | null {
  const key = `${fen}|${pv.join(' ')}|${score?.mate ?? ''}`;
  let idea = known.get(key);
  if (idea === undefined) {
    if (known.size > 3000) known.clear();
    idea = readLine(fen, pv, score);
    known.set(key, idea);
  }
  return idea;
}

function readLine(fen: string, pv: readonly string[], score: Score | null): Idea | null {
  if (!pv.length) return null;
  const before = parseFen(fen);
  const color = before.turn === 0 ? 'w' : 'b';
  const played = quickLine(before, pv.slice(0, 16));
  if (!played.length) return null;
  const raw = score ? mateFor(score, color) : null;
  let mate = raw !== null && raw > 0 ? raw : null;
  const final = played[played.length - 1];
  const mated = final.san.endsWith('#') && final.color === color;
  if (mated) mate = (played.length + 1) / 2;
  const { gain, wins } = outcome(before, played);
  const motif = patternOf(before, pv, gain, mate !== null);
  let next: Idea['next'] = null;
  if (!motif && played.length >= 3 && (gain >= 2 || mate !== null)) {
    const found = patternOf(played[1].pos, pv.slice(2), gain, mate !== null);
    if (found && found.kind !== 'pin') next = { reply: played[1].san, san: played[2].san, motif: found };
  }
  const penultimate = played.length > 1 ? played[played.length - 2].pos : before;
  return { uci: played[0].uci, san: played[0].san, mate, backRank: mated && isBackRankMate(penultimate, final.move) !== null, motif, next, gain, wins };
}

/** The pattern a line turns on, whether it comes at once or a move later. */
export const patternIn = (idea: Idea | null): MotifKind | null => (idea ? (idea.backRank ? 'backRank' : (idea.motif?.kind ?? idea.next?.motif.kind ?? null)) : null);

// ---- why a move was worse than the best one ----------------------------------------------------------

/** What an error comes down to. Statistics and the list of things to work on are built from these. */
export type Theme = MotifKind | 'missedMate' | 'allowedMate' | 'kingSafety' | 'pawnStructure' | 'quiet';

/** How a piece came to be lost. */
export type Hanging = { how: 'moved' | 'left' | 'unguarded' | 'exposed'; piece: string; square: string; loose: boolean };

/** Rules of thumb a quiet move went against. */
export type Principle =
  | { kind: 'develop' | 'castle' | 'sameTwice' | 'queenEarly' | 'pushPasser' | 'kingActive' | 'tradeBehind' | 'tradeAhead' }
  | { kind: 'rim' | 'passive'; piece: string; square: string; reach: number };

export interface Diagnosis {
  theme: Theme;
  /** Did the player overlook a chance, or let the opponent have one? */
  about: 'missed' | 'allowed' | 'neither';
  missed: Idea | null;
  allowed: Idea | null;
  hanging: Hanging | null;
  /** The reply carries out something that was already threatened before the move. */
  ignored: ThreatInfo | null;
  king: KingNote | null;
  /** Enemy pieces aimed at the player's king after the move. */
  attackers: number;
  structure: StructureNote | null;
  principle: Principle | null;
}

const HOME_MINORS: readonly (readonly number[])[] = [[1, 2, 5, 6], [57, 58, 61, 62]];
const atHome = (p: Position, side: Side): number =>
  HOME_MINORS[side].filter((sq) => { const c = p.board[sq]; return c && sideOf(c) === side && (typeOf(c) === KNIGHT || typeOf(c) === BISHOP); }).length;

const HOME_OF: Record<number, readonly number[]> = { [KNIGHT]: [1, 6], [BISHOP]: [2, 5], [ROOK]: [0, 7], [QUEEN]: [3] };
const onHomeSquare = (sq: number, type: number, side: Side): boolean => HOME_OF[type]?.includes(side === 0 ? sq : sq - 56) ?? false;

function principleOf(m: MoveReview, before: Position, after: Position, move: Move): Principle | null {
  if (!m.bestUci || m.bestUci === m.uci) return null;
  const side = before.turn;
  const type = typeOf(before.board[move.from]);
  const best = uciToMove(m.bestUci);
  const takes = capturedBy(before, move) !== 0;
  const wants = quietPurpose(before, best, m.phase);
  const does = quietPurpose(before, move, m.phase);
  const danger = winnablePieces(passTurn(before), 2).some((w) => w.square === move.from);
  if (m.phase === 'opening' && !takes && !danger) {
    if (wants?.kind === 'castles' && does?.kind !== 'develops') return { kind: 'castle' };
    if (type === QUEEN && atHome(before, side) >= 3) return { kind: 'queenEarly' };
    if (type !== PAWN && type !== KING && !onHomeSquare(move.from, type, side) && atHome(before, side) >= 2) return { kind: 'sameTwice' };
    if (wants?.kind === 'develops' && !does) return { kind: 'develop' };
  }
  const reach = attacksFrom(after.board, move.to).filter((sq) => !after.board[sq] || sideOf(after.board[sq]) !== side).length;
  const spot = { piece: PIECE_NAMES[type], square: squareName(move.to), reach };
  if (type === KNIGHT && !takes && !danger && (fileOf(move.to) === 0 || fileOf(move.to) === 7)) return { kind: 'rim', ...spot };
  if (m.phase === 'endgame') {
    if (typeOf(before.board[best.from]) === PAWN && fileOf(best.from) === fileOf(best.to) && pawnFeatures(before, side).passed.has(best.from)) return { kind: 'pushPasser' };
    if (wants?.kind === 'kingActive' && type !== KING) return { kind: 'kingActive' };
  }
  const balance = materialBalance(before.board, side);
  if (balance <= -2 && takes && tradeWords(before, [m.uci, ...m.reply])) return { kind: 'tradeBehind' };
  if (balance >= 3 && !takes && tradeWords(before, m.bestLine)) return { kind: 'tradeAhead' };
  if (type !== PAWN && type !== KING && !takes && !danger) {
    const had = attacksFrom(before.board, move.from).filter((sq) => !before.board[sq] || sideOf(before.board[sq]) !== side).length;
    if (reach <= 3 && had - reach >= 4) return { kind: 'passive', ...spot };
  }
  return null;
}

function howHanging(before: Position, move: string, motif: Motif): Hanging {
  const m = uciToMove(move);
  const target = motif.targets[0];
  const base = { piece: target.piece, square: target.square, loose: Boolean(motif.loose) };
  if (squareName(m.to) === target.square) return { ...base, how: 'moved' };
  if (winnablePieces(passTurn(before), 2).some((w) => squareName(w.square) === target.square)) return { ...base, how: 'left' };
  const guarded = attacksFrom(before.board, m.from).some((sq) => squareName(sq) === target.square);
  return { ...base, how: guarded ? 'unguarded' : 'exposed' };
}

export function diagnose(review: GameReview, index: number): Diagnosis {
  const m = review.moves[index];
  const fenBefore = review.positions[index].fen;
  const fenAfter = review.positions[index + 1].fen;
  const before = parseFen(fenBefore);
  const after = parseFen(fenAfter);
  const move = uciToMove(m.uci);
  const them = m.color === 'w' ? 'b' : 'w';
  const missed = m.bestUci && m.bestUci !== m.uci ? ideaOf(fenBefore, m.bestLine, m.bestScore) : null;
  const allowed = ideaOf(fenAfter, m.reply, m.score);
  const taken = capturedBy(before, move);
  const cost = (allowed?.gain ?? 0) - (taken ? VALUE[typeOf(taken)] : 0);
  const chance = missed?.gain ?? 0;
  const base = {
    missed, allowed, hanging: null as Hanging | null, king: kingWeakening(before, move), attackers: kingAttackers(after, toSide(m.color)),
    structure: structureChange(before, move), ignored: m.threat && allowed && allowed.uci === m.threat.uci ? m.threat : null,
    principle: principleOf(m, before, after, move),
  };
  const was = mateFor(m.bestScore, m.color);
  const is = mateFor(m.score, m.color);
  if (was !== null && was > 0 && (is === null || is < 0)) return { ...base, theme: missed?.backRank ? 'backRank' : 'missedMate', about: 'missed' };
  const theirMate = mateFor(m.score, them);
  if (theirMate !== null && theirMate > 0 && !((mateFor(m.bestScore, them) ?? 0) > 0)) return { ...base, theme: allowed?.backRank ? 'backRank' : 'allowedMate', about: 'allowed' };
  // Material decides only when the two lines really differ in it.
  if (chance + cost >= 1) {
    const missedMain = m.label === 'miss' ? chance >= 1 : chance > cost;
    if (missedMain && missed) return { ...base, theme: patternIn(missed) ?? (chance >= 2 ? 'hanging' : 'quiet'), about: 'missed' };
    if (cost >= 1 && allowed) {
      const pattern = allowed.motif;
      if (pattern?.kind === 'hanging') return { ...base, theme: 'hanging', about: 'allowed', hanging: howHanging(before, m.uci, pattern) };
      return { ...base, theme: patternIn(allowed) ?? 'quiet', about: 'allowed' };
    }
  }
  if (base.king || base.attackers >= 3) return { ...base, theme: 'kingSafety', about: 'neither' };
  if (base.structure && base.structure.kind !== 'passed' && base.structure.whose === 'own') return { ...base, theme: 'pawnStructure', about: 'neither' };
  return { ...base, theme: 'quiet', about: 'neither' };
}

// ---- what a good move does ---------------------------------------------------------------------------

export interface Merit {
  idea: Idea | null;
  mates: boolean;
  recapture: boolean;
  /** Even exchange, in words: "queens", "a pair of rooks", "the bishop for the knight". */
  trade: string | null;
  check: boolean;
  /** The opponent's threat it takes care of. */
  meets: ThreatInfo | null;
  /** What it threatens next. */
  makes: ThreatInfo | null;
  saves: { piece: string; square: string; how: 'moves' | 'protects' } | null;
  quiet: QuietNote | null;
  structure: StructureNote | null;
  /** The piece now bears on the enemy king, together with this many in all. */
  attackers: number | null;
  /** The piece reaches many more squares than before. */
  active: string | null;
}

function tradeWords(before: Position, line: readonly string[]): string | null {
  if (line.length < 2) return null;
  const [m, reply] = line.map(uciToMove);
  const taken = capturedBy(before, m);
  if (!taken || reply.to !== m.to) return null;
  const [mine, theirs] = [typeOf(before.board[m.from]), typeOf(taken)];
  if (VALUE[mine] !== VALUE[theirs]) return null;
  if (mine !== theirs) return `the ${PIECE_NAMES[mine]} for the ${PIECE_NAMES[theirs]}`;
  return mine === QUEEN ? 'queens' : `a pair of ${PIECE_NAMES[mine]}s`;
}

interface MoveInPlay {
  fen: string;
  uci: string;
  /** Expected play after it. */
  reply: readonly string[];
  score: Score;
  phase: MoveReview['phase'];
  last: Pick<MoveReview, 'san' | 'uci'> | null;
  meets: ThreatInfo | null;
  makes: ThreatInfo | null;
}

function meritFor({ fen, uci, reply, score, phase, last, meets, makes }: MoveInPlay): Merit {
  const before = parseFen(fen);
  const move = uciToMove(uci);
  const after = applyMove(before, move);
  const line = [uci, ...reply];
  const inDanger = winnablePieces(passTurn(before), 2);
  const still = new Set(winnablePieces(after, 2).map((w) => w.square));
  const mover = inDanger.find((w) => w.square === move.from);
  const stays = inDanger.find((w) => w.square !== move.from && !still.has(w.square) && after.board[w.square] === before.board[w.square]);
  const name = (w: { square: number; type: number }) => ({ piece: PIECE_NAMES[w.type], square: squareName(w.square) });
  const type = typeOf(before.board[move.from]);
  const enemy = other(before.turn);
  const attackers = kingAttackers(after, enemy);
  const reach = (p: Position, sq: number) => attacksFrom(p.board, sq).filter((t) => !p.board[t] || sideOf(p.board[t]) === enemy).length;
  const trade = tradeWords(before, line);
  return {
    idea: ideaOf(fen, line, score),
    check: inCheck(after),
    mates: isCheckmate(after),
    recapture: Boolean(last && last.san.includes('x') && last.uci.slice(2, 4) === uci.slice(2, 4)),
    // Half-way through a trade, carrying on with it is no threat.
    trade, meets, makes: trade ? null : makes,
    saves: mover && !still.has(move.to) ? { ...name(mover), how: 'moves' } : stays ? { ...name(stays), how: 'protects' } : null,
    quiet: quietPurpose(before, move, phase),
    structure: structureChange(before, move),
    attackers: attackers >= 2 && attackers > kingAttackers(before, enemy) ? attackers : null,
    active: type !== PAWN && type !== KING && after.board[move.to] === makeCode(type, before.turn) && reach(after, move.to) - reach(before, move.from) >= 4 ? PIECE_NAMES[type] : null,
  };
}

/** What the move played does. */
export function meritOf(review: GameReview, index: number): Merit {
  const m = review.moves[index];
  return meritFor({
    fen: review.positions[index].fen, uci: m.uci, reply: m.reply, score: m.score, phase: m.phase, last: review.moves[index - 1] ?? null,
    meets: m.threat && m.loss <= 0.03 ? m.threat : null, makes: review.moves[index + 1]?.threat ?? null,
  });
}

/** What the engine's choice would have done instead. */
export function bestMerit(review: GameReview, index: number): Merit | null {
  const m = review.moves[index];
  if (!m.bestUci || m.bestUci === m.uci) return null;
  return meritFor({
    fen: review.positions[index].fen, uci: m.bestUci, reply: m.bestLine.slice(1), score: m.bestScore, phase: m.phase, last: review.moves[index - 1] ?? null,
    meets: m.threat ?? null, makes: null,
  });
}

/** What a threat would do: the side that makes it gets to move again. */
export const threatIdea = (fen: string, threat: ThreatInfo): Idea | null => ideaOf(toFen(passTurn(parseFen(fen))), threat.pv, threat.score);
