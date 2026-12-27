import { useMemo, useState, type ReactNode } from 'react';
import { dailyResults, dailyStreak, dateOf, dayNumber } from '@/core/puzzles/daily';
import { missed, themeResults, type ThemeResult } from '@/core/puzzles/log';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { slugOf } from '@/core/puzzles/slug';
import { GROUPS, themesIn, THEMES, type GroupId, type ThemeInfo } from '@/core/puzzles/themes';
import { plural } from '@/core/plural';
import { bestOf } from '@/store/drill';
import { useFeats } from '@/store/feats';
import { usePractice } from '@/store/practice';
import { navigate } from '@/store/route';
import { startMissed } from '@/store/run';
import { useTraining } from '@/store/training';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { ART } from './art';
import { startDaily, useDaily } from './DailyPage';
import { endingsDone, ENDING_COUNT } from './EndgamePages';
import { LevelTag } from './LevelTag';
import { useOpeningPictures } from './OpeningPages';
import { firstPosition, OutcomeMark, solverSide } from './PuzzleCard';
import { solvedByType, useProblemIndex } from './ProblemPages';
import { RatedCard } from './RatedCard';
import { readPicture, Tile } from './ThemeTile';

/** Tiles shown of a group before asking for all. Phones show half of them. */
const FEW = 8;
const total = (counts: readonly number[] | undefined): number => counts?.reduce((a, b) => a + b, 0) ?? 0;
export const countText = (n: number): string => `${n.toLocaleString('en')} puzzles`;

export function Hub({ index }: { index: PuzzleIndex | null }) {
  const log = usePractice((s) => s.log);
  const own = usePractice((s) => s.rating.value);
  const results = useMemo(() => themeResults(log, own), [log, own]);
  const [search, setSearch] = useState('');
  const words = search.trim().toLowerCase();
  const found = useMemo(() => (words ? THEMES.filter((t) => `${t.name} ${t.what} ${GROUPS[t.group].name}`.toLowerCase().includes(words)) : []), [words]);
  const foundOpenings = useMemo(() => (words && index ? index.openings.filter((o) => o.toLowerCase().includes(words)) : []), [words, index]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 md:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-3xl md:text-4xl">Puzzles</h1>
        {index && <p className="num text-muted">{index.total.toLocaleString('en')} puzzles, each with its difficulty</p>}
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-[1.45fr_1fr]">
        <RatedCard />
        <Today index={index} />
      </div>
      <Drills />
      <MoreKinds />
      <section className="mt-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">Practise one thing</h2>
          <label className="relative max-sm:w-full"><span className="sr-only">Search themes and openings</span><Icon name="search" size={18} className="pointer-events-none absolute top-3 left-3 text-muted" />
            <input type="search" className="field pl-9! sm:w-72" placeholder="Fork, smothered mate, Sicilian" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        </div>
        {words ? (
          <>
            <Themes themes={found} index={index} results={results} />
            <OpeningTiles names={foundOpenings.slice(0, 12)} index={index} />
            {!found.length && !foundOpenings.length && <p className="py-8 text-muted">Nothing is called “{search.trim()}”. Try a shorter word.</p>}
          </>
        ) : (
          <>
            {(['goal', 'motif', 'mate', 'phase', 'endgame', 'special'] as GroupId[]).map((g) => <Group key={g} group={g} index={index} results={results} />)}
            <OpeningsRow index={index} />
            <Group group="source" index={index} results={results} />
          </>
        )}
      </section>
    </div>
  );
}

const Themes = ({ themes, index, results, short }: { themes: readonly ThemeInfo[]; index: PuzzleIndex | null; results: Map<string, ThemeResult>; short?: boolean }) => (
  <div className={`mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 ${short ? 'max-sm:[&>*:nth-child(n+5)]:hidden' : ''}`}>
    {themes.map((t) => {
      const picture = readPicture(index?.pictures?.[t.id]);
      return <Tile key={t.id} name={t.name} fen={picture?.fen} side={picture?.side} count={index ? countText(total(index.themes[t.id])) : ''} result={results.get(t.id)} to={`theme-${t.id}`} />;
    })}
  </div>
);

function Group({ group, index, results }: { group: GroupId; index: PuzzleIndex | null; results: Map<string, ThemeResult> }) {
  const [all, setAll] = useState(false);
  const themes = themesIn(group);
  const shown = all || themes.length <= FEW + 2 ? themes : themes.slice(0, FEW);
  const more = shown.length < themes.length;
  return (
    <section className="mt-6" aria-label={GROUPS[group].name}>
      <h3 className="text-xl">{GROUPS[group].name}</h3>
      <p className="text-muted">{GROUPS[group].text}</p>
      <Themes themes={shown} index={index} results={results} short={!all} />
      {!all && (more || themes.length > FEW / 2) && <button type="button" className={`btn mt-2.5 ${more ? '' : 'sm:hidden'}`} onClick={() => setAll(true)}>All {themes.length}<Icon name="down" size={16} /></button>}
    </section>
  );
}

function OpeningTiles({ names, index }: { names: readonly string[]; index: PuzzleIndex | null }) {
  const pictures = useOpeningPictures();
  if (!names.length || !index) return null;
  return (
    <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {names.map((n) => <Tile key={n} name={n} fen={pictures(n) ?? undefined} count={countText(total(index.byOpening[index.openings.indexOf(n)]))} to={`opening-${slugOf(n)}`} />)}
    </div>
  );
}

