import { useMemo, useState } from 'react';
import type { OpeningBook } from '@/core/openings/book';
import { percent, plural } from '@/core/plural';
import { slugOf } from '@/core/puzzles/slug';
import type { Brief } from '@/core/stats/brief';
import { edgeOf, familyIn, firstMoves, NO_NAME, openingLines, rowsBy, type Row } from '@/core/stats/career';
import { familyLine } from '@/core/stats/explorer';
import { firstMoveFinding, openingLineFinding, signed } from '@/core/stats/say';
import type { ColorChar } from '@/core/types';
import { useExplorer } from '@/store/explorer';
import { useLibrary } from '@/store/library';
import { navigate, visit } from '@/store/route';
import { ChartCard } from '@/ui/charts/ChartCard';
import { ResultBar, ResultLegend, resultText } from '@/ui/charts/ResultBar';
import { ScoreCard } from '@/ui/charts/ScoreRows';
import { Icon } from '@/ui/common/Icon';
import { useShelfIndex } from '@/ui/puzzles/useIndex';
import { Cards, GameList } from './parts';

const FEW = 10;
const GRID = 'grid grid-cols-[1fr_3rem_3.25rem] items-center gap-3 px-1.5 sm:grid-cols-[minmax(0,1.3fr)_3rem_minmax(0,1fr)_3.25rem_4.75rem]';
const edgeText = (r: Row): string => (r.expected === null ? '' : signed(Math.round(100 * edgeOf(r))));

export function OpeningsPage({ list, book, color }: { list: readonly Brief[]; book: OpeningBook | null; color: ColorChar | 'any' }) {
  const [picked, setPicked] = useState<ColorChar>('w');
  const side = color === 'any' ? picked : color;
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => openingLines(list, side), [list, side]);
  const first = useMemo(() => firstMoves(list, side), [list, side]);
  const shown = all ? rows : rows.slice(0, FEW);
  const name = side === 'w' ? 'White' : 'Black';
  return (
    <>
      {color === 'any' && (
        <div className="mt-1 flex gap-1.5" role="group" aria-label="Side">
          {(['w', 'b'] as const).map((c) => <button key={c} type="button" className="chip" aria-pressed={side === c} onClick={() => { setPicked(c); setOpen(null); }}>With {c === 'w' ? 'White' : 'Black'}</button>)}
        </div>
      )}
      <Cards>
        <ScoreCard className="lg:col-span-2" title={side === 'w' ? 'Your first move' : 'Your answer to the first move'} finding={firstMoveFinding(first, side)} first="Moves" labelWidth="8.5rem"
          rows={first.slice(0, 8).map((r) => ({ key: r.key, label: `1. ${r.key}`, score: r }))} />
        <ChartCard className="lg:col-span-2" title={`Openings with ${name}`} finding={openingLineFinding(rows, side)} legend={<ResultLegend />}
          table={{ head: ['Opening', 'Games', 'Won', 'Drew', 'Lost', 'Score', 'Against the ratings'], rows: rows.map((r) => [r.key, r.games, r.win, r.draw, r.loss, percent(r.share), edgeText(r)]) }}>
          {!rows.length ? <p className="text-muted">No games with {name}.</p> : (
            <>
              <div className={`${GRID} pb-1 text-sm text-muted`} aria-hidden="true"><span>Opening</span><span className="text-right">Games</span><span className="max-sm:hidden" /><span className="text-right">Score</span><span className="text-right max-sm:hidden" title="Points in 100 games above or below what the ratings promise">vs ratings</span></div>
              <ul>
                {shown.map((r) => (
                  <li key={r.key} className="border-t border-line">
                    <button type="button" aria-expanded={open === r.key} className={`${GRID} w-full py-2 text-left hover:bg-raised`} onClick={() => setOpen(open === r.key ? null : r.key)}>
                      <span className="flex items-center gap-1.5 font-semibold"><Icon name={open === r.key ? 'down' : 'next'} size={13} className="text-muted" /><span className="truncate">{r.key}</span></span>
                      <span className="num text-right">{r.games}<span className="sr-only"> games, {resultText(r)}</span></span>
                      <ResultBar t={r} className="max-sm:order-last max-sm:col-span-3" />
                      <span className="num text-right font-semibold">{percent(r.share)}</span>
                      <span className="num text-right text-muted max-sm:hidden">{edgeText(r)}</span>
                    </button>
                    {open === r.key && <Details family={r.key} side={side} list={list} book={book} />}
                  </li>
                ))}
              </ul>
              {rows.length > FEW && <button type="button" className="btn btn-quiet mt-1 text-sm" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
            </>
          )}
        </ChartCard>
      </Cards>
    </>
  );
}

/** One opening: its variations, the latest games, and ways to get better at it. */
function Details({ family, side, list, book }: { family: string; side: ColorChar; list: readonly Brief[]; book: OpeningBook | null }) {
  const library = useLibrary((s) => s.games);
  const { index } = useShelfIndex();
  const games = useMemo(() => list.filter((b) => b.side === side && familyIn(b) === family), [list, side, family]);
  const lines = useMemo(() => rowsBy(games, (b) => (b.opening.includes(':') ? b.opening.slice(b.opening.indexOf(':') + 1).trim() : null)).slice(0, 5), [games]);
  const line = useMemo(() => {
    if (!book || family === NO_NAME) return null;
    const ids = new Set(games.map((b) => b.id));
    for (const g of library) if (ids.has(g.id)) { const ucis = familyLine(g, book, family); if (ucis.length) return ucis; }
    return null;
  }, [book, family, games, library]);
  const puzzles = index?.openings.includes(family);
  return (
    <div className="mb-2 grid gap-x-8 gap-y-4 rounded-lg bg-raised p-3.5 md:grid-cols-2">
      <div>
        <h3 className="font-sans text-sm font-semibold text-muted">Variations</h3>
        {lines.length ? (
          <ul className="mt-1.5 grid gap-2">
            {lines.map((l) => <li key={l.key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3"><span className="truncate">{l.key}</span><span className="num text-sm text-muted">{plural(l.games, 'game')}, {percent(l.share)}</span><ResultBar t={l} className="col-span-2 mt-0.5 h-2!" /></li>)}
          </ul>
        ) : <p className="mt-1 text-muted">Only the main line so far.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {puzzles && <button type="button" className="btn" onClick={() => visit({ screen: 'puzzles', id: `opening-${slugOf(family)}` })}>Puzzles from it</button>}
          {line && <button type="button" className="btn" onClick={() => { useExplorer.getState().open(line, side); navigate({ screen: 'openings' }); }}>Explore it</button>}
        </div>
      </div>
      <div>
        <h3 className="font-sans text-sm font-semibold text-muted">Latest games</h3>
        <GameList games={games.slice(-4).reverse()} note={(b) => plural(b.moves, 'move')} />
      </div>
    </div>
  );
}
