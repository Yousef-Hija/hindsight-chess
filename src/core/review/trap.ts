/** Works out which replies a person would find natural, for Tricky moves. */
import { TRICKY } from '@/config/classification';
import {
  applyMove, capturedBy, captureValue, inCheck, moveToUci, parseFen, PIECE_NAMES, typeOf, uciToMove, winnablePieces, type Move, type Position,
} from '../chess/position';
import { sanOf } from '../chess/replay';
import type { MoveProbability } from '../maia/encode';
import type { ColorChar } from '../types';
import { expectedPoints } from './expected';
import type { PositionEval, TrapCheck, TrapReply } from './types';

/** Why a reply looks natural, in a few words, or null when nothing obvious speaks for it. */
export function appeal(pos: Position, m: Move, previousUci: string | null): string | null {
  const captured = capturedBy(pos, m);
  if (captured) {
    if (previousUci && previousUci.slice(2, 4) === moveToUci(m).slice(2, 4)) return 'takes back';
    const name = PIECE_NAMES[typeOf(captured)];
    return captureValue(pos, m) > 0 ? `wins a ${name}` : `takes a ${name}`;
  }
  const next = applyMove(pos, m);
  if (inCheck(next)) return 'gives check';
  const pass = (p: Position): Position => ({ ...p, turn: p.turn === 0 ? 1 : 0, ep: -1 });
  const already = new Set(winnablePieces(pos, 1).map((p) => p.square));
  const target = winnablePieces(pass(next), 1).find((p) => !already.has(p.square) && p.square !== m.to);
  return target ? `attacks the ${PIECE_NAMES[target.type]}` : null;
}

export interface NaturalReply {
  uci: string;
  prob: number | null;
  why: string;
  /** The most natural reply of all. */
  first: boolean;
}

/** Natural replies from Maia's policy: moves enough players of that level would choose. */
export function naturalFromPolicy(fen: string, policy: readonly MoveProbability[], previousUci: string): NaturalReply[] {
  const pos = parseFen(fen);
  return policy
    .filter((p) => p.prob >= TRICKY.natural)
    .slice(0, TRICKY.maxReplies)
    .map((p, i) => ({ uci: p.uci, prob: p.prob, why: appeal(pos, uciToMove(p.uci), previousUci) ?? 'looks natural', first: i === 0 }));
}

/** Fallback without Maia: forcing moves that a very shallow search likes. */
export function naturalFromSearch(shallow: PositionEval, side: ColorChar, k: number, previousUci: string): NaturalReply[] {
  const pos = parseFen(shallow.fen);
  const top = shallow.lines[0];
  if (!top) return [];
  const best = expectedPoints(top.score, side, k);
  return shallow.lines
    .filter((l) => best - expectedPoints(l.score, side, k) <= TRICKY.shallowGap)
    .flatMap((l): NaturalReply[] => {
      const why = appeal(pos, uciToMove(l.pv[0]), previousUci);
      return why ? [{ uci: l.pv[0], prob: null, why, first: l === top }] : [];
    })
    .slice(0, TRICKY.maxReplies);
}

/** Expected points for the side to move in each searched line. */
export const lineValues = (e: PositionEval, side: ColorChar, k: number): number[] => e.lines.map((l) => expectedPoints(l.score, side, k));

/** SAN of the replies that hold, and whether there may be more than were searched. */
export function holdingReplies(e: PositionEval, side: ColorChar, k: number): { ucis: string[]; manyHold: boolean } {
  const values = lineValues(e, side, k);
  const ucis = e.lines.filter((_, i) => values[0] - values[i] < TRICKY.holds).map((l) => l.pv[0]);
  return { ucis, manyHold: ucis.length > TRICKY.maxHolds };
}

/**
 * Puts it together once every natural reply has an evaluation.
 * @param replyEvals evaluation of the position after a reply, for replies outside the searched lines
 */
export function buildTrap(e: PositionEval, side: ColorChar, k: number, natural: readonly NaturalReply[], replyEvals: ReadonlyMap<string, PositionEval>): TrapCheck {
  const values = lineValues(e, side, k);
  const { ucis, manyHold } = holdingReplies(e, side, k);
  const replies: TrapReply[] = [];
  for (const r of natural) {
    const i = e.lines.findIndex((l) => l.pv[0] === r.uci);
    const after = replyEvals.get(r.uci);
    if (i < 0 && !after) continue;
    // Prefer the search of the position after the reply: it looks a move deeper into the punishment.
    const value = after ? expectedPoints(after.score, side, k) : values[i];
    const line = after?.lines[0] ? [r.uci, ...after.lines[0].pv] : i >= 0 ? e.lines[i].pv : [r.uci];
    replies.push({ uci: r.uci, san: sanOf(e.fen, r.uci), prob: r.prob, loss: Math.max(0, values[0] - value), why: r.why, first: r.first, line });
  }
  const known = replies.some((r) => r.prob !== null);
  const chance = (some: (r: TrapReply) => boolean) => (known ? replies.filter(some).reduce((s, r) => s + (r.prob ?? 0), 0) : null);
  return {
    holds: ucis.map((u) => sanOf(e.fen, u)),
    manyHold,
    replies: replies.sort((a, b) => b.loss * (b.prob ?? 1) - a.loss * (a.prob ?? 1)),
    fallFor: chance((r) => r.loss >= TRICKY.trapLoss),
    holdFor: chance((r) => r.loss < TRICKY.holds),
  };
}
