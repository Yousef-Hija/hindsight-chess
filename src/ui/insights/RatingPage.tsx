import { useMemo, useState } from 'react';
import { percent, plural } from '@/core/plural';
import type { Brief, Origin } from '@/core/stats/brief';
import { monthRows, notable, performanceIn, ratingAt, ratingLines, SPEED_ORDER, type RatingLine } from '@/core/stats/career';
import { SPEED_NAMES } from '@/core/stats/findings';
import { lineName, monthFinding, ORIGIN_NAMES, signed } from '@/core/stats/say';
import { usePlan } from '@/store/plan';
import { navigate } from '@/store/route';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { LineChart } from '@/ui/charts/LineChart';
import { ResultBar, ResultLegend, resultText } from '@/ui/charts/ResultBar';
import { fullDay, shortDay } from '@/ui/common/dates';
import { Cards, GameList, Plain, Tile, Tiles } from './parts';

const DAY = 86_400_000;
const BACK = 90;
const MONTH = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const FEW_MONTHS = 12;

export function RatingPage({ list, now }: { list: readonly Brief[]; now: number }) {
  const lines = useMemo(() => ratingLines(list), [list]);
  const sites = useMemo(() => [...new Set(lines.map((l) => l.from))], [lines]);
  const played = useMemo(() => performanceIn(list.filter((b) => lines[0] && b.from === lines[0].from && b.speed === lines[0].speed)), [list, lines]);
  if (!lines.length) return <Plain title="No ratings yet" className="mt-3"><p className="mt-1 text-muted">These games carry no ratings of yours. Rated games from Chess.com or Lichess do.</p></Plain>;
  const [main] = lines;
  const change = main.now - ratingAt(main, now - BACK * DAY);
  const [wins, losses] = [notable(list, 'win'), notable(list, 'loss')];
  return (
    <>
      <Tiles>
        <Tile label={`${lineName(main, sites.length)} now`} value={main.now}>{signed(change)} in {BACK} days</Tile>
        <Tile label="Best" value={main.best.value}>{fullDay(main.best.at)}</Tile>
        <Tile label="Lowest" value={main.low.value}>{fullDay(main.low.at)}</Tile>
        <Tile label="You play like" value={played ?? 'None'}>against these opponents, {SPEED_NAMES[main.speed].toLowerCase()}</Tile>
      </Tiles>
      <Cards>
        {sites.map((from) => <Lines key={from} from={from} lines={lines.filter((l) => l.from === from)} now={now} several={sites.length > 1} />)}
        <Months list={list} line={main} several={sites.length > 1} />
        {wins.length > 0 && <Plain title="Best wins"><p className="mt-1 text-muted">Against the highest ratings.</p><GameList games={wins.map((w) => w.brief)} note={(b) => signed(b.theirs! - b.mine!)} /></Plain>}
        {losses.length > 0 && <Plain title="Surprise losses"><p className="mt-1 text-muted">Against players rated far below you. Worth a second look.</p><GameList games={losses.map((w) => w.brief)} note={(b) => signed(b.theirs! - b.mine!)} /></Plain>}
      </Cards>
    </>
  );
}

function Lines({ from, lines, now, several }: { from: Origin; lines: readonly RatingLine[]; now: number; several: boolean }) {
  const goal = usePlan((s) => s.goal);
  const order = lines.toSorted((a, b) => SPEED_ORDER.indexOf(a.speed) - SPEED_ORDER.indexOf(b.speed));
  const [main] = lines;
  const aim = goal && lines.some((l) => l.id === goal.line) ? goal.rating : null;
  const change = main.now - ratingAt(main, now - BACK * DAY);
  const name = SPEED_NAMES[main.speed];
  return (
    <ChartCard className="lg:col-span-2" title={several ? `Rating on ${ORIGIN_NAMES[from]}` : 'Rating'}
      finding={`${name} is at ${main.now}${change ? `, ${Math.abs(change)} points ${change > 0 ? 'more' : 'less'} than ${BACK} days ago` : `, the same as ${BACK} days ago`}. Your best was ${main.best.value} in ${MONTH.format(main.best.at)}.`}
      legend={lines.length > 1 || aim ? <>{lines.length > 1 && order.map((l) => <Key key={l.id} color={`var(--speed-${l.speed})`}>{SPEED_NAMES[l.speed]} <span className="num">{l.now}</span></Key>)}{aim && <Key shape="line" color="var(--muted)">Your goal, {aim}</Key>}</> : undefined}
      table={{ head: ['Speed', 'Now', 'Best', 'Lowest', 'Games'], rows: order.map((l) => [SPEED_NAMES[l.speed], l.now, `${l.best.value}, ${shortDay(l.best.at)}`, `${l.low.value}, ${shortDay(l.low.at)}`, l.games]) }}>
      <LineChart height={280} label={`Rating on ${ORIGIN_NAMES[from]} over time`} goal={aim ? { value: aim, name: 'Goal' } : undefined} series={order.map((l) => ({ id: l.id, name: SPEED_NAMES[l.speed], color: `var(--speed-${l.speed})`, points: l.points }))} />
      {!aim && <button type="button" className="btn mt-3" onClick={() => navigate({ screen: 'plan' })}>Set a goal</button>}
    </ChartCard>
  );
}

function Months({ list, line, several }: { list: readonly Brief[]; line: RatingLine; several: boolean }) {
  const [all, setAll] = useState(false);
  const rows = useMemo(() => monthRows(list, line).reverse(), [list, line]);
  const shown = all ? rows : rows.slice(0, FEW_MONTHS);
  const grid = 'grid grid-cols-[1fr_3rem_3rem_3.5rem] items-center gap-3 px-1.5 sm:grid-cols-[9rem_3.5rem_minmax(0,1fr)_3.5rem_4rem]';
  return (
    <ChartCard className="lg:col-span-2" title="Month by month" finding={monthFinding(rows.toReversed(), (at) => MONTH.format(at))} legend={<ResultLegend />}
      table={{ head: ['Month', 'Games', 'Won', 'Drew', 'Lost', 'Score', `${lineName(line, several ? 2 : 1)} rating`], rows: rows.map((r) => [MONTH.format(r.from), r.games, r.win, r.draw, r.loss, percent(r.share), r.change === null ? '' : signed(r.change)]) }}>
      <div className={`${grid} pb-1 text-sm text-muted`} aria-hidden="true"><span>Month</span><span className="text-right">Games</span><span className="max-sm:hidden" /><span className="text-right">Score</span><span className="text-right">Rating</span></div>
      <ul>
        {shown.map((r) => (
          <li key={r.from} className={`${grid} border-t border-line py-2`}>
            <span className="truncate font-semibold">{MONTH.format(r.from)}</span>
            <span className="num text-right">{r.games}<span className="sr-only"> {plural(r.games, 'game').split(' ')[1]}, {resultText(r)}</span></span>
            <ResultBar t={r} className="max-sm:order-last max-sm:col-span-4" />
            <span className="num text-right">{percent(r.share)}</span>
            <span className={`num text-right font-semibold ${r.change && r.change > 0 ? 'text-[light-dark(#3f7a1d,#9ccc65)]' : r.change && r.change < 0 ? 'text-danger' : 'text-muted'}`}>{r.change === null ? '' : signed(r.change)}</span>
          </li>
        ))}
      </ul>
      {rows.length > FEW_MONTHS && <button type="button" className="btn btn-quiet mt-1 text-sm" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </ChartCard>
  );
}
