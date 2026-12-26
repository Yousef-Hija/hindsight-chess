/**
 * Tactical and positional patterns, found on the board alone. Every detector prefers saying nothing over
 * saying something wrong: the coach turns these into sentences.
 */
import {
  applyMove, attackersOf, attacksFrom, BISHOP, capturedBy, captureValue, exchangeGain, fileOf, inCheck, isAttacked, isCastling, isCheckmate, isSlider, KING, kingSquare,
  KING_TARGETS, KNIGHT, legalMoves, makeCode, other, PAWN, PIECE_NAMES, QUEEN, rankOf, RAYS, ROOK, sideOf, slidesAlong, squareName, typeOf, uciToMove,
  VALUE, winnablePieces, type Move, type Position, type Side,
} from '../chess/position';

export type MotifKind = 'hanging' | 'fork' | 'pin' | 'skewer' | 'discovered' | 'backRank' | 'trapped' | 'overloaded' | 'removedGuard';

export interface PieceAt {
  piece: string;
  square: string;
}

export interface Motif {
  kind: MotifKind;
  /** The piece that does it. For an overloaded defender: the defender. */
  by: PieceAt;
  /** What it is aimed at. For pins and skewers: the piece in front, then the one behind. */
  targets: PieceAt[];
  /** The king is one of the targets. */
  check?: boolean;
  /** Hanging: nothing protects the piece. */
  loose?: boolean;
}

const at = (p: Position, sq: number): PieceAt => ({ piece: PIECE_NAMES[typeOf(p.board[sq])], square: squareName(sq) });
/** The same position with the other side to move, even when that side's king is in check. */
export const passTurn = (p: Position): Position => ({ ...p, turn: other(p.turn), ep: -1 });

/** What `from` wins by taking on `to`, if its side could move now. Kings count as a big win. */
function gainOn(after: Position, side: Side, from: number, to: number): number {
  if (typeOf(after.board[to]) === KING) return 100;
  return captureValue({ ...after, turn: side, ep: -1 }, { from, to, promo: 0 });
}

/** One piece attacking two or more things worth having. */
export function findFork(before: Position, m: Move): Motif | null {
  if (isCastling(before, m)) return null;
  const after = applyMove(before, m);
  const side = before.turn;
  if (exchangeGain(after, m.to) > 0) return null;
  const type = typeOf(after.board[m.to]);
  const had = new Set(attacksFrom(before.board, m.from));
  const targets = attacksFrom(after.board, m.to)
    .filter((t) => after.board[t] && sideOf(after.board[t]) !== side)
    .filter((t) => (type === KING ? typeOf(after.board[t]) !== KING : true) && gainOn(after, side, m.to, t) >= 2)
    .sort((a, b) => VALUE[typeOf(after.board[b])] - VALUE[typeOf(after.board[a])]);
  if (targets.length < 2 || targets.every((t) => had.has(t))) return null;
  return { kind: 'fork', by: at(after, m.to), targets: targets.slice(0, 3).map((t) => at(after, t)), check: targets.some((t) => typeOf(after.board[t]) === KING) };
}

/** Lines from a slider through one enemy piece to another. */
function linesThrough(p: Position, from: number, side: Side): { front: number; back: number }[] {
  const type = typeOf(p.board[from]);
  const out: { front: number; back: number }[] = [];
  for (let d = 0; d < 8; d++) {
    if (!slidesAlong(type, d)) continue;
    const hit = RAYS[d][from].filter((s) => p.board[s]).slice(0, 2);
    if (hit.length === 2 && hit.every((s) => sideOf(p.board[s]) !== side)) out.push({ front: hit[0], back: hit[1] });
  }
  return out;
}

function lineMotif(before: Position, m: Move, want: 'pin' | 'skewer'): Motif | null {
  const after = applyMove(before, m);
  const side = before.turn;
  const type = typeOf(after.board[m.to]);
  if (!isSlider(type) || isCastling(before, m) || exchangeGain(after, m.to) > 0) return null;
  const had = linesThrough(before, m.from, side);
  for (const { front, back } of linesThrough(after, m.to, side)) {
    if (had.some((h) => h.front === front && h.back === back)) continue;
    const [vf, vb] = [VALUE[typeOf(after.board[front])], VALUE[typeOf(after.board[back])]];
    const worthBack = typeOf(after.board[back]) === KING || vb > VALUE[type] || !isAttacked(after.board, back, other(side));
    if (want === 'pin' && vf < vb && vf >= 3 && vb >= 5 && worthBack) return { kind: 'pin', by: at(after, m.to), targets: [at(after, front), at(after, back)], check: typeOf(after.board[back]) === KING };
    const mustMove = typeOf(after.board[front]) === KING || vf > VALUE[type] || !isAttacked(after.board, front, other(side));
    if (want === 'skewer' && vf >= vb && vf >= 5 && vb >= 3 && worthBack && mustMove && typeOf(after.board[back]) !== KING)
      return { kind: 'skewer', by: at(after, m.to), targets: [at(after, front), at(after, back)], check: typeOf(after.board[front]) === KING };
  }
  return null;
}

