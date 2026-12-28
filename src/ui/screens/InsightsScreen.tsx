/** Statistics about the reader's games and puzzles, on several pages with one row of filters. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { OpeningBook } from '@/core/openings/book';
import { originOf, type Origin } from '@/core/stats/brief';
import { comesFrom, pickGames, SPEED_ORDER, type CareerFilter } from '@/core/stats/career';
import { SPEED_NAMES } from '@/core/stats/findings';
import { myGames } from '@/core/stats/insights';
import { ORIGIN_NAMES } from '@/core/stats/say';
import type { ColorChar, SpeedClass } from '@/core/types';
import { useCareer } from '@/store/career';
import { refreshDerived } from '@/store/derived';
import { useInsights } from '@/store/insights';
import { useLibrary } from '@/store/library';
import { usePlan, usePlanData } from '@/store/plan';
import { useProfile } from '@/store/profile';
import { navigate, useRoute } from '@/store/route';
import { useTraining } from '@/store/training';
import { Empty } from '@/ui/common/bits';
import { MovesPage } from '@/ui/insights/MovesPage';
import { OpeningsPage } from '@/ui/insights/OpeningsPage';
import { Overview } from '@/ui/insights/Overview';
import { PuzzlesPage } from '@/ui/insights/PuzzlesPage';
import { RatingPage } from '@/ui/insights/RatingPage';
import { ResultsPage } from '@/ui/insights/ResultsPage';
import { StylePage } from '@/ui/insights/StylePage';
import { TimePage } from '@/ui/insights/TimePage';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { WhoAreYou } from '@/ui/library/WhoAreYou';
import { LinkStrip } from '@/ui/profile/LinkStrip';
import { openingBook } from '@/workers/services';

const PERIODS: [string, string][] = [['', 'All time'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']];
const PAGES = [['', 'Overview'], ['rating', 'Rating'], ['results', 'Results'], ['openings', 'Openings'], ['time', 'Time'], ['style', 'Play style'], ['moves', 'Moves'], ['puzzles', 'Puzzles']] as const;
type Page = (typeof PAGES)[number][0];
const isPage = (id: string): id is Page => PAGES.some(([p]) => p === id);

export default function InsightsScreen() {
  const id = useRoute((r) => r.id) ?? '';
  const page: Page = isPage(id) ? id : '';
  const chosen = useInsights((s) => s.filter);
  const career = useCareer();
  const library = useLibrary((s) => s.games);
  const linked = useProfile((s) => s.link !== null);
  const data = usePlanData();
  const [book, setBook] = useState<OpeningBook | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    void refreshDerived();
    void openingBook().then(setBook, () => {});
    void Promise.all([useTraining.getState().load(), usePlan.getState().load()]);
  }, []);
  // Somebody who has only played the engine sees those games.
  const filter = useMemo<CareerFilter>(() => (chosen.from === 'people' && career.list.every((b) => b.from === 'here') ? { ...chosen, from: 'any' } : chosen), [chosen, career.list]);
  const list = useMemo(() => pickGames(career.list, filter, now), [career.list, filter, now]);
  const mine = useMemo(() => myGames(library, filter, now).filter((g) => comesFrom(originOf(g.game), filter.from)), [library, filter, now]);
  if (!career.ready) return <p className="p-8 text-muted">Loading your games</p>;
  const known = career.list.length > 0;
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 md:py-8">
      <h1 className="text-3xl md:text-4xl">Insights</h1>
      {(known || page === 'puzzles') && <Tabs page={page} />}
      {known && page !== 'puzzles' && <Filters origins={[...new Set(career.list.map((b) => b.from))]} speeds={SPEED_ORDER.filter((s) => career.list.some((b) => b.speed === s))} />}
      <LinkStrip className="mt-3" invite={known ? !page : page !== 'puzzles'} />
      <QueueStrip className="mt-3" />
      {page !== 'puzzles' && <WhoAreYou className="mt-3" />}
      <div className="mt-4">
        {page === 'puzzles' ? <PuzzlesPage />
          : !known ? (
            <Empty title="Nothing to show yet" action={<><button type="button" className="btn btn-lg" onClick={() => navigate({ screen: 'import' })}>Add games by hand</button><button type="button" className="btn btn-lg" onClick={() => navigate({ screen: 'insights', id: 'puzzles' })}>Only my puzzles</button></>}>
              {linked ? 'As soon as your games are here, this page shows how you play.' : 'Link your account above, or add games of your own. This page then shows how you play.'}
            </Empty>
          )
            : page === 'moves' && (mine.length > 0 || !library.length) ? <MovesPage list={mine} filter={filter} />
              : page === 'moves' || !list.length ? <p className="py-14 text-center text-muted">No games{page === 'moves' ? ' in your library' : ''} match these filters.</p>
                : page === 'rating' ? <RatingPage list={list} now={now} />
                  : page === 'results' ? <ResultsPage list={list} />
                    : page === 'openings' ? <OpeningsPage list={list} book={book} color={filter.color} />
                      : page === 'time' ? <TimePage list={list} />
                        : page === 'style' ? <StylePage list={list} />
                          : <Overview list={list} reviewed={mine} data={data} now={now} filter={filter} />}
      </div>
    </div>
  );
}

/** One row that scrolls sideways where it doesn't fit. */
function Tabs({ page }: { page: Page }) {
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (open && row.current) row.current.scrollLeft = open.offsetLeft - (row.current.clientWidth - open.offsetWidth) / 2;
  }, [page]);
  return (
    <nav ref={row} aria-label="Statistics" className="relative mt-3 -mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
      {PAGES.map(([p, name]) => <button key={p} type="button" className="chip shrink-0 aria-[current]:bg-chosen aria-[current]:shadow-[inset_0_0_0_2px_var(--accent)]" aria-current={p === page ? 'page' : undefined} onClick={() => navigate({ screen: 'insights', ...(p ? { id: p } : {}) })}>{name}</button>)}
    </nav>
  );
}

function Filters({ origins, speeds }: { origins: readonly Origin[]; speeds: readonly SpeedClass[] }) {
  const { filter, set } = useInsights();
  const select = 'field w-auto! min-w-0 min-h-10! py-1! text-[15px]! max-sm:flex-auto max-sm:px-2!';
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <select id="period" className={select} aria-label="Period" value={filter.days ?? ''} onChange={(e) => set({ days: e.target.value ? Number(e.target.value) : null })}>
        {PERIODS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
      <select id="insight-speed" className={select} aria-label="Time control" value={filter.speed} onChange={(e) => set({ speed: e.target.value as SpeedClass | 'any' })}>
        <option value="any">Any speed</option>
        {speeds.map((s) => <option key={s} value={s}>{SPEED_NAMES[s]}</option>)}
      </select>
      <select id="insight-color" className={select} aria-label="Colour" value={filter.color} onChange={(e) => set({ color: e.target.value as ColorChar | 'any' })}>
        <option value="any">Any colour</option><option value="w">As White</option><option value="b">As Black</option>
      </select>
      {origins.length > 1 && (
        <select id="insight-from" className={select} aria-label="Where" value={filter.from} onChange={(e) => set({ from: e.target.value as CareerFilter['from'] })}>
          {origins.includes('here') ? <><option value="people">Against people</option><option value="any">All games</option></> : <option value="people">All games</option>}
          {origins.map((o) => <option key={o} value={o}>{ORIGIN_NAMES[o]}</option>)}
        </select>
      )}
    </div>
  );
}
