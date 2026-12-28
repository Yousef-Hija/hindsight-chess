import { useCallback, useEffect, useMemo, useState } from 'react';
import type { OpeningBook } from '@/core/openings/book';
import { median, type Solve, type ThemeResult } from '@/core/puzzles/log';
import { performance } from '@/core/puzzles/rating';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { find, openingEntries } from '@/core/puzzles/search';
import { slugOf } from '@/core/puzzles/slug';
import { usePractice } from '@/store/practice';
import { redirect } from '@/store/route';
import { Empty } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { openingBook } from '@/workers/services';
import { BackTo, SetPage } from './SetPage';
import { countText, Tile } from './ThemeTile';

/** Bands of the counts per opening. */
export const OPENING_BAND = 400;

/** Looks up the position that an opening is known by. Null until the book is read. */
export function useOpeningPictures(): (name: string) => string | null {
  const [book, setBook] = useState<OpeningBook | null>(null);
  useEffect(() => { let live = true; openingBook().then((b) => live && setBook(b)).catch(() => { /* tiles without a picture */ }); return () => { live = false; }; }, []);
  return useCallback((name) => book?.positionOf(name)?.split(' ')[0] ?? null, [book]);
}

export function OpeningTiles({ names, index }: { names: readonly string[]; index: PuzzleIndex | null }) {
  const pictures = useOpeningPictures();
  if (!names.length || !index) return null;
  return (
    <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {names.map((n) => <Tile key={n} name={n} fen={pictures(n) ?? undefined} count={countText(index.byOpening[index.openings.indexOf(n)])} to={`opening-${slugOf(n)}`} />)}
    </div>
  );
}

const resultFor = (log: readonly Solve[], opening: string, own: number): ThemeResult | undefined => {
  const mine = log.filter((s) => s.opening === opening).slice(-60);
  if (!mine.length) return undefined;
  return { theme: opening, n: mine.length, solved: mine.filter((s) => s.result === 'good').length, level: performance(mine.map((s) => ({ rating: s.rating, score: s.result === 'good' ? 1 : 0 })), own), ms: median(mine.map((s) => s.ms)) };
};

export function OpeningsPage({ index }: { index: PuzzleIndex }) {
  const [search, setSearch] = useState('');
  const log = usePractice((s) => s.log);
  const own = usePractice((s) => s.rating.value);
  const pictures = useOpeningPictures();
  const list = useMemo(() => index.openings.map((name, i) => ({ name, n: index.byOpening[i].reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n), [index]);
  const entries = useMemo(() => openingEntries(list.map((o) => o.name)), [list]);
  const names = useMemo(() => (search.trim() ? new Set(find(entries, search)) : null), [entries, search]);
  const shown = names ? list.filter((o) => names.has(o.name)) : list;
  return (
    <div className="mx-auto max-w-6xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl md:text-4xl">Puzzles by opening</h1><p className="mt-1 text-muted">Pick what you play, and learn its typical tactics.</p></div>
        <label className="relative max-sm:w-full"><span className="sr-only">Search openings</span><Icon name="search" size={18} className="pointer-events-none absolute top-3 left-3 text-muted" />
          <input type="search" className="field pl-9! sm:w-64" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </div>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((o) => <Tile key={o.name} name={o.name} fen={pictures(o.name) ?? undefined} count={`${o.n.toLocaleString('en')} puzzles`} result={resultFor(log, o.name, own)} to={`opening-${slugOf(o.name)}`} />)}
      </div>
      {!shown.length && <p className="py-8 text-muted">No opening is called “{search.trim()}”.</p>}
    </div>
  );
}

export function OpeningPage({ index, slug }: { index: PuzzleIndex; slug: string }) {
  const at = index.openings.findIndex((o) => slugOf(o) === slug);
  const name = index.openings[at];
  const log = usePractice((s) => s.log);
  const own = usePractice((s) => s.rating.value);
  const pictures = useOpeningPictures();
  const result = useMemo(() => (name ? resultFor(log, name, own) : undefined), [log, name, own]);
  if (!name) return <Empty main title="There is no such opening here" action={<button type="button" className="btn btn-solid" onClick={() => redirect({ screen: 'puzzles', id: 'openings' })}>All openings</button>}>It may have another name.</Empty>;
  const fen = pictures(name);
  return (
    <SetPage key={name} title={name} picture={fen ? { fen, lastMove: null, side: 'w' } : null} opening={name} counts={index.byOpening[at]} width={OPENING_BAND} result={result} here={{ screen: 'puzzles', id: `opening-${slug}` }}
      text={<p>Every position comes from a game with this opening. The same ideas return again and again, for both sides.</p>} />
  );
}
