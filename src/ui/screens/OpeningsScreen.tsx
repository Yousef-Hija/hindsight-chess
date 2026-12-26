import { useEffect, useMemo, useState } from 'react';
import { playMove } from '@/audio/sound';
import { LABELS } from '@/config/labels';
import { START_FEN } from '@/core/chess/position';
import type { OpeningBook } from '@/core/openings/book';
import { describeTimeControl } from '@/core/pgn/time';
import { explore, gameKeys, hasKeys, scoreOf, type ExplorerMove } from '@/core/stats/explorer';
import { SPEED_NAMES } from '@/core/stats/findings';
import type { ColorChar, GameRecord, SpeedClass } from '@/core/types';
import { openAnalysis } from '@/store/analysis';
import { refreshDerived } from '@/store/derived';
import { explorerFen, useExplorer } from '@/store/explorer';
import { useLibrary } from '@/store/library';
import { navigate } from '@/store/route';
import { openGameAt } from '@/store/session';
import { useSettings } from '@/store/settings';
import type { Arrow } from '@/ui/board/Arrows';
import { Board } from '@/ui/board/Board';
import { ResultBar, ResultLegend, resultText } from '@/ui/charts/ResultBar';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { Icon } from '@/ui/common/Icon';
import { Empty, LabelIcon, Progress } from '@/ui/common/bits';
import { useKeys } from '@/ui/common/useKeys';
import { useLive } from '@/ui/common/useLive';
import { depthText, EngineLines } from '@/ui/panels/EngineLines';
import { San } from '@/ui/panels/San';
import { openingBook } from '@/workers/services';

const CHUNK = 250;
const GAMES_SHOWN = 30;
const ARROW = '#4b6f8f';

/** Works out the positions of every game once, a few at a time so the page stays responsive. */
function useIndexed(games: readonly GameRecord[]): number {
  const [done, setDone] = useState(() => games.filter(hasKeys).length);
  useEffect(() => {
    const todo = games.filter((g) => !hasKeys(g));
    let live = true;
    let at = 0;
    const step = () => {
      if (!live) return;
      for (const g of todo.slice(at, at + CHUNK)) gameKeys(g);
      at += CHUNK;
      setDone(Math.min(games.length, games.length - todo.length + at));
      if (at < todo.length) setTimeout(step);
    };
    step();
    return () => { live = false; };
  }, [games]);
  return games.length ? done / games.length : 1;
}

const pct = (v: number | null) => (v === null ? '' : `${Math.round(v * 100)}%`);

