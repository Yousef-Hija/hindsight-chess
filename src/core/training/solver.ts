/** Judges an answer to "find a better move", for retrying mistakes and for training. */
import { expectedPoints } from '../review/expected';
import type { EngineLine } from '../review/types';
import type { ColorChar } from '../types';
import type { Grade } from './schedule';

export interface Exercise {
  id: string;
  kind: 'mistake' | 'trap';
  /** Position to solve, with the solver to move. */
  fen: string;
  side: ColorChar;
  /** The move that led here, to show on the board. */
  lastMove: { from: string; to: string } | null;
  /** Engine lines for the position, best first. */
  lines: EngineLine[];
  /** The move that was played in the game. For traps: the tempting reply. */
  avoid: string | null;
  /** Other moves the review has looked at, with their cost and how play goes on. */
  known?: { uci: string; loss: number; reply: string[] }[];
  /** Curve steepness for the solver's rating. */
  k: number;
}

/** L up to this still solves the exercise. */
export const ACCEPT_LOSS = 0.04;
/** L up to this earns "good, but there is better". */
export const CLOSE_LOSS = 0.1;

export type Verdict = 'best' | 'right' | 'close' | 'wrong';

/**
 * The move from the game never solves its own exercise. It can cost little and still be the point,
 * such as a mate that was missed in a won position.
 */
export const verdictFor = (e: Exercise, uci: string, loss: number): Verdict =>
  e.lines[0]?.pv[0] === uci ? 'best' : uci === e.avoid ? 'wrong' : loss <= ACCEPT_LOSS ? 'right' : loss <= CLOSE_LOSS ? 'close' : 'wrong';

export const solved = (v: Verdict): boolean => v === 'best' || v === 'right';

/** What a finished exercise is worth to its schedule. Being told both squares is being told the move. */
export const gradeFor = (o: { solved: boolean; misses: number; hints: number }): Grade =>
  !o.solved || o.hints >= 2 ? 'again' : o.misses || o.hints ? 'hard' : 'good';

/** What an answer costs and how play goes on, from what the review has seen. Null when it takes a search. */
export function knownAnswer(e: Exercise, uci: string): { loss: number; reply: string[] } | null {
  // Moves the review has judged keep the cost it gave them.
  const judged = e.known?.find((m) => m.uci === uci);
  if (judged) return { loss: judged.loss, reply: judged.reply };
  const best = e.lines[0];
  const line = e.lines.find((l) => l.pv[0] === uci);
  return best && line ? { loss: Math.max(0, expectedPoints(best.score, e.side, e.k) - expectedPoints(line.score, e.side, e.k)), reply: line.pv.slice(1) } : null;
}
