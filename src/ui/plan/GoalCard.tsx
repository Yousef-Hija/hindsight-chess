/** The rating to aim for: how far it is, where the line leads, and when it might get there. */
import { useMemo, useState, type FormEvent } from 'react';
import { arrivalAt, nextGoal, paceOf } from '@/core/plan/goal';
import type { Solve } from '@/core/puzzles/log';
import { ratingLines, type RatingPoint } from '@/core/stats/career';
import { lineName } from '@/core/stats/say';
import { useCareer } from '@/store/career';
import { usePlan, type Goal } from '@/store/plan';
import { usePractice } from '@/store/practice';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { LineChart } from '@/ui/charts/LineChart';
import { Progress } from '@/ui/common/bits';
import { shortDay } from '@/ui/common/dates';

interface Line { id: string; name: string; color: string; points: RatingPoint[]; now: number }

const YEAR = 365 * 86_400_000;
const MONTH = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const PUZZLES = 'puzzles';

/** The last rating of every day with rated puzzles. */
function puzzleLine(log: readonly Solve[]): Line | null {
  const by = new Map<string, RatingPoint>();
  for (const s of log) if (s.after !== undefined) by.set(new Date(s.at).toDateString(), { at: s.at, value: s.after });
  const points = [...by.values()];
  return points.length ? { id: PUZZLES, name: 'Puzzles', color: 'var(--accent)', points, now: points.at(-1)!.value } : null;
}

export function GoalCard({ now }: { now: number }) {
  const { list } = useCareer();
  const log = usePractice((s) => s.log);
  const goal = usePlan((s) => s.goal);
  const [changing, setChanging] = useState(false);
  const lines = useMemo<Line[]>(() => {
    const own = ratingLines(list).filter((l) => l.now > 0);
    const sites = new Set(own.map((l) => l.from)).size;
    const puzzles = puzzleLine(log);
    return [...own.map((l) => ({ id: l.id, name: lineName(l, sites), color: `var(--speed-${l.speed})`, points: l.points, now: l.now })), ...(puzzles ? [puzzles] : [])];
  }, [list, log]);
  if (!lines.length) return null;
  const line = goal && lines.find((l) => l.id === goal.line);
  if (!goal || !line || changing) return <GoalForm lines={lines} goal={goal} now={now} onDone={() => setChanging(false)} />;
  return <GoalChart goal={goal} line={line} now={now} onChange={() => setChanging(true)} />;
}

function GoalForm({ lines, goal, now, onDone }: { lines: readonly Line[]; goal: Goal | null; now: number; onDone: () => void }) {
  const [id, setId] = useState(() => lines.find((l) => l.id === goal?.line)?.id ?? lines[0].id);
  const line = lines.find((l) => l.id === id) ?? lines[0];
  const [text, setText] = useState(() => String(goal && goal.line === line.id && goal.rating > line.now ? goal.rating : nextGoal(line.now)));
  const rating = Number(text);
  const ok = Number.isInteger(rating) && rating > line.now && rating <= 3500;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    usePlan.getState().setGoal({ line: line.id, rating, start: line.now, at: now });
    onDone();
  };
  return (
    <section className="panel p-4 sm:p-5" aria-label="Rating goal">
      <h2 className="text-lg">Rating goal</h2>
      <p className="mt-1.5 text-muted">A number to work towards. You see here how it is going.</p>
      <form className="mt-4 grid gap-4" onSubmit={save}>
        {lines.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rating">
            {lines.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.id === id} onClick={() => { setId(l.id); setText(String(nextGoal(l.now))); }}>{l.name} <span className="num text-muted">{l.now}</span></button>)}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div><label className="label" htmlFor="goal-rating">{line.name}, now {line.now}</label><input id="goal-rating" className="field num w-32! text-lg!" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} /></div>
          <button type="submit" className="btn btn-solid" disabled={!ok}>Set goal</button>
          {goal && <button type="button" className="btn min-h-11!" onClick={onDone}>Cancel</button>}
          {goal && <button type="button" className="btn btn-quiet min-h-11!" onClick={() => { usePlan.getState().setGoal(null); onDone(); }}>No goal</button>}
        </div>
        {!ok && text && <p className="text-sm text-muted">Pick a number above {line.now}.</p>}
      </form>
    </section>
  );
}

function GoalChart({ goal, line, now, onChange }: { goal: Goal; line: Line; now: number; onChange: () => void }) {
  const best = line.points.filter((p) => p.at >= goal.at).reduce<RatingPoint | null>((a, p) => (!a || p.value > a.value ? p : a), null);
  const reached = best !== null && best.value >= goal.rating;
  const pace = paceOf(line, now);
  const arrival = arrivalAt(now, line.now, goal.rating, pace);
  const points = useMemo(() => { const recent = line.points.filter((p) => p.at > now - YEAR); return recent.length > 1 ? recent : line.points; }, [line.points, now]);
  const way = Math.max(0, Math.min(1, (line.now - goal.start) / (goal.rating - goal.start)));
  const speed = pace === null ? 'A few more weeks of games, and you see here when you might get there.'
    : pace >= 3 ? `You gain about ${Math.round(pace)} points a month.${arrival ? ` At that pace you get there in ${MONTH.format(arrival)}.` : ''}`
      : pace <= -3 ? `At the moment you lose about ${Math.round(-pace)} points a month.` : 'At the moment your rating stands still.';
  return (
    <ChartCard title={`Rating goal: ${goal.rating}`} finding={reached ? `You did it. You reached ${best.value} on ${shortDay(best.at)}.` : `${goal.rating - line.now} points to go. ${speed}`}
      legend={<><Key color={line.color}>{line.name} <span className="num">{line.now}</span></Key><Key shape="line" color="var(--muted)">Your goal</Key></>}
      table={{ head: ['Day', 'Rating'], rows: points.toReversed().map((p) => [shortDay(p.at), p.value]) }}>
      <LineChart height={200} label={`${line.name} rating and the goal`} goal={{ value: goal.rating, name: 'Goal' }} series={[{ id: line.id, name: line.name, color: line.color, points }]} />
      {!reached && <div className="mt-3"><Progress value={way} label="The way to the goal" /><p className="num mt-1 flex justify-between text-sm text-muted"><span>{goal.start} on {shortDay(goal.at)}</span><span>{goal.rating}</span></p></div>}
      <button type="button" className={`btn mt-3 ${reached ? 'btn-solid' : ''}`} onClick={onChange}>{reached ? 'Set the next goal' : 'Change the goal'}</button>
    </ChartCard>
  );
}