export const findPin = (before: Position, m: Move): Motif | null => lineMotif(before, m, 'pin');
export const findSkewer = (before: Position, m: Move): Motif | null => lineMotif(before, m, 'skewer');

/** A piece steps aside and the one behind it attacks something. */
export function findDiscovered(before: Position, m: Move): Motif | null {
  if (isCastling(before, m)) return null;
  const after = applyMove(before, m);
  const side = before.turn;
  let best: { from: number; target: number; gain: number } | null = null;
  for (let sq = 0; sq < 64; sq++) {
    const code = after.board[sq];
    if (!code || sq === m.to || sideOf(code) !== side || !isSlider(typeOf(code))) continue;
    const had = attacksFrom(before.board, sq);
    // Only lines that ran through the square just left.
    if (!had.includes(m.from)) continue;
    for (const t of attacksFrom(after.board, sq)) {
      if (had.includes(t) || !after.board[t] || sideOf(after.board[t]) === side) continue;
      const gain = gainOn(after, side, sq, t);
      if (gain >= 2 && (!best || gain > best.gain)) best = { from: sq, target: t, gain };
    }
  }
  return best ? { kind: 'discovered', by: at(after, best.from), targets: [at(after, best.target)], check: typeOf(after.board[best.target]) === KING } : null;
}

/** Mate along the back rank to a king shut in by its own pieces. */
export function isBackRankMate(before: Position, m: Move): Motif | null {
  const after = applyMove(before, m);
  if (!isCheckmate(after)) return null;
  const type = typeOf(after.board[m.to]);
  const victim = after.turn;
  const king = kingSquare(after.board, victim);
  const home = victim === 0 ? 0 : 7;
  if ((type !== ROOK && type !== QUEEN) || rankOf(king) !== home || rankOf(m.to) !== home) return null;
  const ahead = KING_TARGETS[king].filter((s) => rankOf(s) !== home);
  const own = ahead.filter((s) => after.board[s] && sideOf(after.board[s]) === victim).length;
  return own >= 2 || own === ahead.length ? { kind: 'backRank', by: at(after, m.to), targets: [at(after, king)], check: true } : null;
}

/** An enemy piece that is attacked and cannot be saved. `p` has the owner to move. */
export function findTrapped(p: Position): Motif | null {
  const attacker = passTurn(p);
  if (inCheck(p)) return null;
  for (const prey of winnablePieces(attacker, 2)) {
    if (VALUE[prey.type] < 3 || prey.type === KING) continue;
    const saved = legalMoves(p).some((m) => {
      const next = applyMove(p, m);
      const won = capturedBy(p, m) ? VALUE[typeOf(capturedBy(p, m))] : 0;
      const where = m.from === prey.square ? m.to : prey.square;
      const still = winnablePieces(next, 1).find((w) => w.square === where);
      return (still?.gain ?? 0) - won < 2;
    });
    if (!saved) return { kind: 'trapped', by: at(p, prey.capture.from), targets: [at(p, prey.square)] };
  }
  return null;
}

/** The biggest thing the side to move can take for free or at a profit. */
export function findHanging(p: Position, minGain = 2): Motif | null {
  const best = winnablePieces(p, minGain)[0];
  if (!best) return null;
  return { kind: 'hanging', by: at(p, best.capture.from), targets: [at(p, best.square)], loose: attackersOf(p.board, best.square, other(p.turn)).length === 0 };
}

/**
 * A defender with two jobs, seen along a line: something it guards is taken, it takes back, and the other
 * thing it guarded falls. Also the simpler case where the guard itself is taken first.
 */
