import { useMemo, useState } from 'react';
import type { PlanData } from '@/core/plan/gather';
import { focusOf } from '@/core/plan/week';
import { usePlan } from '@/store/plan';
import { useProfile } from '@/store/profile';
import { navigate, type Route } from '@/store/route';
import { Dialog, NavArt } from '@/ui/common/bits';
import { TodayCard } from '@/ui/plan/TodayCard';
import { LinkForm } from '@/ui/profile/LinkForm';
import { ART } from '@/ui/puzzles/art';

/** Today's tasks, or what a plan would do for the reader. */
export function PlanCard({ data, back }: { data: PlanData | null; back: Route }) {
  const week = usePlan((s) => s.week);
  if (!data) return <section className="panel min-h-72 p-4 sm:p-5" aria-label="Today" aria-busy="true"><h2 className="text-xl">Today</h2><p className="mt-2 text-muted">Loading your plan</p></section>;
  if (!week) return <Invite data={data} />;
  return <TodayCard week={week} data={data} back={back} more={<button type="button" className="btn btn-lg max-sm:flex-1" onClick={() => navigate({ screen: 'plan' })}>My plan</button>} />;
}

function Invite({ data }: { data: PlanData }) {
  const linked = useProfile((s) => s.link !== null);
  const [linking, setLinking] = useState(false);
  const focus = useMemo(() => focusOf(data.findings), [data.findings]);
  return (
    <section className="panel flex flex-col p-4 sm:p-5" aria-label="A plan for your week">
      <div className="flex items-start gap-4">
        <NavArt svg={ART.plan} size={58} />
        <div className="flex-1"><h2 className="text-xl">A plan for your week</h2><p className="mt-0.5 text-muted">Hindsight looks for what gains you the most points, and splits it into small tasks for each day.</p></div>
      </div>
      {focus.length > 0 && (
        <div className="my-4">
          <h3 className="label font-sans">It would begin with</h3>
          <ol className="grid gap-2">
            {focus.map((f, i) => <li key={f.id} className="flex items-center gap-2.5 font-semibold"><span className="num grid size-7 shrink-0 place-items-center rounded-full bg-[var(--marker)] font-bold text-[#23211e]" aria-hidden="true">{i + 1}</span>{f.title}</li>)}
          </ol>
        </div>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <button type="button" className="btn btn-solid btn-lg flex-1" onClick={() => navigate({ screen: 'plan' })}>Make my plan</button>
        {!linked && <button type="button" className="btn btn-lg max-sm:flex-1" onClick={() => setLinking(true)}>Link Chess.com</button>}
      </div>
      {linking && !linked && (
        <Dialog title="Link your Chess.com account" onClose={() => setLinking(false)}>
          <p className="mb-4 text-muted">Your games come here by themselves. Hindsight sees what costs you points, and makes the plan from it.</p>
          <LinkForm id="home-chesscom" />
        </Dialog>
      )}
    </section>
  );
}
