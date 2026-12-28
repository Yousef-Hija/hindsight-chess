import { useMemo } from 'react';
import { percent, plural } from '@/core/plural';
import type { Brief } from '@/core/stats/brief';
import { endingRows, gapOf, GAPS, lengthOf, LENGTHS, rivals, rowsBy, streaksIn, type Streak } from '@/core/stats/career';
import { colorFinding, END_NAMES, endFinding, extremes, GAP_NAMES, gapFinding, LENGTH_NAMES, SIDE_NAMES, streakText } from '@/core/stats/say';
import { BarRows } from '@/ui/charts/BarRows';
import { ChartCard } from '@/ui/charts/ChartCard';
import { ResultBar, ResultLegend, resultText } from '@/ui/charts/ResultBar';
import { ScoreCard, scoreRows } from '@/ui/charts/ScoreRows';
import { shortDay } from '@/ui/common/dates';
import { Cards, Tile, Tiles } from './parts';

const spanText = (s: Streak): string => (!s.n ? 'not yet' : shortDay(s.from) === shortDay(s.to) ? shortDay(s.from) : `${shortDay(s.from)} to ${shortDay(s.to)}`);

export function ResultsPage({ list }: { list: readonly Brief[] }) {
  const colors = useMemo(() => rowsBy(list, (b) => b.side, ['w', 'b']), [list]);
  const gaps = useMemo(() => rowsBy(list, gapOf, GAPS), [list]);
  const lengths = useMemo(() => rowsBy(list, lengthOf, LENGTHS), [list]);
  const streaks = useMemo(() => streaksIn(list), [list]);
  const people = useMemo(() => rivals(list), [list]);
  return (
    <>
      <Tiles>
        <Tile label="Most wins in a row" value={streaks.wins.n}>{spanText(streaks.wins)}</Tile>
        <Tile label="Longest without a loss" value={streaks.unbeaten.n}>{spanText(streaks.unbeaten)}</Tile>
        <Tile label="Most losses in a row" value={streaks.losses.n}>{spanText(streaks.losses)}</Tile>
        <Tile label="Right now" value={streaks.now ? `${streaks.now.n}${{ win: 'W', draw: 'D', loss: 'L' }[streaks.now.outcome]}` : 'None'}>{streakText(streaks)}</Tile>
      </Tiles>
      <Cards>
        <ScoreCard title="White and Black" finding={colorFinding(colors)} rows={scoreRows(colors, SIDE_NAMES)} first="Colour" labelWidth="7rem" />
        <ScoreCard title="By opponent" finding={gapFinding(gaps)} rows={scoreRows(gaps, GAP_NAMES)} first="Opponent" note="Equal means within 50 points of your rating, much stronger more than 150 above it." />
        <HowItEnds list={list} outcome="win" title="How you win" color="var(--win)" />
        <HowItEnds list={list} outcome="loss" title="How you lose" color="var(--loss)" />
        <ScoreCard title="By length of the game" finding={extremes(lengths, LENGTH_NAMES)} rows={scoreRows(lengths, LENGTH_NAMES)} first="Moves" />
        <HowItEnds list={list} outcome="draw" title="How you draw" color="var(--draw)" />
        {people.length > 0 && (
          <ChartCard className="lg:col-span-2" title="People you met most" finding={`${people[0].name} and you have played ${plural(people[0].games, 'game')}.`} legend={<ResultLegend />}
            table={{ head: ['Name', 'Games', 'Won', 'Drew', 'Lost', 'Score', 'Last game'], rows: people.map((p) => [p.name, p.games, p.win, p.draw, p.loss, percent(p.share), shortDay(p.last)]) }}>
            <ul>
              {people.map((p) => (
                <li key={p.name} className="grid grid-cols-[1fr_3rem_3.25rem] items-center gap-3 border-t border-line px-1.5 py-2 first:border-0 sm:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1.2fr)_3.25rem]">
                  <span className="truncate font-semibold">{p.name}</span><span className="num text-right">{p.games}<span className="sr-only"> games, {resultText(p)}</span></span>
                  <ResultBar t={p} className="max-sm:order-last max-sm:col-span-3" /><span className="num text-right font-semibold">{percent(p.share)}</span>
                </li>
              ))}
            </ul>
          </ChartCard>
        )}
      </Cards>
    </>
  );
}

function HowItEnds({ list, outcome, title, color }: { list: readonly Brief[]; outcome: Brief['outcome']; title: string; color: string }) {
  const rows = useMemo(() => endingRows(list, outcome), [list, outcome]);
  const all = rows.reduce((n, r) => n + r.n, 0);
  return (
    <ChartCard title={title} finding={endFinding(rows, outcome)} table={{ head: ['How', 'Games', 'Share'], rows: rows.map((r) => [END_NAMES[r.end], r.n, percent(r.n / all)]) }}>
      <BarRows labelWidth="9.8rem" max={1} rows={rows.map((r) => ({ key: r.end, label: END_NAMES[r.end], segments: [{ value: r.n / all, color }], value: percent(r.n / all), detail: `${END_NAMES[r.end]}: ${plural(r.n, 'game')} of ${all}` }))} />
    </ChartCard>
  );
}
