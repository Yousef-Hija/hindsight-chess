import { useEffect, useMemo, useState } from 'react';
import { levelOf, LEVELS, rangeText } from '@/core/puzzles/level';
import { fromGames, isProvisional } from '@/core/puzzles/rating';
import { usePractice } from '@/store/practice';
import { mainSpeed, useProfile } from '@/store/profile';
import { startRated } from '@/store/run';
import { useSettings } from '@/store/settings';
import { useLibrary } from '@/store/library';
import { NavArt } from '@/ui/common/bits';
import { ART } from './art';
import { LevelBars } from './LevelTag';

const OFFSETS: [number, string][] = [[-400, 'Much easier'], [-200, 'Easier'], [0, 'My level'], [200, 'Harder'], [400, 'Much harder']];
const DAYS = 30;
/** How unsure a level is that the reader picked. The first puzzles move it quickly, but not wildly. */
const CHOSEN = 230;

/** The rating of the linked account or of the reader's own latest games, to start from. */
function useGameRating(): number | null {
  const games = useLibrary((s) => s.games);
  const stats = useProfile((s) => s.link?.stats);
  useEffect(() => void useProfile.getState().load(), []);
  return useMemo(() => {
    const speed = stats && mainSpeed(stats);
    if (speed) return stats.speeds[speed]!.rating;
    const mine = games.filter((g) => g.userColor && g.timeControl.speed !== 'correspondence').sort((a, b) => b.playedAt - a.playedAt).slice(0, 20);
    const ratings = mine.flatMap((g) => (g.userColor === 'w' ? g.white : g.black).rating ?? []);
    return ratings.length < 3 ? null : Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length);
  }, [games, stats]);
}

export function RatedCard() {
  const { rating, placed, log } = usePractice();
  const offset = useSettings((s) => s.ratedOffset);
  const set = useSettings((s) => s.set);
  const [choosing, setChoosing] = useState(false);
  const [now] = useState(() => Date.now());
  const before = useMemo(() => {
    const rated = log.filter((s) => s.after !== undefined);
    return (rated.findLast((s) => s.at < now - DAYS * 86_400_000) ?? rated[0])?.after ?? null;
  }, [log, now]);
  if (!placed || choosing) return <Placement onDone={() => setChoosing(false)} />;
  const value = Math.round(rating.value);
  const change = before === null ? 0 : value - before;
  return (
    <section className="panel flex flex-col p-4 sm:p-5" aria-label="Rated puzzles">
      <div className="flex items-start gap-4">
        <NavArt svg={ART.rated} size={58} />
        <div className="flex-1">
          <h2 className="text-xl">Rated puzzles</h2>
          <p className="text-muted max-sm:hidden">Every kind of puzzle, always at your level.</p>
        </div>
        <div className="text-right">
          <p className="num font-display text-4xl leading-none font-extrabold">{value}{isProvisional(rating, now) && <span className="text-muted" title="Still finding your level">?</span>}</p>
          <p className="num mt-1.5 flex items-center justify-end gap-1.5 text-sm text-muted"><LevelBars rating={value} size={14} />{change ? `${change > 0 ? '+' : '−'}${Math.abs(change)} in ${DAYS} days` : levelOf(value).name}</p>
        </div>
      </div>
      <fieldset className="mt-4">
        <legend className="label">How hard?</legend>
        <div className="grid grid-cols-5 gap-1.5 max-sm:grid-cols-6">
          {OFFSETS.map(([by, name], i) => (
            <button key={by} type="button" className={`choice grid place-items-center px-1 py-1.5 text-center ${i < 3 ? 'max-sm:col-span-2' : 'max-sm:col-span-3'}`} aria-pressed={offset === by} onClick={() => set({ ratedOffset: by })}>
              <span className="text-[0.95rem] leading-tight font-bold">{name}</span><span className="num text-sm text-muted">about {Math.max(400, Math.round((value + by) / 50) * 50)}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn-solid btn-lg mt-4" onClick={() => startRated(offset)}>Solve puzzles</button>
      <button type="button" className="mt-3 self-center text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink" onClick={() => setChoosing(true)}>Set my level again</button>
    </section>
  );
}

/** Asked once: where to start. */
function Placement({ onDone }: { onDone: () => void }) {
  const { place, placed } = usePractice();
  const game = useGameRating();
  const pick = (value: number, deviation?: number) => { place(value, deviation); onDone(); };
  return (
    <section className="panel p-4 sm:p-5" aria-label="Your level">
      <div className="flex items-start gap-4">
        <NavArt svg={ART.rated} size={58} />
        <div className="flex-1"><h2 className="text-xl">Where do you want to start?</h2><p className="text-muted">Pick a level. After a few puzzles your rating settles by itself.</p></div>
      </div>
      {game !== null && (
        <button type="button" className="btn btn-solid mt-4 w-full" onClick={() => pick(fromGames(game), 200)}>From my games: about {fromGames(game)}</button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {LEVELS.map((l) => (
          <button key={l.id} type="button" className="choice px-3 py-2 text-left" onClick={() => pick((l.from + Math.min(l.to, 2800)) / 2 + 0.5, CHOSEN)}>
            <span className="flex items-center justify-between font-bold">{l.name}<LevelBars rating={l.from} size={14} /></span>
            <span className="num text-sm text-muted">{rangeText([l.from, l.to])} Elo</span>
          </button>
        ))}
      </div>
      {placed && <button type="button" className="btn mt-3" onClick={onDone}>Keep my rating</button>}
    </section>
  );
}