function OpeningsRow({ index }: { index: PuzzleIndex | null }) {
  const popular = useMemo(() => (index ? index.openings.map((name, i) => ({ name, n: total(index.byOpening[i]) })).sort((a, b) => b.n - a.n).slice(0, FEW).map((x) => x.name) : []), [index]);
  return (
    <section className="mt-6" aria-label="By opening">
      <h3 className="text-xl">By opening</h3>
      <p className="text-muted">Tactics from the positions you get in your own games.</p>
      <OpeningTiles names={popular} index={index} />
      {index && <button type="button" className="btn mt-2.5" onClick={() => navigate({ screen: 'puzzles', id: 'openings' })}>All {index.openings.length} openings<Icon name="next" size={14} /></button>}
    </section>
  );
}

/** The puzzle of the day, with the row of days solved. */
function Today({ index }: { index: PuzzleIndex | null }) {
  const day = dayNumber(Date.now());
  const puzzle = useDaily(index, day);
  const log = usePractice((s) => s.log);
  const results = useMemo(() => dailyResults(log), [log]);
  const streak = dailyStreak(results, day);
  const done = results.get(day);
  return (
    <section className="panel flex flex-col p-4 sm:p-5" aria-label="Puzzle of the day">
      <div className="flex items-center gap-3">
        <NavArt svg={ART.daily} size={34} />
        <div className="flex-1"><h2 className="text-xl leading-tight">Puzzle of the day</h2><p className="text-sm text-muted">{new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(dateOf(day))}</p></div>
        {streak > 0 && <p className="num text-right leading-tight"><strong className="text-xl">{streak}</strong><span className="block text-sm text-muted">{streak === 1 ? 'day' : 'days'} in a row</span></p>}
      </div>
      <button type="button" className="group mt-3 flex flex-1 items-center gap-4 rounded-lg text-left hover:bg-raised" disabled={!puzzle} onClick={() => puzzle && startDaily(puzzle, day, { screen: 'puzzles' })}>
        <span className="relative shrink-0">{puzzle ? <MiniBoard fen={firstPosition(puzzle)} orientation={solverSide(puzzle)} size={168} className="max-sm:h-36! max-sm:w-36!" /> : <span className="block size-[168px] rounded bg-raised max-sm:size-36" />}
          {done && <span className="absolute -top-2 -right-2"><OutcomeMark result={done.result} size={30} /></span>}</span>
        {puzzle && <span className="grid gap-1.5"><span className="text-lg font-bold">{solverSide(puzzle) === 'w' ? 'White' : 'Black'} to move</span><LevelTag rating={puzzle.rating} spread={puzzle.spread} className="flex-wrap whitespace-normal!" /><span className="text-sm text-muted">{done ? 'Done for today' : 'One for everyone, new every day'}</span></span>}
      </button>
      <button type="button" className="btn mt-3" onClick={() => navigate({ screen: 'puzzles', id: 'daily' })}><Icon name="games" size={17} />All days</button>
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

const Mode = ({ art, name, text, onClick, disabled }: { art: string; name: string; text: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" className="panel flex items-center gap-3 p-3 text-left hover:bg-raised disabled:opacity-55 sm:p-3.5" disabled={disabled} onClick={onClick}>
    <NavArt svg={art} size={42} /><span><span className="block text-[1.08rem] leading-tight font-bold">{name}</span><span className="num mt-0.5 block text-sm leading-snug text-muted">{text}</span></span>
  </button>
);

function Drills() {
  const { runs, log, mixes } = usePractice();
  const own = useTraining((s) => s.puzzles);
  const wrong = useMemo(() => missed(log).length, [log]);
  const to = (id: string) => () => navigate({ screen: 'puzzles', id });
  const best = (n: number) => (n ? `Best ${n}` : null);
  const mistakes = own.filter((p) => p.kind === 'mistake').length;
  const traps = own.length - mistakes;
  return (
    <section className="mt-7" aria-label="More ways to train">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Mode art={ART.sprint} name="Sprint" text={best(bestOf(runs, 'sprint', 180)) ?? 'Beat the clock'} onClick={to('sprint')} />
        <Mode art={ART.survival} name="Survival" text={best(bestOf(runs, 'survival', 0)) ?? 'Three mistakes and out'} onClick={to('survival')} />
        <Mode art={ART.battle} name="Battle" text="Race a bot or a friend" onClick={to('battle')} />
        <Mode art={ART.mix} name="My mixes" text={mixes.length ? plural(mixes.length, 'mix', 'mixes') : 'Put a set together'} onClick={to('mixes')} />
        <Mode art={ART.mistakes} name="My mistakes" text={mistakes ? `${plural(mistakes, 'position')} from your games` : 'From your own games'} onClick={() => navigate({ screen: 'train' })} />
        <Mode art={ART.trap} name="Spot the trap" text={traps ? `${plural(traps, 'trap')} set for you` : 'Answer without falling in'} onClick={() => navigate({ screen: 'train' })} />
        <Mode art={ART.missed} name="Second try" text={wrong ? `${plural(wrong, 'puzzle')} to solve again` : 'Nothing missed'} disabled={!wrong} onClick={() => startMissed()} />
        <Mode art={ART.history} name="My results" text={log.length ? `${plural(log.length, 'puzzle')} tried` : 'Rating, themes, history'} onClick={to('history')} />
      </div>
    </section>
  );
}
