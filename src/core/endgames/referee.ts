/** The engine as referee and opponent, for endings with more men than the tables know. */
import { applyMove, legalMoves, moveToUci, parseFen, toFen, uciToMove } from '@/core/chess/position';
import type { PositionEval, Score } from '@/core/review/types';
import type { ColorChar } from '@/core/types';
import type { Ending } from './catalog';
import type { Look } from './play';

/** Searches one position. */
export type Search = (request: { fen: string; depth: number; multipv: number; capMs: number }) => Promise<PositionEval>;

export const REFEREE = {
  /** Depth for judging a move. Draws compare several moves, which takes longer, and need less. */
  depth: 20,
  drawDepth: 16,
  /** Depth for counting the replies that hold. */
  replyDepth: 10,
  /** Longest search, in milliseconds. Blocked positions take forever otherwise. */
  capMs: 2500,
  replyCapMs: 400,
  /** Centipawns from which on an ending is won. Draws stay well below it, wins well above. */
  won: 180,
  /** Moves of the attacker that are compared for the traps they set, and how much worse they may be. */
  choices: 4,
  slack: 40,
} as const;

const value = (s: Score, side: ColorChar): number => (side === 'w' ? 1 : -1) * (s.final !== undefined ? 0 : s.mate !== undefined ? Math.sign(s.mate) * 10_000 : s.cp ?? 0);

/** The reader still gets what the ending asks for, by the engine's score. */
export const keepsBy = (e: Ending, score: Score): boolean => (e.goal === 'draw' ? value(score, e.side) > -REFEREE.won : value(score, e.side) >= REFEREE.won);

/** Judges a position with the opponent to move and finds the answer: the best one, or for a draw the one that sets the most traps. */
export async function refereeAnswer(e: Ending, fen: string, search: Search): Promise<Look & { reply: string }> {
  const draw = e.goal === 'draw';
  const found = await search({ fen, depth: draw ? REFEREE.drawDepth : REFEREE.depth, multipv: draw ? REFEREE.choices : 1, capMs: REFEREE.capMs });
  const [best] = found.lines;
  const keeps = keepsBy(e, best.score);
  const out = { keeps, n: null, reply: best.pv[0] };
  if (!draw || !keeps) return out;
  const enemy: ColorChar = e.side === 'w' ? 'b' : 'w';
  const near = found.lines.filter((l) => value(l.score, enemy) >= value(best.score, enemy) - REFEREE.slack);
  if (near.length < 2) return out;
  // The fewer replies hold, the harder the defence.
  let fewest = Infinity;
  const pos = parseFen(fen);
  for (const l of near) {
    const next = applyMove(pos, uciToMove(l.pv[0]));
    const all = legalMoves(next).length;
    if (!all) continue;
    const replies = await search({ fen: toFen(next), depth: REFEREE.replyDepth, multipv: all, capMs: REFEREE.replyCapMs });
    const holding = replies.lines.filter((r) => keepsBy(e, r.score)).length;
    if (holding && holding / all < fewest) {
      fewest = holding / all;
      out.reply = l.pv[0];
    }
  }
  return out;
}

/** The reader's best move. */
export async function refereeBest(fen: string, search: Search): Promise<{ uci: string; n: null }> {
  const moves = legalMoves(parseFen(fen));
  if (moves.length === 1) return { uci: moveToUci(moves[0]), n: null };
  return { uci: (await search({ fen, depth: REFEREE.depth, multipv: 1, capMs: REFEREE.capMs })).lines[0].pv[0], n: null };
}
