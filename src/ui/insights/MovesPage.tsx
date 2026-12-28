/** What reviews know: accuracy, errors, tactics and traps. */
import { useMemo, type ReactNode } from 'react';
import { moveNumber } from '@/core/chess/replay';
import type { Theme } from '@/core/coach/ideas';
import { THEME_NAMES } from '@/core/coach/themes';
import { AREA_NAMES, blunderFinding, phaseFinding, SPEED_NAMES, tacticFinding, trapFinding, trendFinding } from '@/core/stats/findings';
import { accuracyTrend, areaRows, blunderRows, errorRows, headline, tacticRows, trapStats, type ErrorRow, type MyGame } from '@/core/stats/insights';
import type { CareerFilter } from '@/core/stats/career';
import { errorFinding, MAN_MOVES, MAN_NAMES, stageText } from '@/core/stats/say';
import { plural } from '@/core/plural';
import { themesOf } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import { useGamesView } from '@/store/gamesView';
import { useReviews } from '@/store/reviews';
import { navigate, useRoute, visit } from '@/store/route';
import { openGameAt } from '@/store/session';
import { useTraining } from '@/store/training';
import { BarRows } from '@/ui/charts/BarRows';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { periodName, TrendChart } from '@/ui/charts/TrendChart';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';
import { Cards, Plain, Tile, Tiles } from './parts';

/** Reviews asked for at once. More can follow. */
const BATCH = 20;

