import { useMemo } from 'react';
import { ratingPoints } from '@/core/puzzles/log';
import type { Brief } from '@/core/stats/brief';
import { ratingAt, ratingLines, thinned, type RatingPoint } from '@/core/stats/career';
import { lineName, signed } from '@/core/stats/say';
import { useInsights } from '@/store/insights';
import { usePractice } from '@/store/practice';
import { navigate } from '@/store/route';
import { Spark } from '@/ui/charts/Spark';
import { ago } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';

const DAY = 86_400_000;
/** Days that the lines show, and days for the change. */
const SHOWN = 90;
const BACK = 30;
/** Ratings of a speed that wasn't played for this long say little about today. */
const STALE = 180;
const MOST = 3;

interface Line { id: string; name: string; color: string; value: number; all: RatingPoint[]; open: () => void }

/** The line of the last weeks, starting from where it stood before them. */
function recent(line: Pick<Line, 'all'>, now: number): RatingPoint[] {
  const from = now - SHOWN * DAY;
  const inside = line.all.filter((p) => p.at >= from);
  return thinned(inside.length === line.all.length ? inside : [{ at: from, value: ratingAt(line, from) }, ...inside], 'day');
}

/** The ratings that count now: the speeds played most, and puzzles. */
export function Ratings({ list, now }: { list: readonly Brief[]; now: number }) {
  const { log, placed, rating } = usePractice();
  const lines = useMemo((): Line[] => {
    const all = ratingLines(list);
    const fresh = all.filter((l) => l.all.at(-1)!.at > now - STALE * DAY);
    const speeds = (fresh.length ? fresh : all).slice(0, MOST);
    const sites = new Set(speeds.map((l) => l.from)).size;
    const solved = ratingPoints(log);
    return [
      ...speeds.map((l) => ({
        id: l.id, name: lineName(l, sites), color: `var(--speed-${l.speed})`, value: l.now, all: l.all,
        open: () => { useInsights.getState().set({ speed: l.speed }); navigate({ screen: 'insights', id: 'rating' }); },
      })),
      ...(placed && solved.length ? [{ id: 'puzzles', name: 'Puzzles', color: 'var(--accent)', value: Math.round(rating.value), all: solved, open: () => navigate({ screen: 'insights', id: 'puzzles' }) }] : []),
    ];
  }, [list, now, log, placed, rating.value]);
  if (!lines.length) return null;
  return (
    <section className="panel p-4 sm:p-5" aria-label="Your ratings">
      <h2 className="text-xl">Your ratings</h2>
      <ul className="-mx-1.5 mt-1.5 grid grid-cols-[auto_minmax(3rem,1fr)_auto]">
        {lines.map((l) => {
          const last = l.all.at(-1)!.at;
          const quiet = last < now - BACK * DAY;
          const change = l.value - Math.round(ratingAt(l, now - BACK * DAY));
          return (
            <li key={l.id} className="col-span-3 grid grid-cols-subgrid border-t border-line first:border-0">
              <button type="button" className="col-span-3 grid grid-cols-subgrid items-center gap-x-4 rounded-md px-1.5 py-2.5 text-left hover:bg-raised" onClick={l.open}>
                <span><span className="block font-semibold">{l.name}</span><span className="num block text-sm text-muted">{quiet ? `last ${ago(last, now)}` : change ? `${signed(change)} in ${BACK} days` : `same for ${BACK} days`}</span></span>
                <Spark points={recent(l, now)} color={l.color} />
                <span className="flex items-center gap-2"><span className="num font-display text-2xl font-extrabold">{l.value}</span><Icon name="next" size={13} className="text-muted" /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
