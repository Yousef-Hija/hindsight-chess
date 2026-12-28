import { useMemo, type ReactNode } from 'react';
import type { PlanData } from '@/core/plan/gather';
import { todayOf, type PlanWeek } from '@/core/plan/week';
import type { Route } from '@/store/route';
import { Icon } from '@/ui/common/Icon';
import { TaskRow } from './TaskRow';
import { startTask, wordsFor } from './tasks';

/** What the plan asks for today. Its tasks lead back to `back`. `more` stands beside the button that goes on. */
export function TodayCard({ week, data, back, more }: { week: PlanWeek; data: PlanData; back?: Route; more?: ReactNode }) {
  const items = useMemo(() => todayOf(week, data.logs, data.now), [week, data]);
  const open = items.filter((x) => x.did < x.want);
  const next = open[0];
  return (
    <section className="panel flex flex-col p-4 sm:p-5" aria-label="Today">
      <div className="flex items-baseline justify-between gap-3"><h2 className="text-xl">Today</h2><p className="num text-muted">{items.length ? `${items.length - open.length} of ${items.length} done` : ''}</p></div>
      {!items.length ? <p className="mt-3 text-muted">Every task of this week is done. Enjoy your games, or make a new plan now.</p> : (
        <>
          <ul className="mt-1.5">{items.map((x) => <TaskRow key={x.task.id} task={x.task} did={x.did} of={x.want} back={back} />)}</ul>
          {!next && <p className="mt-3 flex items-center gap-2.5 rounded-lg bg-raised px-3.5 py-3 font-semibold"><Icon name="check" size={20} className="text-[var(--win)]" />Done for today. Tomorrow brings the next part.</p>}
        </>
      )}
      {(next || more) && (
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {next && <button type="button" className="btn btn-solid btn-lg flex-1 leading-tight whitespace-normal! max-sm:basis-full max-sm:text-[1.15rem]!" onClick={() => startTask(next.task, next.want - next.did, back)}>{open.length === items.length && !next.did ? 'Start' : 'Go on'} with {wordsFor(next.task).inside ?? wordsFor(next.task).name}</button>}
          {more}
        </div>
      )}
    </section>
  );
}