export function MovesPage({ list, filter }: { list: readonly MyGame[]; filter: CareerFilter }) {
  const h = useMemo(() => headline(list), [list]);
  const waiting = useMemo(() => list.map((g) => g.game).filter((g) => g.review.state !== 'done' && g.moves.length > 1).reverse(), [list]);
  const ask = Math.min(BATCH, waiting.length);
  const review = (): void => useReviews.getState().startMany(waiting.slice(0, BATCH).map((g) => g.id));
  if (!h.reviewed)
    return (
      <Plain title="No reviews yet" className="mt-3">
        <p className="mt-1 text-muted">{waiting.length ? 'A review looks at every move with the engine. After a few of them you see here where your moves go wrong, and which tactics you miss.' : 'Add games to your library and review them. You then see here where your moves go wrong.'}</p>
        {waiting.length ? <button type="button" className="btn btn-solid mt-4" onClick={review}>Review {ask === 1 ? 'the last game' : `the last ${ask} games`}</button> : <button type="button" className="btn btn-solid mt-4" onClick={() => navigate({ screen: 'import' })}>Add games</button>}
      </Plain>
    );
  return (
    <>
      <Tiles>
        <Tile label="Accuracy" value={h.accuracy!.toFixed(1)}>{h.trend === null ? 'average per game' : `${h.trend >= 0 ? '+' : '−'}${Math.abs(h.trend).toFixed(1)}, newer half against older`}</Tile>
        <Tile label="Blunders" value={h.blundersPer100 === null ? 'None' : h.blundersPer100.toFixed(1)}>in every 100 moves</Tile>
        <Tile label="Reviewed" value={`${h.reviewed} of ${list.length}`} className="col-span-2">
          {waiting.length ? <button type="button" className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink" onClick={review}>{waiting.length > BATCH ? `Review the next ${BATCH}` : `Review the other ${waiting.length}`}</button> : 'games in your library'}
        </Tile>
      </Tiles>
      <Charts list={list} filter={filter} />
    </>
  );
}

function Charts({ list, filter }: { list: readonly MyGame[]; filter: CareerFilter }) {
  const h = useMemo(() => headline(list), [list]);
  const trend = useMemo(() => accuracyTrend(list), [list]);
  const areas = useMemo(() => areaRows(list), [list]);
  const blunders = useMemo(() => blunderRows(list), [list]);
  const tactics = useMemo(() => tacticRows(list), [list]);
  const errors = useMemo(() => errorRows(list), [list]);
  const traps = useMemo(() => trapStats(list), [list]);
  const puzzles = useTraining((s) => s.puzzles);
  const trainable = useMemo(() => new Set(themesOf(puzzles).map((t) => t.name)), [puzzles]);
  const practise = (theme: Theme) => {
    if (useTraining.getState().start(THEME_NAMES[theme], { kind: 'mistake', theme }, useRoute.getState())) navigate({ screen: 'train' });
  };
  return (
    <Cards>
      <ChartCard className="lg:col-span-2" title="Accuracy over time" finding={trendFinding(h)}
        legend={<><Key color="var(--faint)">A dot for every game</Key><Key shape="line" color="var(--muted)">Average {trend.mean?.toFixed(1)}</Key></>}
        table={{ head: ['When', 'Accuracy', 'Games', 'Lowest', 'Highest'], rows: trend.points.toReversed().map((p) => [periodName(p, trend.span), p.accuracy.toFixed(1), p.games, p.low.toFixed(1), p.high.toFixed(1)]) }}>
        <TrendChart trend={trend} onPick={(p) => {
          const inside = trend.dots.filter((d) => d.at >= p.from && d.accuracy === p.accuracy);
          if (p.games === 1 && inside[0]) visit({ screen: 'review', id: inside[0].game.id });
          else { useGamesView.getState().set({ query: '', speed: filter.speed === 'any' ? '' : filter.speed, status: 'reviewed', result: '', sort: 'date', limit: 40 }); navigate({ screen: 'games' }); }
        }} />
      </ChartCard>

      <ChartCard title="Your weakest phase" finding={phaseFinding(areas)}
        legend={<><Key color="var(--accent)">Your accuracy</Key><Key shape="tick" color="var(--marker)">Usual for a player with your overall accuracy</Key></>}
        table={{ head: ['Part of the game', 'You', 'Usual', 'Moves'], rows: areas.map((a) => [AREA_NAMES[a.area], a.accuracy.toFixed(1), a.usual.toFixed(1), a.moves]) }}>
        <BarRows max={100} rows={areas.map((a) => ({
          key: a.area, label: AREA_NAMES[a.area], segments: [{ value: a.accuracy, color: 'var(--accent)' }], tick: a.usual, value: a.accuracy.toFixed(1),
          detail: `${AREA_NAMES[a.area]}: ${a.accuracy.toFixed(1)} over ${a.moves} moves, usually ${a.usual.toFixed(1)}${a.enough ? '' : '. Too few moves to judge'}`,
        }))} />
      </ChartCard>

      <ChartCard title="Blunders by time control" finding={blunderFinding(blunders)}
        table={{ head: ['Time control', 'Per 100 moves', 'Blunders', 'Moves', 'Games'], rows: blunders.map((b) => [SPEED_NAMES[b.speed], b.per100.toFixed(1), b.blunders, b.moves, b.games]) }}>
        <BarRows rows={blunders.map((b) => ({
          key: b.speed, label: SPEED_NAMES[b.speed], segments: [{ value: b.per100, color: 'var(--label-blunder)' }], value: b.per100.toFixed(1),
          detail: `${SPEED_NAMES[b.speed]}: ${b.blunders} ${b.blunders === 1 ? 'blunder' : 'blunders'} in ${b.moves} moves over ${b.games} ${b.games === 1 ? 'game' : 'games'}${b.rushed === null ? '' : `. ${Math.round(b.rushed * 100)}% of all errors came short of time`}`,
        }))} />
        <p className="mt-2 text-sm text-muted">Blunders in every 100 moves you made.</p>
      </ChartCard>

      {errors.all !== null && <Errors title="Errors by piece" rows={errors.men} first="Piece" name={(r) => MAN_NAMES[r.key]} finding={errorFinding(errors.men, (r) => MAN_MOVES[r.key])} />}
      {errors.all !== null && <Errors title="Errors by part of the game" rows={errors.stages} first="Moves" name={(r) => stageText(r.key)} finding={errorFinding(errors.stages, (r) => stageText(r.key))} />}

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
        legend={<><Key color="var(--label-tricky)">Fell for it</Key><Key color="var(--loss)">Saw it coming</Key></>}
        table={{ head: ['Who set it', 'Set', 'Fell for it', 'Saw it'], rows: ([['You', traps.mine], ['Your opponents', traps.theirs]] as const).map(([who, t]) => [who, t.set, t.sprung, t.set - t.sprung - t.open]) }}>
        <BarRows rows={([['You set', traps.mine, 'fell for'], ['They set', traps.theirs, 'you fell for']] as const).map(([label, t, verb]) => ({
          key: label, label, segments: [{ value: t.sprung, color: 'var(--label-tricky)' }, { value: t.set - t.sprung - t.open, color: 'var(--loss)' }], value: String(t.set),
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
    </Cards>
  );
}

function Errors<K>({ title, rows, first, name, finding }: { title: string; rows: readonly ErrorRow<K>[]; first: string; name: (r: ErrorRow<K>) => string; finding: ReactNode }) {
  return (
    <ChartCard title={title} finding={finding} legend={<><Key color="var(--label-mistake)">Mistakes and worse in 100 moves</Key><Key shape="tick" color="var(--marker)">Usual at your rate of errors</Key></>}
      table={{ head: [first, 'In 100 moves', 'Usual', 'Errors', 'Moves'], rows: rows.map((r) => [name(r), r.per100.toFixed(1), r.usual.toFixed(1), r.errors, r.moves]) }}>
      <BarRows rows={rows.map((r) => ({
        key: String(r.key), label: name(r), segments: [{ value: r.per100, color: 'var(--label-mistake)' }], tick: r.usual, value: r.per100.toFixed(1),
        detail: `${name(r)}: ${plural(r.errors, 'error')} in ${plural(r.moves, 'move')}, usually ${r.usual.toFixed(1)} in 100${r.enough ? '' : '. Too few moves to judge'}`,
      }))} />
    </ChartCard>
  );
}

const opponentOf = (g: GameRecord): string => (g.userColor === 'w' ? g.black.name : g.white.name);
/** "16..." for the move at `index`. */
function numberAt(g: GameRecord, index: number): string {
  const start = g.initialFen.split(' ');
  const slot = index + (start[1] === 'b' ? 1 : 0);
  return moveNumber(`- ${slot % 2 ? 'b' : 'w'} - - 0 ${Number(start[5] ?? 1) + Math.floor(slot / 2)}`);
}
