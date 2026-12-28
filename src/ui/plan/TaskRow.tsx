import type { Task } from '@/core/plan/week';
import type { Route } from '@/store/route';
import { NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { startTask, wordsFor } from './tasks';

/** One task with how far it is. Starting it leads back to `back`, usually the plan. */
export function TaskRow({ task, did, of, hint, back, onSwap }: { task: Task; did: number; of: number; hint?: boolean; back?: Route; onSwap?: () => void }) {
  const w = wordsFor(task);
  const done = did >= of;
  const single = task.kind === 'ending';
  return (
    <li className="flex items-center gap-3 border-t border-line py-2.5 first:border-0">
      <span className="relative shrink-0">
        <NavArt svg={w.art} size={34} className={done ? 'opacity-45 grayscale' : ''} />
        {done && <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-[var(--win)] text-white ring-2 ring-panel"><Icon name="check" size={13} /></span>}
      </span>
      <span className="flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold">{w.name}</span><span className="num text-sm text-muted">{done ? (single ? 'done' : `${of} of ${of} ${w.unit[1]}`) : single ? 'not done yet' : `${did} of ${of} ${w.unit[of === 1 ? 0 : 1]}`}</span></span>
        {hint && w.hint && !done && <span className="block text-sm text-muted">{w.hint}</span>}
        {!single && <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--button)]" aria-hidden="true"><span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${(100 * did) / of}%` }} /></span>}
      </span>
      {!done && task.kind !== 'habit' && (
        <>
          {onSwap && <button type="button" className="btn btn-quiet btn-icon -mr-2" aria-label={`Another task instead of ${w.name}`} title="Another task" onClick={onSwap}><Icon name="refresh" size={18} /></button>}
          <button type="button" className="btn" aria-label={`Start: ${w.name}`} onClick={() => startTask(task, of - did, back)}>Start</button>
        </>
      )}
    </li>
  );
}
