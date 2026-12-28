import { useMemo, useState } from 'react';
import { themeResults, type ThemeResult } from '@/core/puzzles/log';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { GROUPS, themesIn, type GroupId } from '@/core/puzzles/themes';
import { useFeats } from '@/store/feats';
import { usePractice } from '@/store/practice';
import { navigate } from '@/store/route';
import { NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { ART } from './art';
import { DailyCard } from './DailyCard';
import { DrillTiles } from './Drills';
import { endingsDone, ENDING_COUNT } from './EndgamePages';
import { Found } from './Found';
import { OpeningTiles } from './OpeningPages';
import { solvedByType, useProblemIndex } from './ProblemPages';
import { RatedCard } from './RatedCard';
import { ThemeTiles } from './ThemeTile';

/** Tiles shown of a group before asking for all. Phones show half of them. */
const FEW = 8;

export function Hub({ index }: { index: PuzzleIndex | null }) {
  const log = usePractice((s) => s.log);
  const own = usePractice((s) => s.rating.value);
  const results = useMemo(() => themeResults(log, own), [log, own]);
  const [search, setSearch] = useState('');
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-3xl md:text-4xl">Puzzles</h1>
          {/* A space while it loads, so that nothing jumps. */}
          <p className="num text-muted">{index ? `${index.total.toLocaleString('en')} puzzles, each with its difficulty` : '\u00a0'}</p>
        </div>
        <label className="relative max-sm:w-full"><span className="sr-only">Search puzzles</span><Icon name="search" size={18} className="pointer-events-none absolute top-3 left-3 text-muted" />
          <input type="search" className="field pl-9! sm:w-80" placeholder="Fork, helpmate, rook ending" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </div>
      {search.trim() ? <Found query={search.trim()} index={index} results={results} onRated={() => setSearch('')} /> : (
        <>
          <div className="mt-4 grid gap-3 lg:grid-cols-[1.45fr_1fr]">
            <RatedCard />
            <DailyCard index={index} back={{ screen: 'puzzles' }} />
          </div>
          <section className="mt-7" aria-label="More ways to train"><DrillTiles ids={['sprint', 'survival', 'battle', 'mixes', 'mistakes', 'traps', 'missed', 'history']} /></section>
          <MoreKinds />
          <section className="mt-9">
            <h2 className="text-2xl">Practise one thing</h2>
            {(['goal', 'motif', 'mate', 'phase', 'endgame', 'special'] as GroupId[]).map((g) => <Group key={g} group={g} index={index} results={results} />)}
            <OpeningsRow index={index} />
            <Group group="source" index={index} results={results} />
          </section>
        </>
      )}
    </div>
  );
}

function Group({ group, index, results }: { group: GroupId; index: PuzzleIndex | null; results: Map<string, ThemeResult> }) {
  const [all, setAll] = useState(false);
  const themes = themesIn(group);
  const shown = all || themes.length <= FEW + 2 ? themes : themes.slice(0, FEW);
  const more = shown.length < themes.length;
  return (
    <section className="mt-6" aria-label={GROUPS[group].name}>
      <h3 className="text-xl">{GROUPS[group].name}</h3>
      <p className="text-muted">{GROUPS[group].text}</p>
      <ThemeTiles themes={shown} index={index} results={results} short={!all} />
      {!all && (more || themes.length > FEW / 2) && <button type="button" className={`btn mt-2.5 ${more ? '' : 'sm:hidden'}`} onClick={() => setAll(true)}>All {themes.length}<Icon name="down" size={16} /></button>}
    </section>
  );
}

function OpeningsRow({ index }: { index: PuzzleIndex | null }) {
  const popular = useMemo(() => (index ? index.openings.map((name, i) => ({ name, n: index.byOpening[i].reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n).slice(0, FEW).map((x) => x.name) : []), [index]);
  return (
    <section className="mt-6" aria-label="By opening">
      <h3 className="text-xl">By opening</h3>
      <p className="text-muted">Tactics from the positions you get in your own games.</p>
      <OpeningTiles names={popular} index={index} />
      {index && <button type="button" className="btn mt-2.5" onClick={() => navigate({ screen: 'puzzles', id: 'openings' })}>All {index.openings.length} openings<Icon name="next" size={14} /></button>}
    </section>
  );
}

/** Kinds of puzzles that don't come from games. */
function MoreKinds() {
  const feats = useFeats((s) => s.feats);
  const solved = useMemo(() => [...solvedByType(feats).values()].reduce((a, b) => a + b, 0), [feats]);
  const held = useMemo(() => endingsDone(feats), [feats]);
  const { value: index } = useProblemIndex();
  const kinds = [
    { id: 'endgames', art: ART.endgames, name: 'Endgames', text: 'Basic mates, theory and studies, played out against the best defence', count: held ? <><strong className="text-ink">{held}</strong> of {ENDING_COUNT} done</> : `${ENDING_COUNT} endings` },
    { id: 'problems', art: ART.problems, name: 'Chess problems', text: 'Mate in 2, 3 and more, helpmates, selfmates, proof games, fairy chess', count: solved ? <><strong className="text-ink">{solved.toLocaleString('en')}</strong> solved</> : index ? `${index.total.toLocaleString('en')} problems` : '' },
  ];
  return (
    <section className="mt-7 grid gap-2.5 lg:grid-cols-2" aria-label="Endgames and composed positions">
      {kinds.map((k) => (
        <button key={k.id} type="button" className="panel flex w-full items-center gap-4 p-3.5 text-left hover:bg-raised sm:p-4" onClick={() => navigate({ screen: 'puzzles', id: k.id })}>
          <NavArt svg={k.art} size={46} />
          <span className="flex-1"><span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-[1.15rem] leading-tight font-bold">{k.name}</span><span className="num text-sm text-muted">{k.count}</span></span><span className="mt-0.5 block text-muted">{k.text}</span></span>
          <Icon name="next" size={16} className="text-muted" />
        </button>
      ))}
    </section>
  );
}
