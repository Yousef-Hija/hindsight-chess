/** The training plan: what to do today and this week, why, and where it leads. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { GENERAL, strengths, weaknesses, type Area, type Finding } from '@/core/plan/findings';
import type { PlanData } from '@/core/plan/gather';
import { doneOf, endOf, focusOf, midnightOf, todayOf, weekShare, type PlanWeek, type Task } from '@/core/plan/week';
import { plural } from '@/core/plural';
import { activity } from '@/core/training/activity';
import { reviewedOf } from '@/core/stats/insights';
import { MINUTES, useNewWeek, usePlan, usePlanData } from '@/store/plan';
import { useProfile } from '@/store/profile';
import { navigate } from '@/store/route';
import { Dialog, NavArt, Progress } from '@/ui/common/bits';
import { shortDay } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';
import { Compare, FindingRow } from '@/ui/insights/FindingRow';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { GoalCard } from '@/ui/plan/GoalCard';
import { TaskRow } from '@/ui/plan/TaskRow';
import { startTask, wordsFor } from '@/ui/plan/tasks';
import { LinkStrip } from '@/ui/profile/LinkStrip';
import { ART } from '@/ui/puzzles/art';

const DAY = 86_400_000;
const WEEKDAY = new Intl.DateTimeFormat('en', { weekday: 'short' });

export default function PlanScreen() {
  const { loaded, week } = usePlan();
  const data = usePlanData();
  useNewWeek(data);
  useEffect(() => void useProfile.getState().load(), []);
  if (!loaded || !data) return <p className="p-8 text-muted">Loading your plan</p>;
  return week ? <Week week={week} data={data} /> : <Begin data={data} />;
}

const Page = ({ children }: { children: ReactNode }) => <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-5 md:py-8">{children}</div>;

function MinutePicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Minutes a day">
      {MINUTES.map((m) => <button key={m} type="button" className="chip" aria-pressed={m === value} onClick={() => onChange(m)}>{m} minutes</button>)}
    </div>
  );
}

// ---- before the first week --------------------------------------------------------------------------------------------

function Begin({ data }: { data: PlanData }) {
  const stored = usePlan((s) => s.minutes);
  const linked = useProfile((s) => s.link !== null);
  const [minutes, setMinutes] = useState(stored);
  const focus = useMemo(() => focusOf(data.findings), [data.findings]);
  const { evidence } = data;
  const rests: [string, number, string][] = [
    ['Games', evidence.games.length, 'of the last year'], ['Reviews', reviewedOf(evidence.reviewed).length, 'move by move'],
    ['Puzzles', evidence.solves.length, 'you tried'], ['Endgames', evidence.endings.done, `of ${evidence.endings.of} for your level`],
  ];
  return (
    <Page>
      <header className="flex items-center gap-4">
        <NavArt svg={ART.plan} size={62} />
        <div><h1 className="text-3xl md:text-4xl">My plan</h1><p className="mt-0.5 text-[1.05rem] text-muted">Hindsight looks for what gains you the most points, and splits it into small tasks for each day.</p></div>
      </header>
      <LinkStrip className="mt-2" title="Start with your games" text="Link your Chess.com account, and the plan rests on how you really play. It also works without: it then begins with puzzles and endgames for your level." />
      <QueueStrip />
      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <section className="panel p-4 sm:p-5" aria-label="What it would work on">
          <h2 className="text-xl">What it would work on</h2>
          <p className="mt-1 mb-4 text-muted">{evidence.games.length ? 'Where you have the most to gain, as things look now.' : linked ? 'As soon as your games are here, this gets more personal.' : 'Something to begin with. Games of your own make it personal.'}</p>
          {focus.length ? <ul>{focus.map((f) => <FindingRow key={f.id} finding={f} />)}</ul> : <p className="text-muted">Nothing stands out. The plan then brings a mix of puzzles for your level.</p>}
        </section>
        <section className="panel flex flex-col p-4 sm:p-5" aria-label="Make the plan">
          <h2 className="text-xl">How much time do you have?</h2>
          <p className="mt-1 mb-3 text-muted">On a usual day. You can change it later.</p>
          <MinutePicker value={minutes} onChange={setMinutes} />
          <button type="button" className="btn btn-solid btn-lg mt-5 w-full" onClick={() => usePlan.getState().begin(data, minutes)}>Make my plan</button>
          <h3 className="mt-6 font-sans text-sm font-semibold text-muted">It rests on</h3>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-2.5">
            {rests.map(([name, n, note]) => <div key={name}><dt className="text-sm text-muted">{name}</dt><dd className="num text-xl font-bold">{n.toLocaleString('en')} <span className="font-sans text-sm font-normal text-muted">{note}</span></dd></div>)}
          </dl>
        </section>
      </div>
    </Page>
  );
}

// ---- a week ----------------------------------------------------------------------------------------------------------

/** Areas whose gain is counted in points from games. For the others it is only a rough order. */
const COUNTED: ReadonlySet<Area> = new Set(['convert', 'defend', 'clock', 'early', 'castle', 'color', 'opening', 'ending', 'tilt', 'sessions', 'mated']);
/** One point more in 100 even games is worth this much rating: the slope of the expected score at 50%. */
const ELO_PER_POINT = 400 / (Math.LN10 * 0.25) / 100;
const worth = (f: Finding): number => (COUNTED.has(f.area) ? 5 * Math.round((f.gain * ELO_PER_POINT) / 5) : 0);