export function findOverloaded(before: Position, line: readonly string[]): Motif | null {
  if (line.length < 3) return null;
  const [first, second, third] = line.map(uciToMove);
  const side = before.turn;
  if (!capturedBy(before, first)) return null;
  const mid = applyMove(before, first);
  if (second.to !== first.to) return null;
  const last = applyMove(mid, second);
  const prize = capturedBy(last, third);
  if (!prize || third.to === first.to || VALUE[typeOf(prize)] < 3 || captureValue(last, third) < 2) return null;
  // The prize was safe to begin with.
  if (before.board[third.to] !== last.board[third.to]) return null;
  if (winnablePieces(before, 2).some((w) => w.square === third.to)) return null;
  const guards = (sq: number) => attacksFrom(before.board, sq).includes(third.to) && sideOf(before.board[sq]) !== side;
  if (guards(second.from) && before.board[second.from]) return { kind: 'overloaded', by: at(before, second.from), targets: [at(before, first.to), at(before, third.to)] };
  if (guards(first.to)) return { kind: 'removedGuard', by: at(before, first.to), targets: [at(before, third.to)] };
  return null;
}

// ---- pawns and kings ---------------------------------------------------------------------------

export interface PawnFeatures {
  doubled: Set<number>;
  isolated: Set<number>;
  passed: Set<number>;
}

export function pawnFeatures(p: Position, side: Side): PawnFeatures {
  const mine: number[] = [];
  const theirs: number[] = [];
  p.board.forEach((code, sq) => {
    if (typeOf(code) === PAWN) (sideOf(code) === side ? mine : theirs).push(sq);
  });
  const files = new Map<number, number>();
  for (const sq of mine) files.set(fileOf(sq), (files.get(fileOf(sq)) ?? 0) + 1);
  const ahead = (a: number, b: number) => (side === 0 ? rankOf(b) > rankOf(a) : rankOf(b) < rankOf(a));
  return {
    // Named by file, so a doubled pawn that advances is not news.
    doubled: new Set([...files].filter(([, n]) => n > 1).map(([f]) => f)),
    isolated: new Set(mine.filter((sq) => !files.has(fileOf(sq) - 1) && !files.has(fileOf(sq) + 1)).map(fileOf)),
    passed: new Set(mine.filter((sq) => !theirs.some((t) => Math.abs(fileOf(t) - fileOf(sq)) <= 1 && ahead(sq, t)) && !mine.some((o) => fileOf(o) === fileOf(sq) && ahead(sq, o)))),
  };
}

export type StructureNote =
  | { kind: 'passed'; square: string }
  | { kind: 'doubled' | 'isolated'; file: string; whose: 'own' | 'theirs' };

/** The most telling change in pawn structure, if any. */
export function structureChange(before: Position, m: Move): StructureNote | null {
  const after = applyMove(before, m);
  const side = before.turn;
  const [was, is] = [pawnFeatures(before, side), pawnFeatures(after, side)];
  const passed = [...is.passed].find((sq) => !was.passed.has(sq) && !was.passed.has(m.from));
  if (passed !== undefined) return { kind: 'passed', square: squareName(passed) };
  const [theirsWas, theirsIs] = [pawnFeatures(before, other(side)), pawnFeatures(after, other(side))];
  const fresh = (now: Set<number>, then: Set<number>) => [...now].find((f) => !then.has(f));
  const file = (f: number) => 'abcdefgh'[f];
  const isolated = fresh(is.isolated, was.isolated);
  const doubled = fresh(is.doubled, was.doubled);
  if (doubled !== undefined) return { kind: 'doubled', file: file(doubled), whose: 'own' };
  if (isolated !== undefined) return { kind: 'isolated', file: file(isolated), whose: 'own' };
  const theirIsolated = fresh(theirsIs.isolated, theirsWas.isolated);
  if (theirIsolated !== undefined) return { kind: 'isolated', file: file(theirIsolated), whose: 'theirs' };
  return null;
}

export type KingNote = 'shield' | 'castling' | 'walk';

const heavyPieces = (p: Position, side: Side): number => {
  let n = 0;
  for (const code of p.board) if (code && sideOf(code) === side && (typeOf(code) === QUEEN || typeOf(code) === ROOK)) n += typeOf(code) === QUEEN ? 2 : 1;
  return n;
};

