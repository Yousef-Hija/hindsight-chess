import { useMemo, useState } from 'react';
import { plural } from '@/core/plural';
import { LEVELS, levelOf, rangeText } from '@/core/puzzles/level';
import { perDay, puzzleOf, themeResults, type Outcome, type Solve } from '@/core/puzzles/log';
import { themeInfo } from '@/core/puzzles/themes';
import { activity } from '@/core/training/activity';
import { usePractice } from '@/store/practice';
import { navigate } from '@/store/route';
import { openPuzzle } from '@/store/run';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { LineChart } from '@/ui/charts/LineChart';
import { Empty } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { LevelBars, LevelTag } from './LevelTag';
import { firstPosition, OUTCOME, OutcomeMark, solverSide } from './PuzzleCard';
import { BackTo } from './SetPage';
import { timeText } from './words';

const DAYS = 28;
/** Tries needed before a theme says something. */
const ENOUGH = 5;
const PAGE = 30;
const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const GOOD = 'var(--win)';
const REST = 'var(--button)';
const share = (a: number, b: number): string => (b ? `${Math.round((100 * a) / b)}%` : 'None');

export function HistoryPage() {
  const log = usePractice((s) => s.log);
  if (!log.length)
    return (
      <div className="mx-auto max-w-3xl px-4 py-4 md:py-7"><BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
        <Empty main title="No results yet" action={<button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'puzzles' })}>Pick a puzzle</button>}>Solve a few puzzles. This page then shows your rating over time and which themes need work.</Empty></div>
    );
  return (
    <div className="mx-auto max-w-6xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 mb-4 text-3xl md:text-4xl">My results</h1>
      <PuzzleStats />
      <Latest log={log} />
    </div>
  );
}

/** The numbers and charts about puzzles. The statistics show them as well. */
export function PuzzleStats() {
  const { log, rating } = usePractice();
  const [now] = useState(() => Date.now());
  const good = log.filter((s) => s.result === 'good').length;
  const act = activity(log, now);
  const hardest = Math.max(0, ...log.filter((s) => s.result === 'good').map((s) => s.rating));
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([['Rating', String(Math.round(rating.value)), levelOf(rating.value).name], ['Solved', share(good, log.length), `${good.toLocaleString('en')} of ${log.length.toLocaleString('en')}`], ['Days in a row', String(act.streak), act.streak ? 'keep going' : 'start today'], ['This week', String(act.week), 'puzzles'], ['Hardest solved', hardest ? String(hardest) : 'None', hardest ? levelOf(hardest).name : '']] as const).map(([name, value, note]) => (
          <div key={name} className="panel px-4 py-3 last:max-lg:col-span-2"><dt className="text-sm font-semibold text-muted">{name}</dt><dd className="num mt-0.5 text-[1.9rem] leading-tight font-bold">{value}</dd><dd className="text-sm text-muted">{note}</dd></div>
        ))}
      </dl>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <RatingCard log={log} />
        <DaysCard log={log} now={now} />
        <LevelsCard log={log} />
        <ThemesCard log={log} own={rating.value} />
      </div>
    </>
  );
}

function RatingCard({ log }: { log: readonly Solve[] }) {
  const points = useMemo(() => log.filter((s) => s.after !== undefined).map((s) => ({ at: s.at, value: s.after!, note: OUTCOME[s.result].name.toLowerCase() })), [log]);
  if (!points.length) return <section className="panel p-4 sm:p-5"><h2 className="text-lg">Puzzle rating</h2><p className="mt-1 text-muted">Solve rated puzzles, and the line starts here.</p></section>;
  const change = points.at(-1)!.value - points[0].value;
  // One point for a day is enough once there are many.
  const shown = points.length <= 60 ? points : points.filter((p, i) => i === points.length - 1 || new Date(points[i + 1].at).toDateString() !== new Date(p.at).toDateString());
  const best = Math.max(...shown.map((p) => p.value));
  return (
    <ChartCard title="Puzzle rating" finding={points.length < 10 ? 'Your level is still settling.' : change > 0 ? `Up ${change} points since your first rated puzzle. Your best was ${best}.` : `Your best was ${best}.`} table={{ head: ['Day', 'Rating'], rows: [...shown].reverse().map((p) => [DAY.format(p.at), p.value]) }}>
      <LineChart label="Puzzle rating over time" series={[{ id: 'own', name: 'Rating', color: 'var(--accent)', points: shown.length > 1 ? shown : points }]} />
    </ChartCard>
  );
}

