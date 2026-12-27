import { memo } from 'react';
import { formOf, taskName, type Problem } from '@/core/problems/catalog';
import type { Outcome } from '@/core/puzzles/log';
import { navigate } from '@/store/route';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { LevelTag } from '@/ui/puzzles/LevelTag';
import { OutcomeMark } from '@/ui/puzzles/PuzzleCard';

/** How far the estimated difficulty of a problem may be off, each way. */
export const SPREAD = 150;

/** A problem to pick: the diagram, how hard it is, and how it went. */
export const ProblemCard = memo(function ProblemCard({ problem: p, result }: { problem: Problem; result?: Outcome }) {
  const task = taskName(p);
  // Where all have the same task, the page has said it already.
  const alike = p.type === 'mate2' || p.type === 'mate3';
  const form = p.type === 'pieces' || p.type === 'boards' || p.type === 'rules' ? formOf(p) : '';
  return (
    <button type="button" className="panel grid content-start gap-2 p-2.5 text-left hover:bg-raised" onClick={() => navigate({ screen: 'problem', id: p.id })}>
      <span className="relative block">
        <MiniBoard fen={p.fen} size={200} className="h-auto! w-full!" />
        {result && <span className="absolute -top-1.5 -right-1.5"><OutcomeMark result={result} size={26} /></span>}
      </span>
      <LevelTag rating={p.rating} spread={SPREAD} estimate className="flex-wrap whitespace-normal!" />
      {!alike && <span className="text-sm text-muted">{form ? `${form}, ${task[0].toLowerCase()}${task.slice(1)}` : task}</span>}
      {p.source && <span className="text-sm font-semibold">{p.source}</span>}
    </button>
  );
});
