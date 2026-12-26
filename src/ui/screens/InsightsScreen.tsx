import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { LABELS } from '@/config/labels';
import type { Theme } from '@/core/coach/ideas';
import { THEME_NAMES } from '@/core/coach/themes';
import type { OpeningBook } from '@/core/openings/book';
import { moveNumber } from '@/core/chess/replay';
import { familyLine, scoreOf } from '@/core/stats/explorer';
import { AREA_NAMES, blunderFinding, openingFinding, phaseFinding, SPEED_NAMES, tacticFinding, trapFinding, trendFinding } from '@/core/stats/findings';
import { accuracyTrend, areaRows, blunderRows, headline, myGames, openingRows, tacticRows, trapStats, type InsightFilter, type OpeningRow } from '@/core/stats/insights';
import { themesOf } from '@/core/training/puzzles';
import type { ColorChar, GameRecord, SpeedClass } from '@/core/types';
import { refreshDerived } from '@/store/derived';
import { useExplorer } from '@/store/explorer';
import { useGamesView } from '@/store/gamesView';
import { useLibrary } from '@/store/library';
import { useReviews } from '@/store/reviews';
import { navigate } from '@/store/route';
import { openGameAt } from '@/store/session';
import { useTraining } from '@/store/training';
import { BarRows } from '@/ui/charts/BarRows';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { ResultBar, ResultLegend, resultText } from '@/ui/charts/ResultBar';
import { periodName, TrendChart } from '@/ui/charts/TrendChart';
import { Empty, LabelIcon } from '@/ui/common/bits';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { WhoAreYou } from '@/ui/library/WhoAreYou';
import { San } from '@/ui/panels/San';
import { openingBook } from '@/workers/services';

const PERIODS: [string, string][] = [['', 'All time'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']];

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-0.5 text-[2rem] leading-tight font-bold">{value}</p>
      <p className="text-sm text-muted">{children}</p>
    </div>
  );
}

const pct = (v: number | null) => (v === null ? '' : `${Math.round(v * 100)}%`);

export default function InsightsScreen() {
  const { games, loaded } = useLibrary();
  const [filter, setFilter] = useState<InsightFilter>({ speed: 'any', color: 'any', days: null });
  const [book, setBook] = useState<OpeningBook | null>(null);
  useEffect(() => {
    void refreshDerived();
    void openingBook().then(setBook, () => {});
  }, []);
  const list = useMemo(() => myGames(games, filter, Date.now()), [games, filter]);
  const waiting = useMemo(() => list.map((g) => g.game).filter((g) => g.review.state !== 'done' && g.moves.length > 1), [list]);
  const speeds = useMemo(() => [...new Set(games.filter((g) => g.userColor).map((g) => g.timeControl.speed))], [games]);
  if (!loaded) return <p className="p-8 text-muted">Loading your games</p>;
  const known = games.some((g) => g.userColor);
  if (!known)
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
        <h1 className="text-3xl md:text-4xl">Insights</h1>
        <WhoAreYou className="mt-5" />
        <Empty title="Nothing to show yet" action={<button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'import' })}>Add games</button>}>
          Add and review some games of your own. This page then shows how you play over time.
        </Empty>
      </div>
    );
  const h = headline(list);
  const select = 'field w-auto! min-w-0 min-h-10! py-1! text-[15px]! max-sm:flex-auto max-sm:px-2!';
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">Insights</h1>
      <div className="mt-5 flex flex-wrap gap-2">
        <select id="period" className={select} aria-label="Period" value={filter.days ?? ''} onChange={(e) => setFilter({ ...filter, days: e.target.value ? Number(e.target.value) : null })}>
          {PERIODS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
        <select id="insight-speed" className={select} aria-label="Time control" value={filter.speed} onChange={(e) => setFilter({ ...filter, speed: e.target.value as SpeedClass | 'any' })}>
          <option value="any">Any speed</option>
          {speeds.map((s) => <option key={s} value={s}>{SPEED_NAMES[s]}</option>)}
        </select>
        <select id="insight-color" className={select} aria-label="Colour" value={filter.color} onChange={(e) => setFilter({ ...filter, color: e.target.value as ColorChar | 'any' })}>
          <option value="any">Any colour</option><option value="w">As White</option><option value="b">As Black</option>
        </select>
      </div>
      <QueueStrip className="mt-3" />
      <WhoAreYou className="mt-3" />
      {!list.length ? <p className="py-14 text-center text-muted">No games match these filters.</p> : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Score" value={pct(scoreOf(h.results)) || 'None'}>{resultText(h.results)}</Tile>
            <Tile label="Accuracy" value={h.accuracy === null ? 'None' : h.accuracy.toFixed(1)}>{h.trend === null ? 'average per game' : `${h.trend >= 0 ? '+' : '−'}${Math.abs(h.trend).toFixed(1)}, newer half against older`}</Tile>
            <Tile label="Blunders" value={h.blundersPer100 === null ? 'None' : h.blundersPer100.toFixed(1)}>in every 100 moves</Tile>
            <Tile label="Reviewed" value={`${h.reviewed} of ${list.length}`}>
              {waiting.length ? <button type="button" className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink" onClick={() => useReviews.getState().startMany(waiting.map((g) => g.id))}>Review the other {waiting.length}</button> : 'games of yours'}
            </Tile>
          </div>
          {h.reviewed > 0 ? <Charts list={list} book={book} filter={filter} /> : <p className="py-14 text-center text-muted">None of these games is reviewed yet.</p>}
        </>
      )}
    </div>
  );
}