/** Upright bars that count puzzles, with the solved part in colour. */
function Columns({ items }: { items: { key: string; label: string; n: number; solved: number; detail: string }[] }) {
  const most = Math.max(1, ...items.map((x) => x.n));
  return (
    <ol className="flex h-52 gap-0.5" role="list">
      {items.map((x) => (
        <li key={x.key} className="group relative flex flex-1 flex-col items-center justify-end" tabIndex={0} aria-label={x.detail}>
          <span className="flex w-full max-w-7 flex-1 flex-col justify-end gap-0.5 border-b border-faint">
            {x.n > x.solved && <span className="rounded-t-[4px]" style={{ height: `${((x.n - x.solved) / most) * 100}%`, background: REST }} />}
            {x.solved > 0 && <span className={x.n === x.solved ? 'rounded-t-[4px]' : ''} style={{ height: `${(x.solved / most) * 100}%`, background: GOOD }} />}
          </span>
          {/* Two words stand below each other on a phone. All labels are equally high, so the bars stay on one line. */}
          <span className={`num mt-1 text-center text-sm text-muted ${items.length > 8 ? 'h-5 whitespace-nowrap' : 'h-10 sm:h-5'}`}>{x.label}</span>
          <span aria-hidden="true" className="pointer-events-none absolute bottom-full z-20 hidden rounded-lg border border-line bg-panel px-2.5 py-1.5 text-sm whitespace-nowrap shadow-panel group-first:left-0 group-last:right-0 group-hover:block group-focus:block">{x.detail}</span>
        </li>
      ))}
    </ol>
  );
}

const LEGEND = <><Key color={GOOD}>Solved</Key><Key color={REST}>With help or not solved</Key></>;

function DaysCard({ log, now }: { log: readonly Solve[]; now: number }) {
  const days = useMemo(() => perDay(log, now, DAYS), [log, now]);
  const name = (ago: number) => (ago ? DAY.format(now - ago * 86_400_000) : 'Today');
  const busy = days.filter((d) => d.n).length;
  return (
    <ChartCard title="Puzzles per day" finding={`You trained on ${busy} of the last ${DAYS} days.`} legend={LEGEND} table={{ head: ['Day', 'Tried', 'Solved'], rows: [...days].reverse().map((d) => [name(d.ago), d.n, d.solved]) }}>
      <Columns items={days.map((d) => ({ key: String(d.ago), label: d.ago % 7 === 0 ? name(d.ago) : '', n: d.n, solved: d.solved, detail: `${name(d.ago)}: ${d.n ? `${d.solved} of ${d.n} solved` : 'none'}` }))} />
    </ChartCard>
  );
}

function LevelsCard({ log }: { log: readonly Solve[] }) {
  const rows = useMemo(() => LEVELS.map((l) => { const mine = log.filter((s) => levelOf(s.rating) === l); return { l, n: mine.length, solved: mine.filter((s) => s.result === 'good').length }; }), [log]);
  const edge = rows.filter((r) => r.n >= ENOUGH && r.solved / r.n >= 0.5).at(-1);
  return (
    <ChartCard title="By difficulty" finding={edge ? `You solve more than half of the ${edge.l.name.toLowerCase()} ones (${rangeText([edge.l.from, edge.l.to])} Elo).` : 'How many you solve at each level.'} legend={LEGEND} table={{ head: ['Level', 'Elo', 'Tried', 'Solved'], rows: rows.map((r) => [r.l.name, rangeText([r.l.from, r.l.to]), r.n, r.solved]) }}>
      <Columns items={rows.map((r) => ({ key: r.l.id, label: r.l.name, n: r.n, solved: r.solved, detail: `${r.l.name}, ${rangeText([r.l.from, r.l.to])} Elo: ${r.n ? `${r.solved} of ${r.n} solved` : 'none yet'}` }))} />
    </ChartCard>
  );
}