/** How a move weakens its own king: the pawns in front move, castling is given up, or the king walks out. */
export function kingWeakening(before: Position, m: Move): KingNote | null {
  const side = before.turn;
  const type = typeOf(before.board[m.from]);
  // Without enemy heavy pieces an open king is often a strong one.
  if (heavyPieces(before, other(side)) < 3) return null;
  const king = kingSquare(before.board, side);
  const home = side === 0 ? 0 : 7;
  if (type === KING) {
    if (isCastling(before, m)) return null;
    const rights = side === 0 ? before.castling & 3 : before.castling & 12;
    if (rights) return 'castling';
    return rankOf(m.to) !== home && rankOf(m.from) === home && !inCheck(before) ? 'walk' : null;
  }
  const castled = rankOf(king) === home && (fileOf(king) >= 6 || fileOf(king) <= 2);
  const near = Math.abs(fileOf(m.from) - fileOf(king)) <= 1;
  const step = Math.abs(rankOf(m.from) - home);
  return type === PAWN && castled && near && step === 1 ? 'shield' : null;
}

/** Enemy pieces that bear on the squares around a king. */
export function kingAttackers(p: Position, side: Side): number {
  const king = kingSquare(p.board, side);
  const zone = new Set([king, ...KING_TARGETS[king]]);
  let n = 0;
  p.board.forEach((code, sq) => {
    if (code && sideOf(code) !== side && typeOf(code) !== PAWN && typeOf(code) !== KING && attacksFrom(p.board, sq).some((t) => zone.has(t))) n++;
  });
  return n;
}

// ---- quiet moves ---------------------------------------------------------------------------------

export type QuietNote =
  | { kind: 'castles' } | { kind: 'develops'; piece: string } | { kind: 'centre' } | { kind: 'openFile'; file: string; half: boolean }
  | { kind: 'kingActive' } | { kind: 'outpost'; piece: string; square: string } | { kind: 'seventh' };

const HOME: Record<number, readonly number[]> = { [makeCode(KNIGHT, 0)]: [1, 6], [makeCode(BISHOP, 0)]: [2, 5], [makeCode(KNIGHT, 1)]: [57, 62], [makeCode(BISHOP, 1)]: [58, 61] };

/** The plain purpose of a move with no tactics in it. */
export function quietPurpose(before: Position, m: Move, phase: 'opening' | 'middlegame' | 'endgame'): QuietNote | null {
  const side = before.turn;
  const code = before.board[m.from];
  const type = typeOf(code);
  if (isCastling(before, m)) return { kind: 'castles' };
  if (phase === 'opening' && HOME[code]?.includes(m.from)) return { kind: 'develops', piece: PIECE_NAMES[type] };
  if (phase === 'opening' && type === PAWN && [27, 28, 35, 36].includes(m.to)) return { kind: 'centre' };
  const after = applyMove(before, m);
  const pawnsOn = (f: number, s: Side) => [0, 1, 2, 3, 4, 5, 6, 7].some((r) => after.board[r * 8 + f] === makeCode(PAWN, s));
  if (type === ROOK && fileOf(m.from) !== fileOf(m.to) && !pawnsOn(fileOf(m.to), side)) return { kind: 'openFile', file: 'abcdefgh'[fileOf(m.to)], half: pawnsOn(fileOf(m.to), other(side)) };
  if (type === ROOK && rankOf(m.to) === (side === 0 ? 6 : 1) && rankOf(m.from) !== rankOf(m.to)) return { kind: 'seventh' };
  if (type === KING && phase === 'endgame') {
    const middle = (sq: number) => Math.max(Math.abs(fileOf(sq) - 3.5), Math.abs(rankOf(sq) - 3.5));
    if (middle(m.to) < middle(m.from)) return { kind: 'kingActive' };
  }
  const advanced = side === 0 ? rankOf(m.to) >= 4 : rankOf(m.to) <= 3;
  if (type === KNIGHT && advanced && fileOf(m.to) >= 2 && fileOf(m.to) <= 5) {
    // No enemy pawn can ever chase it away, and an own pawn holds it.
    const chase = after.board.some((c, sq) => c === makeCode(PAWN, other(side)) && Math.abs(fileOf(sq) - fileOf(m.to)) === 1 && (side === 0 ? rankOf(sq) > rankOf(m.to) : rankOf(sq) < rankOf(m.to)));
    const held = attackersOf(after.board, m.to, side).some((sq) => typeOf(after.board[sq]) === PAWN);
    if (!chase && held) return { kind: 'outpost', piece: 'knight', square: squareName(m.to) };
  }
  return null;
}
