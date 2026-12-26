import { timeLeft } from '@/core/review/progress';
import { useReviews } from '@/store/reviews';
import { Progress } from '@/ui/common/bits';

/** Progress of a queue of reviews. Shows nothing when there is none. */
export function QueueStrip({ className = '' }: { className?: string }) {
  const { queue, jobs, batch } = useReviews();
  if (!queue.length) return null;
  const now = jobs[queue.find((id) => jobs[id]?.state === 'running') ?? '']?.progress?.fraction ?? 0;
  const done = batch.finished + now;
  const left = done > 0.3 ? ((Date.now() - batch.startedAt) / done) * (batch.wanted - done) : null;
  return (
    <div className={`panel flex items-center gap-4 px-4 py-2.5 ${className}`} role="status">
      <span className="font-semibold whitespace-nowrap">Reviewing {Math.min(batch.finished + 1, batch.wanted)} of {batch.wanted}</span>
      <span className="flex-1"><Progress value={batch.wanted ? done / batch.wanted : 0} label="All reviews" /></span>
      {left !== null && <span className="num text-sm whitespace-nowrap text-muted max-sm:hidden">{timeLeft(left)}</span>}
      <button type="button" className="btn min-h-9!" onClick={() => useReviews.getState().cancelAll()}>Stop</button>
    </div>
  );
}