function Week({ week, data }: { week: PlanWeek; data: PlanData }) {
  const [changing, setChanging] = useState(false);
  const done = useMemo(() => weekShare(week, data.logs, data.now), [week, data]);
  const day = Math.min(7, Math.floor((data.now - week.from) / DAY) + 1);
  const count = (t: Task): number => doneOf(t, data.logs, week.from, data.now);
  const general = week.tasks.filter((t) => !week.focus.some((f) => f.id === t.why));
  const swap = (t: Task) => () => usePlan.getState().swap(data, t.id);
  return (
    <Page>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <NavArt svg={ART.plan} size={62} />
        <div className="min-w-52 flex-1">
          <h1 className="text-3xl md:text-4xl">My plan</h1>
          <p className="num text-muted">Day {day} of 7, until {shortDay(endOf(week) - 1)}. {week.minutes} minutes a day.</p>
        </div>
        <button type="button" className="btn" onClick={() => setChanging(true)}><Icon name="gear" size={18} />Change</button>
      </header>
      <LinkStrip title="Let your games decide" text="Link your Chess.com account, and the next plan rests on how you really play." />
      <QueueStrip />
      <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
        <Today week={week} data={data} />
        <section className="panel p-4 sm:p-5" aria-label="This week">
          <h2 className="text-xl">This week</h2>
          <p className="num mt-2 text-[2.1rem] leading-none font-bold">{Math.round(100 * done.share)}%</p>
          <p className="num mt-1 mb-2.5 text-muted">{done.done} of {done.of} tasks done</p>
          <Progress value={done.share} label="Done this week" />
          <Days week={week} data={data} />
          <Streak data={data} />
        </section>
      </div>

      {week.focus.length > 0 && <h2 className="mt-5 text-2xl">What you work on</h2>}
      {week.focus.map((f, i) => (
        <Focus key={f.id} n={i + 1} then={f} now={data.findings.find((x) => x.id === f.id)}>
          {week.tasks.filter((t) => t.why === f.id).map((t) => <TaskRow key={t.id} task={t} did={count(t)} of={t.goal} hint onSwap={swap(t)} />)}
        </Focus>
      ))}

      <div className="mt-5 grid items-start gap-3 lg:grid-cols-2">
        <section className="panel p-4 sm:p-5" aria-label="Also this week">
          <h2 className="mb-2 text-lg">{week.focus.length ? 'Also this week' : 'Your tasks'}</h2>
          <ul>{general.map((t) => <TaskRow key={t.id} task={t} did={count(t)} of={t.goal} hint onSwap={t.kind === 'review' || t.kind === 'mistakes' ? undefined : swap(t)} />)}</ul>
        </section>
        <GoalCard now={data.now} />
      </div>
      <Others week={week} data={data} />
      <Past />
      {changing && <Change data={data} onClose={() => setChanging(false)} />}
    </Page>
  );
}

