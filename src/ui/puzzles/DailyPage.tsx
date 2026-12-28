import { useEffect, useMemo, useState } from 'react';
import { dailyId, dailyResults, dailyStreak, dateOf, dayNumber } from '@/core/puzzles/daily';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { usePractice } from '@/store/practice';
import { navigate, type Route } from '@/store/route';
import { useRun } from '@/store/run';
import { shelf } from '@/workers/puzzles';
import { Board } from '@/ui/board/Board';
import { Icon } from '@/ui/common/Icon';
import { LevelTag } from './LevelTag';
import { firstPosition, OUTCOME, OutcomeMark, solverSide } from './PuzzleCard';
import { BackTo } from './SetPage';

/** Months to go back. */
const MONTHS = 12;
const HERE: Route = { screen: 'puzzles', id: 'daily' };
const FULL = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const MONTH = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });

/** The puzzle of a day, once it is read. */
export function useDaily(index: PuzzleIndex | null, day: number): RatedPuzzle | null {
  const [found, setFound] = useState<{ day: number; puzzle: RatedPuzzle } | null>(null);
  useEffect(() => {
    if (!index?.days?.length) return;
    let live = true;
    const id = dailyId(index.days, day);
    shelf.read('daily').then((all) => { const puzzle = all.find((p) => p.id === id); if (live && puzzle) setFound({ day, puzzle }); }).catch(() => { /* the card stays empty */ });
    return () => { live = false; };
  }, [index, day]);
  return found?.day === day ? found.puzzle : null;
}

export const startDaily = (puzzle: RatedPuzzle, day: number, back: Route): void =>
  useRun.getState().start({ mode: 'daily', title: 'Puzzle of the day', back, puzzles: [puzzle], day });

/** Reads today's puzzle and starts it. When that doesn't work, the page of the daily puzzle is the place to go. */
export async function solveDaily(back: Route): Promise<void> {
  const day = dayNumber(Date.now());
  const puzzle = await shelf.index().then(async ({ days }) => days?.length ? (await shelf.read('daily')).find((p) => p.id === dailyId(days, day)) : undefined).catch(() => undefined);
  if (puzzle) startDaily(puzzle, day, back);
  else navigate(HERE);
}

export function DailyPage({ index }: { index: PuzzleIndex | null }) {
  const today = dayNumber(Date.now());
  const [day, setDay] = useState(today);
  const [back, setBack] = useState(0);
  const log = usePractice((s) => s.log);
  const results = useMemo(() => dailyResults(log), [log]);
  const puzzle = useDaily(index, day);
  const first = useMemo(() => { const d = dateOf(today); return new Date(d.getFullYear(), d.getMonth() - back, 1); }, [today, back]);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const done = results.get(day);
  const streak = dailyStreak(results, today);
  return (
    <div className="mx-auto max-w-4xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 text-3xl md:text-4xl">Puzzle of the day</h1>
      <p className="mt-1 text-muted">Mondays are easy, Sundays are hard. {streak > 1 ? `You have solved ${streak} days in a row.` : 'Solve it on its day to build a row.'}</p>
      <div className="mt-4 grid items-start gap-5 md:grid-cols-2">
        <section className="panel p-3 sm:p-4" aria-label={FULL.format(dateOf(day))}>
          <h2 className="mb-2 text-lg">{day === today ? 'Today' : FULL.format(dateOf(day))}</h2>
          {puzzle ? <Board fen={firstPosition(puzzle)} orientation={solverSide(puzzle)} still /> : <div className="aspect-square rounded bg-raised" />}
          {puzzle && <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="font-bold">{solverSide(puzzle) === 'w' ? 'White' : 'Black'} to move</span><LevelTag rating={puzzle.rating} spread={puzzle.spread} /></div>}
          <button type="button" className="btn btn-solid mt-3 w-full" disabled={!puzzle} onClick={() => puzzle && startDaily(puzzle, day, HERE)}>{done ? 'Solve again' : 'Solve'}</button>
        </section>
        <section className="panel p-3 sm:p-4" aria-label="Calendar">
          <div className="flex items-center justify-between">
            <button type="button" className="btn btn-icon" aria-label="Month before" disabled={back >= MONTHS} onClick={() => setBack((b) => b + 1)}><Icon name="prev" /></button>
            <h2 className="text-lg">{MONTH.format(first)}</h2>
            <button type="button" className="btn btn-icon" aria-label="Month after" disabled={back === 0} onClick={() => setBack((b) => b - 1)}><Icon name="next" /></button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="text-sm font-semibold text-muted">{d}</span>)}
            {Array.from({ length: offset }, (_, i) => <span key={`x${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const n = dayNumber(new Date(first.getFullYear(), first.getMonth(), i + 1).getTime());
              const r = results.get(n);
              return (
                <button key={n} type="button" className="choice relative grid aspect-square place-items-center text-[0.95rem] disabled:opacity-35" disabled={n > today} aria-pressed={n === day} aria-label={`${FULL.format(dateOf(n))}${r ? `: ${OUTCOME[r.result].name}` : ''}`} onClick={() => setDay(n)}>
                  <span className={`num ${n === today ? 'font-extrabold' : ''}`}>{i + 1}</span>
                  {r && <span className="absolute right-0.5 bottom-0.5"><OutcomeMark result={r.result} size={15} /></span>}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
