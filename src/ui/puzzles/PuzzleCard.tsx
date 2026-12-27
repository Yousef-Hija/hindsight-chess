import { memo } from 'react';
import { applyMove, parseFen, toFen, uciToMove } from '@/core/chess/position';
import type { Outcome } from '@/core/puzzles/log';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { Icon, type IconName } from '@/ui/common/Icon';
import { LevelTag } from './LevelTag';

export const OUTCOME: Record<Outcome, { name: string; icon: IconName; color: string }> = {
  good: { name: 'Solved', icon: 'check', color: 'var(--win)' },
  help: { name: 'Solved with help', icon: 'hint', color: 'var(--marker)' },
  bad: { name: 'Not solved', icon: 'close', color: 'var(--loss)' },
};

export const OutcomeMark = ({ result, size = 22 }: { result: Outcome; size?: number }) => (
  <span className="inline-grid shrink-0 place-items-center rounded-full text-white" style={{ width: size, height: size, background: OUTCOME[result].color }} role="img" aria-label={OUTCOME[result].name}>
    <Icon name={OUTCOME[result].icon} size={size * 0.62} />
  </span>
);

/** The position to solve, after the move that leads to it. */
export const firstPosition = (p: RatedPuzzle): string => toFen(applyMove(parseFen(p.fen), uciToMove(p.moves[0])));
export const solverSide = (p: RatedPuzzle): 'w' | 'b' => (p.fen.split(' ')[1] === 'w' ? 'b' : 'w');

/** A puzzle to pick: the position, how hard it is, and whether it was solved. */
export const PuzzleCard = memo(function PuzzleCard({ puzzle, result, onOpen }: { puzzle: RatedPuzzle; result?: Outcome; onOpen: (p: RatedPuzzle) => void }) {
  const side = solverSide(puzzle);
  return (
    <button type="button" className="panel group grid content-start gap-2 p-2.5 text-left hover:bg-raised" onClick={() => onOpen(puzzle)}>
      <span className="relative block">
        <MiniBoard fen={firstPosition(puzzle)} orientation={side} size={200} className="h-auto! w-full!" />
        {result && <span className="absolute -top-1.5 -right-1.5"><OutcomeMark result={result} size={26} /></span>}
      </span>
      <LevelTag rating={puzzle.rating} spread={puzzle.spread} className="flex-wrap whitespace-normal!" />
      <span className="text-sm text-muted">{side === 'w' ? 'White' : 'Black'} to move</span>
    </button>
  );
});
