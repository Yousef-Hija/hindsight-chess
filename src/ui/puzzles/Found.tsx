/** What the search of the puzzle page found: themes, drills, endings, composed problems and openings. */
import { useMemo, type ReactNode } from 'react';
import type { ThemeResult } from '@/core/puzzles/log';
import { DRILL_ENTRIES, ENDING_ENTRIES, find, openingEntries, PROBLEM_ENTRIES, THEME_ENTRIES } from '@/core/puzzles/search';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { useFeats } from '@/store/feats';
import { navigate } from '@/store/route';
import { Icon } from '@/ui/common/Icon';
import { DrillTiles } from './Drills';
import { EndingCard } from './EndgamePages';
import { OpeningTiles } from './OpeningPages';
import { KindCard, solvedByType, useProblemIndex } from './ProblemPages';
import { ThemeTiles } from './ThemeTile';

/** Endings and openings shown before the button that leads to all of them. */
const ENDINGS = 9;
const OPENINGS = 12;

function Part({ name, more, children }: { name: string; more?: { text: string; to: string } | false; children: ReactNode }) {
  return (
    <section className="mt-6" aria-label={name}>
      <h2 className="text-xl">{name}</h2>
      {children}
      {more && <button type="button" className="btn mt-2.5" onClick={() => navigate({ screen: 'puzzles', id: more.to })}>{more.text}<Icon name="next" size={14} /></button>}
    </section>
  );
}

export function Found({ query, index, results, onRated }: { query: string; index: PuzzleIndex | null; results: Map<string, ThemeResult>; onRated: () => void }) {
  const feats = useFeats((s) => s.feats);
  const solved = useMemo(() => solvedByType(feats), [feats]);
  const { value: problems } = useProblemIndex();
  const entries = useMemo(() => openingEntries(index?.openings ?? []), [index]);
  const themes = useMemo(() => find(THEME_ENTRIES, query), [query]);
  const drills = useMemo(() => find(DRILL_ENTRIES, query), [query]);
  const endings = useMemo(() => find(ENDING_ENTRIES, query), [query]);
  const kinds = useMemo(() => find(PROBLEM_ENTRIES, query), [query]);
  const openings = useMemo(() => find(entries, query), [entries, query]);
  const n = themes.length + drills.length + endings.length + kinds.length + openings.length;
  return (
    <>
      <p role="status" className={n ? 'sr-only' : 'py-8 text-muted'}>{n ? `${n} found` : `Nothing here is called “${query}”. Try a shorter word.`}</p>
      {themes.length > 0 && <Part name="Themes"><ThemeTiles themes={themes} index={index} results={results} /></Part>}
      {drills.length > 0 && <Part name="Ways to train"><div className="mt-3"><DrillTiles ids={drills} onRated={onRated} /></div></Part>}
      {kinds.length > 0 && <Part name="Chess problems"><div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{kinds.map((id) => <KindCard key={id} id={id} index={problems} done={solved.get(id) ?? 0} />)}</div></Part>}
      {endings.length > 0 && (
        <Part name="Endings to play out" more={endings.length > ENDINGS && { text: 'All endings', to: 'endgames' }}>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{endings.slice(0, ENDINGS).map((id) => <EndingCard key={id} id={id} feats={feats} />)}</div>
        </Part>
      )}
      {openings.length > 0 && <Part name="Openings" more={openings.length > OPENINGS && { text: 'All openings', to: 'openings' }}><OpeningTiles names={openings.slice(0, OPENINGS)} index={index} /></Part>}
    </>
  );
}
