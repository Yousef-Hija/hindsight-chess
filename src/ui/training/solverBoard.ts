import type { LabelId } from '@/config/labels';
import { solved } from '@/core/training/solver';
import type { ColorChar } from '@/core/types';
import { verdictLabel, type useSolver } from '@/store/solver';
import type { Arrow } from '@/ui/board/Arrows';
import type { SquareMark } from '@/ui/board/Board';

export const THREAT_COLOR = '#ffaa00';
const HINT_COLOR = '#ffd22e';
const squares = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

export interface SolverBoard {
  fen: string;
  lastMove: { from: string; to: string } | null;
  label: LabelId | null;
  arrows: Arrow[];
  marks: SquareMark[];
  movable: ColorChar | 'none';
}

/** What the board shows while an exercise is being solved. Null when there is none. */
export function solverBoard(s: ReturnType<typeof useSolver.getState>): SolverBoard | null {
  const { exercise: e, attempt: a, status, hints } = s;
  if (!e) return null;
  const best = e.lines[0]?.pv[0];
  const judged = a && (status === 'judged' || status === 'shown');
  return {
    fen: a?.fen ?? e.fen,
    lastMove: a ? squares(a.uci) : e.lastMove,
    label: judged ? (status === 'shown' ? 'best' : verdictLabel[a.verdict]) : null,
    // The answer to a move that fails.
    arrows: judged && a.reply[0] && status === 'judged' && !solved(a.verdict) ? [{ ...squares(a.reply[0]), color: THREAT_COLOR }] : [],
    marks: !a && best && hints ? [{ square: best.slice(0, 2), color: HINT_COLOR }, ...(hints > 1 ? [{ square: best.slice(2, 4), color: HINT_COLOR, kind: 'ring' as const }] : [])] : [],
    movable: status === 'trying' ? e.side : 'none',
  };
}