function Charts({ list, book, filter }: { list: ReturnType<typeof myGames>; book: OpeningBook | null; filter: InsightFilter }) {
  const h = useMemo(() => headline(list), [list]);
  const trend = useMemo(() => accuracyTrend(list), [list]);
  const areas = useMemo(() => areaRows(list), [list]);
  const blunders = useMemo(() => blunderRows(list), [list]);
  const tactics = useMemo(() => tacticRows(list), [list]);
  const openings = useMemo(() => (book ? openingRows(list, book) : []), [list, book]);
  const traps = useMemo(() => trapStats(list), [list]);
  const [allOpenings, setAllOpenings] = useState(false);
  const shown = allOpenings ? openings : openings.slice(0, 8);
  const puzzles = useTraining((s) => s.puzzles);
  const trainable = useMemo(() => new Set(themesOf(puzzles).map((t) => t.name)), [puzzles]);
  const practise = (theme: Theme) => {
    if (useTraining.getState().start(THEME_NAMES[theme], { kind: 'mistake', theme })) navigate({ screen: 'train' });
  };
  const explore = (row: OpeningRow) => {
    if (!book) return;
    useExplorer.getState().open(familyLine(row.example, book, row.name), filter.color);
    navigate({ screen: 'openings' });
  };
  return (
    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <ChartCard className="lg:col-span-2" title="Accuracy over time" finding={trendFinding(h)}
        legend={<><Key color="var(--faint)">A dot for every game</Key><Key shape="line" color="var(--muted)">Average {trend.mean?.toFixed(1)}</Key></>}
        table={{ head: ['When', 'Accuracy', 'Games', 'Lowest', 'Highest'], rows: trend.points.toReversed().map((p) => [periodName(p, trend.span), p.accuracy.toFixed(1), p.games, p.low.toFixed(1), p.high.toFixed(1)]) }}>
        <TrendChart trend={trend} onPick={(p) => {
          const inside = trend.dots.filter((d) => d.at >= p.from && d.accuracy === p.accuracy);
          if (p.games === 1 && inside[0]) navigate({ screen: 'review', id: inside[0].game.id });
          else { useGamesView.getState().set({ query: '', speed: filter.speed === 'any' ? '' : filter.speed, status: 'reviewed', result: '', sort: 'date', limit: 40 }); navigate({ screen: 'games' }); }
        }} />
      </ChartCard>

      <ChartCard title="Your weakest phase" finding={phaseFinding(areas)}
        legend={<><Key color="var(--text)">Your accuracy</Key><Key shape="tick" color="var(--marker)">Usual for a player with your overall accuracy</Key></>}
        table={{ head: ['Part of the game', 'You', 'Usual', 'Moves'], rows: areas.map((a) => [AREA_NAMES[a.area], a.accuracy.toFixed(1), a.usual.toFixed(1), a.moves]) }}>
        <BarRows max={100} rows={areas.map((a) => ({
          key: a.area, label: AREA_NAMES[a.area], segments: [{ value: a.accuracy, color: 'var(--text)' }], tick: a.usual, value: a.accuracy.toFixed(1),
          detail: `${AREA_NAMES[a.area]}: ${a.accuracy.toFixed(1)} over ${a.moves} moves, usually ${a.usual.toFixed(1)}${a.enough ? '' : '. Too few moves to judge'}`,
        }))} />
      </ChartCard>

      <ChartCard title="Blunders by time control" finding={blunderFinding(blunders)}
        table={{ head: ['Time control', 'Per 100 moves', 'Blunders', 'Moves', 'Games'], rows: blunders.map((b) => [SPEED_NAMES[b.speed], b.per100.toFixed(1), b.blunders, b.moves, b.games]) }}>
        <BarRows rows={blunders.map((b) => ({
          key: b.speed, label: SPEED_NAMES[b.speed], segments: [{ value: b.per100, color: LABELS.blunder.color }], value: b.per100.toFixed(1),
          detail: `${SPEED_NAMES[b.speed]}: ${b.blunders} ${b.blunders === 1 ? 'blunder' : 'blunders'} in ${b.moves} moves over ${b.games} ${b.games === 1 ? 'game' : 'games'}${b.rushed === null ? '' : `. ${Math.round(b.rushed * 100)}% of all errors came short of time`}`,
        }))} />
        <p className="mt-2 text-sm text-muted">Blunders in every 100 moves you made.</p>
      </ChartCard>

      <ChartCard className="lg:col-span-2" title="Results by opening" finding={openingFinding(openings)}
        legend={<ResultLegend />}
        table={{ head: ['Opening', 'Games', 'Won', 'Drew', 'Lost', 'Score', 'Accuracy'], rows: openings.map((o) => [o.name, o.games, o.win, o.draw, o.loss, pct(scoreOf(o)), o.accuracy?.toFixed(1) ?? '']) }}>
        <ul>
          <li className="grid grid-cols-[1fr_3rem_3.25rem] gap-3 px-1.5 pb-1 text-sm text-muted sm:grid-cols-[minmax(0,1.2fr)_3rem_minmax(0,1fr)_3.25rem_4.5rem]" aria-hidden="true">
            <span>Opening</span><span className="text-right">Games</span><span className="max-sm:hidden" /><span className="text-right">Score</span><span className="text-right max-sm:hidden">Accuracy</span>
          </li>
          {shown.map((o) => (
            <li key={o.name} className="border-t border-line">
              <button type="button" onClick={() => explore(o)} className="grid w-full grid-cols-[1fr_3rem_3.25rem] items-center gap-3 px-1.5 py-2 text-left hover:bg-raised sm:grid-cols-[minmax(0,1.2fr)_3rem_minmax(0,1fr)_3.25rem_4.5rem]">
                <span className="truncate font-semibold">{o.name}</span>
                <span className="num text-right">{o.games}</span>
                <ResultBar t={o} className="max-sm:order-last max-sm:col-span-3" />
                <span className="num text-right font-semibold">{pct(scoreOf(o))}</span>
                <span className="num text-right text-muted max-sm:hidden">{o.accuracy?.toFixed(1) ?? ''}</span>
              </button>
            </li>
          ))}
        </ul>
        {openings.length > 8 && <button type="button" className="btn btn-quiet mt-1 text-sm" onClick={() => setAllOpenings((v) => !v)}>{allOpenings ? 'Show fewer' : `Show all ${openings.length}`}</button>}
      </ChartCard>

      <ChartCard title="Tactics you miss" finding={tacticFinding(tactics)}
        legend={<><Key color="var(--win)">Your chance, overlooked</Key><Key color="var(--loss)">Their chance, allowed</Key></>}
        table={{ head: ['Tactic', 'Overlooked', 'Allowed'], rows: tactics.map((t) => [THEME_NAMES[t.theme], t.missed, t.allowed]) }}>
        <BarRows labelWidth="9.5rem" rows={tactics.slice(0, 8).map((t) => ({
          key: t.theme, label: THEME_NAMES[t.theme], segments: [{ value: t.missed, color: 'var(--win)' }, { value: t.allowed, color: 'var(--loss)' }], value: String(t.missed + t.allowed),
          detail: `${THEME_NAMES[t.theme]}: ${t.missed} overlooked, ${t.allowed} allowed`, onPick: trainable.has(THEME_NAMES[t.theme]) ? () => practise(t.theme) : undefined,
        }))} />
        {tactics.some((t) => trainable.has(THEME_NAMES[t.theme])) && <p className="mt-2 text-sm text-muted">Select a tactic to practise it on your own positions.</p>}
      </ChartCard>

      <ChartCard title="Traps set and sprung" finding={trapFinding(traps)}
        legend={<><Key color={LABELS.tricky.color}>Fell for it</Key><Key color="var(--loss)">Saw it coming</Key></>}
        table={{ head: ['Who set it', 'Set', 'Fell for it', 'Saw it'], rows: ([['You', traps.mine], ['Your opponents', traps.theirs]] as const).map(([who, t]) => [who, t.set, t.sprung, t.set - t.sprung - t.open]) }}>
        <BarRows rows={([['You set', traps.mine, 'fell for'], ['They set', traps.theirs, 'you fell for']] as const).map(([label, t, verb]) => ({
          key: label, label, segments: [{ value: t.sprung, color: LABELS.tricky.color }, { value: t.set - t.sprung - t.open, color: 'var(--loss)' }], value: String(t.set),
          detail: `${label} ${t.set}: ${verb} ${t.sprung}, saw ${t.set - t.sprung - t.open}${t.open ? `, ${t.open} at the end of the game` : ''}`,
        }))} />
        {traps.latest.length > 0 && (
          <>
            <h3 className="mt-4 mb-1 font-sans text-sm font-semibold text-muted">Latest traps</h3>
            <ul>
              {traps.latest.slice(0, 5).map(({ game, trap, by }) => (
                <li key={`${game.id}${trap.index}`} className="border-t border-line first:border-0">
                  <button type="button" onClick={() => openGameAt(game.id, trap.index + 1)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-raised">
                    <LabelIcon id="tricky" size={18} />
                    <span className="font-semibold"><San san={`${numberAt(game, trap.index)} ${trap.san}`} /></span>
                    <span className="flex-1 truncate text-muted">{by === 'me' ? 'by you' : `by ${opponentOf(game)}`}</span>
                    <span className="text-sm">{trap.sprung === null ? 'Game over' : trap.sprung ? (by === 'me' ? 'They fell for it' : 'You fell for it') : by === 'me' ? 'They saw it' : 'You saw it'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </ChartCard>
    </div>
  );
}

const opponentOf = (g: GameRecord): string => (g.userColor === 'w' ? g.black.name : g.white.name);
/** "16..." for the move at `index`. */
function numberAt(g: GameRecord, index: number): string {
  const start = g.initialFen.split(' ');
  const slot = index + (start[1] === 'b' ? 1 : 0);
  return moveNumber(`- ${slot % 2 ? 'b' : 'w'} - - 0 ${Number(start[5] ?? 1) + Math.floor(slot / 2)}`);
}