export default function OpeningsScreen() {
  const all = useLibrary((s) => s.games);
  const loaded = useLibrary((s) => s.loaded);
  const s = useExplorer();
  const evalBar = useSettings((x) => x.evalBar);
  const [book, setBook] = useState<OpeningBook | null>(null);
  const [limit, setLimit] = useState(GAMES_SHOWN);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    void refreshDerived();
    void openingBook().then(setBook, () => {});
  }, []);
  // Famous games are not the reader's own.
  const mine = useMemo(() => all.filter((g) => g.source !== 'sample' && g.initialFen === START_FEN), [all]);
  const ready = useIndexed(mine);
  const games = useMemo(() => mine.filter((g) => (s.color === 'any' || g.userColor === s.color) && (s.speed === 'any' || g.timeControl.speed === s.speed)), [mine, s.color, s.speed]);
  const fen = explorerFen(s);
  const view = useMemo(() => (ready < 1 ? null : explore(games, fen)), [games, fen, ready]);
  const live = useLive(fen, { enabled: s.engine });
  useEffect(() => { setLimit(GAMES_SHOWN); setHover(null); }, [fen]);
  useKeys({ ArrowLeft: () => s.goto(s.at - 1), ArrowRight: () => s.goto(s.at + 1), ArrowUp: () => s.goto(0), ArrowDown: () => s.goto(s.line.length), f: s.flip, e: () => s.setEngine(!s.engine) });

  const opening = useMemo(() => {
    if (!book) return null;
    for (let i = s.at; i > 0; i--) {
      const o = book.lookup(s.line[i - 1].fen)?.opening;
      if (o) return o;
    }
    return null;
  }, [book, s.line, s.at]);
  const speeds = useMemo(() => [...new Set(mine.map((g) => g.timeControl.speed))], [mine]);
  const arrows = useMemo((): Arrow[] => {
    if (!view) return [];
    const shown = hover ? view.moves.filter((m) => m.uci === hover) : view.moves.slice(0, 4);
    const top = Math.max(1, ...shown.map((m) => m.games));
    return shown.map((m) => ({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: ARROW, opacity: 0.3 + 0.55 * (m.games / top), width: 0.1 + 0.09 * (m.games / top) })).reverse();
  }, [view, hover]);
  const last = s.at ? s.line[s.at - 1] : null;

  if (loaded && !mine.length)
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
        <h1 className="text-3xl md:text-4xl">Openings</h1>
        <Empty title="No games to explore" action={<button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'import' })}>Add games</button>}>
          Add your games and this board shows what you play from every position, and how it turns out.
        </Empty>
      </div>
    );
  const picks: [ColorChar | 'any', string][] = [['any', 'All'], ['w', 'White'], ['b', 'Black']];
  return (
    <BoardLayout orientation={s.orientation} score={s.engine && evalBar ? (live.result?.score ?? null) : undefined}
      board={<Board fen={fen} orientation={s.orientation} lastMove={last} arrows={arrows} movable="both" onMove={s.play} onIllegal={() => playMove('illegal')} />}>
      <header className="border-b border-line px-4 py-3">
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <h1 className="text-lg">{opening?.name ?? 'Openings'}</h1>
            <p className="text-sm text-muted">{opening ? opening.eco : 'What you play from here, and how it goes'}</p>
          </div>
          <button type="button" className="btn min-h-9!" aria-pressed={s.engine} onClick={() => s.setEngine(!s.engine)}>Engine</button>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Your colour" className="flex gap-1.5">
            {picks.map(([c, name]) => <button key={c} type="button" className="chip" aria-pressed={s.color === c} onClick={() => s.setColor(c)}>{name}</button>)}
          </div>
          <select id="explorer-speed" className="field ml-auto w-auto! min-h-9! py-0.5! text-[14px]!" aria-label="Time control" value={s.speed} onChange={(e) => s.setSpeed(e.target.value as SpeedClass | 'any')}>
            <option value="any">Any speed</option>
            {speeds.map((x) => <option key={x} value={x}>{SPEED_NAMES[x]}</option>)}
          </select>
        </div>
      </header>
      {s.engine && (
        <div className="border-b border-line">
          <EngineLines fen={fen} live={live} count={2} onPlay={(ucis) => ucis.forEach(s.play)} />
          <p className="num border-t border-line px-3 py-1 text-sm text-muted">{depthText(live) || 'Starting'}</p>
        </div>
      )}
      <Line />
      <div className="thin-scroll min-h-0 flex-1 roomy:overflow-y-auto">
        {!view ? <div className="grid gap-2 p-4 text-muted"><p>Reading your games</p><Progress value={ready} label="Games read" /></div> : (
          <>
            {view.moves.length > 0 ? (
              <table className="w-full" onPointerLeave={() => setHover(null)}>
                <thead>
                  <tr className="text-sm text-muted">
                    <th scope="col" className="py-1.5 pl-4 text-left font-normal">Move</th><th scope="col" className="pl-2 text-right font-normal">Games</th>
                    <th scope="col" className="w-[38%] px-3 text-left font-normal"><span className="sr-only">Results</span></th><th scope="col" className="pr-4 text-right font-normal">Score</th>
                  </tr>
                </thead>
                <tbody>{view.moves.map((m) => <MoveRow key={m.uci} m={m} total={view.games} onHover={setHover} />)}</tbody>
              </table>
            ) : <p className="px-4 py-5 text-muted">{view.games ? 'Your games stop here or go beyond the opening.' : 'None of these games reached this position.'}</p>}
            {view.moves.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-sm text-muted"><ResultLegend /></div>}
            {view.found.length > 0 && (
              <section className="border-t border-line px-2 py-3">
                <h2 className="px-2 text-base">{view.games === 1 ? 'The game' : `${view.games} games`} <span className="font-sans text-sm font-normal text-muted">{resultText(view)}</span></h2>
                <ul className="mt-1">
                  {view.found.slice(0, limit).map(({ game: g, ply, outcome }) => (
                    <li key={g.id}>
                      <button type="button" onClick={() => openGameAt(g.id, ply)} className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-raised">
                        <i className="size-3 shrink-0 rounded-[3px]" style={{ background: outcome === 'unknown' ? 'var(--raised)' : `var(--${outcome})` }} />
                        <span className="flex-1 truncate">{g.white.name} <span className="text-muted">against</span> {g.black.name}</span>
                        <span className="shrink-0 text-sm text-muted">{[describeTimeControl(g.timeControl), g.date].filter(Boolean).join(', ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {view.found.length > limit && <button type="button" className="btn btn-quiet ml-1 text-sm" onClick={() => setLimit((n) => n + 100)}>Show more</button>}
              </section>
            )}
          </>
        )}
      </div>
      <div className="flex border-t border-line bg-panel flat:sticky flat:bottom-0 flat:z-10" role="group" aria-label="Move through the line">
        {([['first', 'Start', 0, s.at === 0], ['prev', 'Previous move', s.at - 1, s.at === 0], ['next', 'Next move', s.at + 1, s.at === s.line.length]] as const).map(([icon, label, to, off]) => (
          <button key={icon} type="button" className="btn btn-quiet h-12 flex-1 px-0!" aria-label={label} title={label} disabled={off} onClick={() => s.goto(to)}><Icon name={icon} size={24} /></button>
        ))}
        <button type="button" className="btn btn-quiet h-12 flex-1 px-0!" aria-label="Flip board" title="Flip board" onClick={s.flip}><Icon name="flip" size={24} /></button>
        <button type="button" className="btn btn-quiet h-12 flex-1 px-0!" aria-label="Open in analysis" title="Open in analysis" onClick={() => openAnalysis(START_FEN, s.orientation, s.line.slice(0, s.at).map((m) => m.uci))}><Icon name="board" size={22} /></button>
      </div>
    </BoardLayout>
  );
}

function MoveRow({ m, total, onHover }: { m: ExplorerMove; total: number; onHover: (uci: string | null) => void }) {
  const play = useExplorer((s) => s.play);
  return (
    <tr className="cursor-pointer border-t border-line hover:bg-raised" onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(m.uci)} onClick={() => play(m.uci)}>
      <th scope="row" className="py-2 pl-4 text-left font-semibold">
        <button type="button" className="flex items-center gap-1.5" onFocus={() => onHover(m.uci)} onBlur={() => onHover(null)}>
          <San san={m.san} />{m.label && <span title={`${LABELS[m.label].name} in your latest review`}><LabelIcon id={m.label} size={16} /></span>}
        </button>
      </th>
      <td className="num pl-2 text-right" title={`${Math.round((m.games / total) * 100)}% of the time`}>{m.games}</td>
      <td className="px-3"><ResultBar t={m} /></td>
      <td className="num pr-4 text-right font-semibold">{pct(scoreOf(m))}</td>
    </tr>
  );
}

/** The moves so far. Each one can be gone back to. */
function Line() {
  const { line, at, goto } = useExplorer();
  if (!line.length) return null;
  return (
    <ol className="flex flex-wrap items-center gap-x-0.5 border-b border-line px-3 py-2" aria-label="Line">
      {line.map((m, i) => (
        <li key={i} className="flex items-center">
          {i % 2 === 0 && <span className="num pl-1 text-sm text-faint">{i / 2 + 1}.</span>}
          <button type="button" aria-current={i + 1 === at ? 'step' : undefined} onClick={() => goto(i + 1)} className={`rounded px-1 py-0.5 font-semibold hover:bg-raised aria-[current=step]:bg-solid aria-[current=step]:text-on-solid ${i >= at ? 'text-faint' : ''}`}><San san={m.san} size={15} /></button>
        </li>
      ))}
    </ol>
  );
}