function ThemesCard({ log, own }: { log: readonly Solve[]; own: number }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => [...themeResults(log, own).values()].filter((r) => r.n >= ENOUGH).sort((a, b) => a.level - b.level), [log, own]);
  if (!rows.length) return <section className="panel p-4 sm:p-5"><h2 className="text-lg">Your level by theme</h2><p className="mt-1 text-muted">A theme appears here after {ENOUGH} puzzles.</p></section>;
  const shown = all || rows.length <= 8 ? rows : [...rows.slice(0, 4), ...rows.slice(-4)];
  return (
    <ChartCard title="Your level by theme" finding={rows.length > 3 ? `${themeInfo(rows[0].theme).name} needs work most. ${themeInfo(rows.at(-1)!.theme).name} is your best.` : 'Solve more themes to compare them.'} table={{ head: ['Theme', 'Level', 'Solved', 'Usual time'], rows: rows.map((r) => [themeInfo(r.theme).name, r.level, `${r.solved} of ${r.n}`, timeText(r.ms)]) }}>
      <ul className="grid gap-0.5">
        {shown.map((r, i) => (
          <li key={r.theme} className={!all && rows.length > 8 && i === 4 ? 'mt-1 border-t border-line pt-1' : ''}>
            <button type="button" className="flex w-full items-center gap-3 rounded-md px-1.5 py-1.5 text-left hover:bg-raised" onClick={() => navigate({ screen: 'puzzles', id: `theme-${r.theme}` })}>
              <LevelBars rating={r.level} size={15} /><span className="flex-1 truncate font-semibold">{themeInfo(r.theme).name}</span><span className="num text-sm text-muted">{r.solved} of {r.n}</span><span className="num w-12 text-right font-bold">{r.level}</span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > 8 && <button type="button" className="btn mt-2" onClick={() => setAll((v) => !v)}>{all ? 'Fewer' : `All ${rows.length} themes`}</button>}
    </ChartCard>
  );
}

function Latest({ log }: { log: readonly Solve[] }) {
  const [filter, setFilter] = useState<Outcome | 'all'>('all');
  const [limit, setLimit] = useState(PAGE);
  const list = useMemo(() => log.filter((s) => filter === 'all' || s.result === filter).reverse(), [log, filter]);
  return (
    <section className="mt-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Everything you tried</h2>
        <div className="flex flex-wrap gap-1.5">{(['all', 'good', 'help', 'bad'] as const).map((f) => <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => { setFilter(f); setLimit(PAGE); }}>{f === 'all' ? 'All' : OUTCOME[f].name}</button>)}</div>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.slice(0, limit).map((s) => {
          const p = puzzleOf(s);
          return (
            <li key={s.key}>
              <button type="button" className="panel flex w-full items-center gap-3 p-2 text-left hover:bg-raised" onClick={() => openPuzzle(p, 'Once more', { screen: 'puzzles', id: 'history' })}>
                <MiniBoard fen={firstPosition(p)} orientation={solverSide(p)} size={70} /><span className="grid flex-1 gap-0.5"><LevelTag rating={p.rating} spread={p.spread} className="flex-wrap whitespace-normal!" /><span className="num text-sm text-muted">{DAY.format(s.at)}, {timeText(s.ms)}</span></span><OutcomeMark result={s.result} />
              </button>
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="mt-3 text-muted">None of these.</p>}
      {list.length > limit && <button type="button" className="btn mt-3" onClick={() => setLimit((n) => n + PAGE)}>Show more of {plural(list.length, 'puzzle')}<Icon name="down" size={16} /></button>}
    </section>
  );
}
