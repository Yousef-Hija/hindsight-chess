import { useEffect, useMemo } from 'react';
import type { PlanData } from '@/core/plan/gather';
import { strengths, weaknesses } from '@/core/plan/findings';
import { percent, plural } from '@/core/plural';
import type { Brief } from '@/core/stats/brief';
import { playDays, ratingAt, ratingLines, rowsBy, scoreFor, SPEED_ORDER, streaksIn, type CareerFilter } from '@/core/stats/career';
import { reviewedOf, type MyGame } from '@/core/stats/insights';
import { calendarFinding, expectationFinding, extremes, signed, SPEED_WORDS, streakText } from '@/core/stats/say';
import { SPEED_NAMES } from '@/core/stats/findings';
import { navigate } from '@/store/route';
import { usePlan } from '@/store/plan';
import { CellGrid, levelFor, ShadeLegend } from '@/ui/charts/CellGrid';
import { ChartCard } from '@/ui/charts/ChartCard';
import { promised, ScoreCard, scoreRows } from '@/ui/charts/ScoreRows';
import { resultText } from '@/ui/charts/ResultBar';
import { NavArt } from '@/ui/common/bits';
import { fullDay } from '@/ui/common/dates';
import { ART } from '@/ui/puzzles/art';
import { FindingRow } from './FindingRow';
import { Cards, Tile, Tiles } from './parts';

const WEEKS = 26;
const DAY = 86_400_000;
const MONTH = new Intl.DateTimeFormat('en', { month: 'short' });

const mean = (v: readonly number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Accuracy from the own reviews and, for games without one, from Chess.com. */
export function accuracyOf(list: readonly Brief[], reviewed: readonly MyGame[]): { mean: number | null; games: number } {
  const own = new Map(reviewedOf(reviewed).map((g) => [g.game.id, g.mine.accuracy]));
  const all = list.flatMap((b) => own.get(b.id) ?? b.site?.[0] ?? []);
  return { mean: mean(all), games: all.length };
}

export function Overview({ list, reviewed, data, now, filter }: { list: readonly Brief[]; reviewed: readonly MyGame[]; data: PlanData | null; now: number; filter: CareerFilter }) {
  const total = useMemo(() => scoreFor(list), [list]);
  const line = useMemo(() => ratingLines(list)[0] ?? null, [list]);
  const accuracy = useMemo(() => accuracyOf(list, reviewed), [list, reviewed]);
  const streaks = useMemo(() => streaksIn(list), [list]);
  const days = useMemo(() => playDays(list, now, WEEKS), [list, now]);
  const speeds = useMemo(() => rowsBy(list, (b) => b.speed, SPEED_ORDER), [list]);
  const back = filter.days ?? 90;
  const change = line && line.now - ratingAt(line, now - back * DAY);
  const expected = promised(total);
  return (
    <>
      <Tiles>
        <Tile label="Games" value={list.length.toLocaleString('en')}>{resultText(total)}</Tile>
        <Tile label="Score" value={percent(total.share)}>{expected === null ? 'share of the points' : `${percent(expected)} going by the ratings`}</Tile>
        <Tile label={line ? `${SPEED_NAMES[line.speed]} rating` : 'Rating'} value={line ? line.now : 'None'}>{line ? <>{signed(change!)} in {back} days, best {line.best.value}</> : 'no rated games'}</Tile>
        <Tile label="Accuracy" value={accuracy.mean === null ? 'None' : accuracy.mean.toFixed(1)}>{accuracy.mean === null ? 'review a game to see it' : `average of ${plural(accuracy.games, 'game')}`}</Tile>
      </Tiles>
      <StandsOut data={data} />
      <Cards>
        <Calendar days={days} streak={streakText(streaks)} />
        <ScoreCard title="By time control" finding={speeds.length > 1 ? extremes(speeds, SPEED_WORDS) : expectationFinding(total)} rows={scoreRows(speeds, SPEED_WORDS)} first="Time control" labelWidth="8.5rem" />
      </Cards>
    </>
  );
}

/** The strongest findings, good and bad, and the way to the plan. */
function StandsOut({ data }: { data: PlanData | null }) {
  const week = usePlan((s) => s.week);
  useEffect(() => void usePlan.getState().load(), []);
  if (!data) return null;
  const [bad, good] = [weaknesses(data.findings).slice(0, 3), strengths(data.findings).slice(0, 2)];
  return (
    <section className="panel mt-3 p-4 sm:p-5" aria-label="What stands out">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <NavArt svg={ART.plan} size={40} />
        <div className="min-w-48 flex-1"><h2 className="text-xl leading-tight">What stands out</h2><p className="text-muted">{data.evidence.games.length ? `From your last ${plural(data.evidence.games.length, 'game')} and your puzzles, compared with players of your level.` : 'From your puzzles and reviews. Games tell more.'}</p></div>
        <button type="button" className="btn btn-solid" onClick={() => navigate({ screen: 'plan' })}>{week ? 'Go to my plan' : 'Make a plan from it'}</button>
      </div>
      {bad.length + good.length > 0 ? <ul>{[...bad, ...good].map((f) => <FindingRow key={f.id} finding={f} />)}</ul> : <p className="text-muted">Nothing yet. A few more games, and this fills up.</p>}
    </section>
  );
}

const ROWS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

function Calendar({ days, streak }: { days: ReturnType<typeof playDays>; streak: string }) {
  const most = Math.max(...days.map((d) => d.games));
  const labels = useMemo(() => {
    const out: { col: number; text: string }[] = [];
    for (let col = 0; col < WEEKS; col++) {
      const first = days[col * 7];
      if (first && (col === 0 || new Date(first.from).getMonth() !== new Date(days[(col - 1) * 7].from).getMonth())) out.push({ col, text: MONTH.format(first.from) });
    }
    // Two names side by side don't fit.
    return out.filter((l, i) => !out[i + 1] || out[i + 1].col - l.col > 2);
  }, [days]);
  return (
    <ChartCard title="Days with games" finding={`${calendarFinding(days)} ${streak}`} legend={<ShadeLegend from="Fewer" to="More games" />}
      table={{ head: ['Day', 'Games', 'Points'], rows: days.filter((d) => d.games).reverse().map((d) => [fullDay(d.from), d.games, d.points]) }}>
      <CellGrid rows={ROWS} cols={WEEKS} colLabels={labels} label="Games for each day of the last half year"
        cell={(r, c) => { const d = days[c * 7 + r]; return d ? { level: levelFor(d.games, most), detail: `${fullDay(d.from)}: ${d.games ? `${plural(d.games, 'game')}, ${plural(d.points, 'point')}` : 'no games'}` } : { level: null, detail: '' }; }} />
    </ChartCard>
  );
}
