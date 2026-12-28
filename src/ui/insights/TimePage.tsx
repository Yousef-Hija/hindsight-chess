import { useMemo } from 'react';
import { percent, plural } from '@/core/plural';
import { levelOfPlayer, usualSpeed } from '@/core/plan/findings';
import type { Brief } from '@/core/stats/brief';
import { clockStats, daytimeOf, DAYTIMES, hourCells, rowsBy, sessionStats, weekdayOf, WEEKDAYS } from '@/core/stats/career';
import { SPEED_NAMES } from '@/core/stats/findings';
import {
  CLOCK_STAGES, clockFinding, DAYTIME_NAMES, extremes, hourFinding, hourName, hurryFinding, MOOD_NAMES, moodFinding, PLACE_NAMES, sessionFinding, usualClock, WEEKDAY_NAMES,
} from '@/core/stats/say';
import { BarRows } from '@/ui/charts/BarRows';
import { CellGrid, levelFor, ShadeLegend } from '@/ui/charts/CellGrid';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { ScoreCard, scoreRows } from '@/ui/charts/ScoreRows';
import { Cards, Plain, Tile, Tiles } from './parts';

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21];

export function TimePage({ list }: { list: readonly Brief[] }) {
  const live = useMemo(() => list.filter((b) => b.speed !== 'correspondence'), [list]);
  const cells = useMemo(() => hourCells(live), [live]);
  const times = useMemo(() => rowsBy(live, daytimeOf, DAYTIMES), [live]);
  const weekdays = useMemo(() => rowsBy(live, weekdayOf, WEEKDAYS), [live]);
  const sessions = useMemo(() => sessionStats(live), [live]);
  if (!live.length) return <Plain title="No live games" className="mt-3"><p className="mt-1 text-muted">Daily games take days, so they say nothing about the hour or the clock.</p></Plain>;
  const most = Math.max(...cells.map((c) => c.games));
  return (
    <>
      <Clock list={live} />
      <Cards>
        <ChartCard className="lg:col-span-2" title="When you play" finding={hourFinding(cells)} legend={<ShadeLegend from="Fewer" to="More games" />}
          table={{ head: ['Day', 'Hour', 'Games', 'Score'], rows: cells.filter((c) => c.games).map((c) => [WEEKDAY_NAMES[WEEKDAYS[c.day]][0], hourName(c.hour), c.games, percent(c.points / c.games)]) }}>
          <CellGrid rows={WEEKDAYS} cols={24} colLabels={HOURS.map((h) => ({ col: h, text: hourName(h), wide: h % 6 > 0 }))} label="Games for each hour of the week"
            cell={(r, c) => { const x = cells[r * 24 + c]; return { level: levelFor(x.games, most), detail: `${WEEKDAY_NAMES[WEEKDAYS[r]][0]}, ${hourName(c)} to ${hourName((c + 1) % 24)}: ${x.games ? `${plural(x.games, 'game')}, ${percent(x.points / x.games)} of the points` : 'no games'}` }; }} />
        </ChartCard>
        <ScoreCard title="Time of day" finding={extremes(times, DAYTIME_NAMES)} rows={scoreRows(times, DAYTIME_NAMES)} first="Time" labelWidth="11.5rem" />
        <ScoreCard title="Day of the week" finding={extremes(weekdays, WEEKDAY_NAMES)} rows={scoreRows(weekdays, WEEKDAY_NAMES)} first="Day" />
        {sessions.places.length > 0 && <ScoreCard title="Games in a row" finding={sessionFinding(sessions)} rows={scoreRows(sessions.places, PLACE_NAMES)} first="Place in the session" note="A new session begins after an hour without a game." />}
        {sessions.moods.length > 0 && <ScoreCard title="After a win, after a loss" finding={moodFinding(sessions.moods)} rows={scoreRows(sessions.moods, MOOD_NAMES)} first="What came before" labelWidth="10.5rem" />}
      </Cards>
    </>
  );
}

/** The clock says something for one speed at a time, so it is about the usual one. */
function Clock({ list }: { list: readonly Brief[] }) {
  const speed = useMemo(() => usualSpeed(list), [list]);
  const mine = useMemo(() => list.filter((b) => b.speed === speed), [list, speed]);
  const c = useMemo(() => clockStats(mine), [mine]);
  const usual = useMemo(() => usualClock(speed, levelOfPlayer(mine)), [speed, mine]);
  if (!speed || !c.games) return null;
  const name = SPEED_NAMES[speed].toLowerCase();
  const left = c.left.loss;
  const stages = c.spent.flatMap((v, i) => (v === null ? [] : [{ key: String(i), label: CLOCK_STAGES[i], v, usual: i === 0 ? usual?.first : undefined }]));
  return (
    <>
      <Tiles>
        <Tile label="Lost on time" value={percent(c.flagged / mine.length)}>{c.flagged ? `${plural(c.flagged, 'game')}, ${c.thrown} not lost on the board` : `no ${name} game`}</Tile>
        <Tile label="Won on time" value={percent(c.flagWins / mine.length)}>{c.flagWins ? plural(c.flagWins, 'game') : `no ${name} game`}</Tile>
        <Tile label="Clock ran low" value={percent(c.low.games / c.games)}>{usual ? `${percent(usual.low)} is usual` : 'of the games'}</Tile>
        <Tile label="Left when you lose" value={left ? percent(left[0]) : 'None'}>{left && usual ? `of your time, ${percent(usual.left)} is usual` : 'of your time'}</Tile>
      </Tiles>
      <Cards>
        <ChartCard title="How you use your time" finding={clockFinding(c, usual)} legend={<><Key color="var(--accent)">Share of your time, {name} games</Key>{usual && <Key shape="tick" color="var(--marker)">Usual at your level</Key>}</>}
          table={{ head: ['Part of the game', 'Your time', 'Usual'], rows: stages.map((s) => [s.label, percent(s.v), s.usual === undefined ? '' : percent(s.usual)]) }}>
          <BarRows max={1} labelWidth="9.8rem" rows={stages.map((s) => ({ key: s.key, label: s.label, segments: [{ value: s.v, color: 'var(--accent)' }], value: percent(s.v), ...(s.usual === undefined ? {} : { tick: s.usual }), detail: `${s.label}: ${percent(s.v)} of the starting time, over games that got that far${s.usual === undefined ? '' : `. Usual at your level: ${percent(s.usual)}`}` }))} />
          <p className="mt-2 text-sm text-muted">An increment gives time back, so the parts can add up to more than all of it.</p>
        </ChartCard>
        <ScoreCard title="Short of time" finding={hurryFinding(c)} first="Your clock" rows={[{ key: 'low', label: 'Ran low', score: c.low }, { key: 'calm', label: 'Did not', score: c.calm }]} labelWidth="8rem" />
      </Cards>
    </>
  );
}