function Today({ week, data }: { week: PlanWeek; data: PlanData }) {
  const items = useMemo(() => todayOf(week, data.logs, data.now), [week, data]);
  const open = items.filter((x) => x.did < x.want);
  const next = open[0];
  return (
    <section className="panel p-4 sm:p-5" aria-label="Today">
      <div className="flex items-baseline justify-between gap-3"><h2 className="text-xl">Today</h2><p className="num text-muted">{items.length ? `${items.length - open.length} of ${items.length} done` : ''}</p></div>
      {!items.length ? (
        <p className="mt-3 text-muted">Every task of this week is done. Enjoy your games, or make a new plan now.</p>
      ) : (
        <>
          <ul className="mt-1.5">{items.map((x) => <TaskRow key={x.task.id} task={x.task} did={x.did} of={x.want} />)}</ul>
          {next ? <button type="button" className="btn btn-solid btn-lg mt-3 w-full" onClick={() => startTask(next.task, next.want - next.did)}>{open.length === items.length && !next.did ? 'Start' : 'Go on'} with {wordsFor(next.task).inside ?? wordsFor(next.task).name}</button>
            : <p className="mt-3 flex items-center gap-2.5 rounded-lg bg-raised px-3.5 py-3 font-semibold"><Icon name="check" size={20} className="text-[var(--win)]" />Done for today. Tomorrow brings the next part.</p>}
        </>
      )}
    </section>
  );
}

/** The seven days, with a mark on those that saw some training. */
function Days({ week, data }: { week: PlanWeek; data: PlanData }) {
  const { solves, reviews, answers, runs, feats } = data.logs;
  const busy = useMemo(() => new Set([...solves, ...reviews, ...answers, ...runs, ...feats.values()].filter((x) => x.at >= midnightOf(week.from)).map((x) => midnightOf(x.at))), [week.from, solves, reviews, answers, runs, feats]);
  const today = midnightOf(data.now);
  return (
    <ol className="mt-4 grid grid-cols-7 gap-1 text-center" aria-label="Days with training">
      {Array.from({ length: 7 }, (_, i) => midnightOf(week.from, i)).map((at) => (
        <li key={at} className="grid justify-items-center gap-1 text-xs text-muted">
          <span className={`grid size-8 place-items-center rounded-full ${busy.has(at) ? 'bg-[var(--win)] text-white' : at === today ? 'ring-2 ring-accent ring-inset' : at > today ? 'bg-raised opacity-60' : 'bg-raised'}`}>{busy.has(at) && <Icon name="check" size={17} />}</span>
          <span className={at === today ? 'font-bold text-ink' : ''}>{WEEKDAY.format(at)}</span>
          <span className="sr-only">{busy.has(at) ? 'trained' : at > today ? 'to come' : 'nothing yet'}</span>
        </li>
      ))}
    </ol>
  );
}

function Streak({ data }: { data: PlanData }) {
  const act = activity(data.logs.solves, data.now);
  return (
    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
      <div><dt className="text-sm font-semibold text-muted">Days in a row</dt><dd className="num text-2xl font-bold">{act.streak}</dd><dd className="text-sm text-muted">with puzzles</dd></div>
      <div><dt className="text-sm font-semibold text-muted">Puzzles today</dt><dd className="num text-2xl font-bold">{act.today}</dd><dd className="num text-sm text-muted">{act.week} in 7 days</dd></div>
    </dl>
  );
}

