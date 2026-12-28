import { useMemo } from 'react';
import { dailyResults, dailyStreak, dateOf, dayNumber } from '@/core/puzzles/daily';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { usePractice } from '@/store/practice';
import { navigate, type Route } from '@/store/route';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { ART } from './art';
import { startDaily, useDaily } from './DailyPage';
import { LevelTag } from './LevelTag';
import { firstPosition, OutcomeMark, solverSide } from './PuzzleCard';

const DAY = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' });

/** The puzzle of the day, with the row of days solved. Afterwards it leads to `back`. */
export function DailyCard({ index, back }: { index: PuzzleIndex | null; back: Route }) {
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
        <div className="flex-1"><h2 className="text-xl leading-tight">Puzzle of the day</h2><p className="text-sm text-muted">{DAY.format(dateOf(day))}</p></div>
        {streak > 0 && <p className="num text-right leading-tight"><strong className="text-xl">{streak}</strong><span className="block text-sm text-muted">{streak === 1 ? 'day' : 'days'} in a row</span></p>}
      </div>
      <button type="button" className="group mt-3 flex flex-1 items-center gap-4 rounded-lg text-left hover:bg-raised" disabled={!puzzle} onClick={() => puzzle && startDaily(puzzle, day, back)}>
        <span className="relative shrink-0">{puzzle ? <MiniBoard fen={firstPosition(puzzle)} orientation={solverSide(puzzle)} size={168} className="max-sm:h-36! max-sm:w-36!" /> : <span className="block size-[168px] rounded bg-raised max-sm:size-36" />}
          {done && <span className="absolute -top-2 -right-2"><OutcomeMark result={done.result} size={30} /></span>}</span>
        {puzzle && <span className="grid gap-1.5"><span className="text-lg font-bold">{solverSide(puzzle) === 'w' ? 'White' : 'Black'} to move</span><LevelTag rating={puzzle.rating} spread={puzzle.spread} className="flex-wrap whitespace-normal!" /><span className="text-sm text-muted">{done ? 'Done for today' : 'One for everyone, new every day'}</span></span>}
      </button>
      <button type="button" className="btn mt-3" onClick={() => navigate({ screen: 'puzzles', id: 'daily' })}><Icon name="games" size={17} />All days</button>
    </section>
  );
}