/** One point of focus. The numbers are the ones of today, so progress shows. */
function Focus({ n, then, now, children }: { n: number; then: Finding; now: Finding | undefined; children: ReactNode }) {
  const f = now && now.gain > 0 ? now : then;
  const better = !now || now.gain <= 0;
  const elo = worth(f);
  return (
    <section className="panel grid gap-x-8 gap-y-3 p-4 sm:p-5 lg:grid-cols-2" aria-label={f.title}>
      <div>
        <h3 className="flex items-start gap-2.5 text-lg"><span className="num mt-px grid size-7 shrink-0 place-items-center rounded-full bg-[var(--marker)] font-sans text-base font-bold text-[#23211e]">{n}</span>{f.title}</h3>
        <p className="mt-2 text-muted">{f.text}</p>
        {f.compare && <div className="mt-3 max-w-md"><Compare c={f.compare} /></div>}
        {better ? <p className="mt-3 flex items-center gap-2 font-semibold"><Icon name="check" size={18} className="text-[var(--win)]" />This doesn't stand out any more. Well done.</p>
          : elo >= 5 && <p className="num mt-3 text-sm text-muted">Worth about <strong className="text-ink">{elo} Elo</strong> if you close the gap.</p>}
      </div>
      <ul className="self-start max-lg:border-t max-lg:border-line max-lg:pt-1">{children}</ul>
    </section>
  );
}

function Others({ week, data }: { week: PlanWeek; data: PlanData }) {
  // Practice and reviews are part of every week anyway.
  const rest = weaknesses(data.findings).filter((f) => !GENERAL.has(f.area) && !week.focus.some((x) => x.id === f.id)).slice(0, 3);
  const good = strengths(data.findings).slice(0, 3);
  if (!rest.length && !good.length) return null;
  return (
    <div className="mt-5 grid items-start gap-3 lg:grid-cols-2">
      {rest.length > 0 && <Findings title="For later" text="Next in line once the points above are better." list={rest} />}
      {good.length > 0 && <Findings title="What you do well" text="Keep it up." list={good} />}
      <button type="button" className="btn justify-self-start" onClick={() => navigate({ screen: 'insights' })}><Icon name="insights" size={18} />All statistics</button>
    </div>
  );
}

const Findings = ({ title, text, list }: { title: string; text: string; list: readonly Finding[] }) => (
  <section className="panel p-4 sm:p-5" aria-label={title}>
    <h2 className="text-lg">{title}</h2>
    <p className="mt-0.5 mb-3 text-muted">{text}</p>
    <ul>{list.map((f) => <FindingRow key={f.id} finding={f} stacked />)}</ul>
  </section>
);

function Past() {
  const past = usePlan((s) => s.past);
  if (!past.length) return null;
  return (
    <section className="panel mt-5 p-4 sm:p-5" aria-label="Weeks so far">
      <h2 className="mb-2 text-lg">Weeks so far</h2>
      <ul>
        {past.toReversed().slice(0, 12).map((w) => (
          <li key={w.from} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-line py-2 first:border-0 sm:grid-cols-[9.5rem_minmax(0,1fr)_9rem_4.5rem]">
            <span className="num font-semibold">{shortDay(w.from)} to {shortDay(w.to - 1)}</span>
            <span className="truncate text-muted max-sm:order-last max-sm:col-span-2">{w.focus.join(', ')}</span>
            <span className="max-sm:hidden"><Progress value={w.share} label={`Done in the week from ${shortDay(w.from)}`} /></span>
            <span className="num text-right">{w.done} of {w.of}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Change({ data, onClose }: { data: PlanData; onClose: () => void }) {
  const stored = usePlan((s) => s.minutes);
  const [minutes, setMinutes] = useState(stored);
  return (
    <Dialog title="Change the plan" onClose={onClose}>
      <p className="mb-2 font-semibold">Minutes a day</p>
      <MinutePicker value={minutes} onChange={setMinutes} />
      <p className="mt-4 text-muted">A new plan takes a fresh look at your {data.evidence.games.length ? plural(data.evidence.games.length, 'game') : 'puzzles'} and starts a new week today. What you did so far stays in your statistics.</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Keep this one</button>
        <button type="button" className="btn btn-solid" onClick={() => { usePlan.getState().begin(data, minutes); onClose(); }}>Make a new plan</button>
      </div>
    </Dialog>
  );
}
