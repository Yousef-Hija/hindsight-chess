import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { latest, type ThemeResult } from '@/core/puzzles/log';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { countIn, type PuzzleQuery } from '@/core/puzzles/shelf';
import { usePractice } from '@/store/practice';
import { navigate, useCameFrom, type Route } from '@/store/route';
import { openPuzzle, useRun } from '@/store/run';
import { shelf } from '@/workers/puzzles';
import { Board } from '@/ui/board/Board';
import { Icon } from '@/ui/common/Icon';
import { PuzzleCard } from './PuzzleCard';
import { LevelPicker, useRange } from './levels';
import { timeText } from './words';

const SAMPLES = 8;

/** The way out of a page: to its usual place, or to where the reader came from. */
export function BackTo({ to, children }: { to: Route; children: ReactNode }) {
  const from = useCameFrom();
  return <button type="button" className="btn btn-quiet -ml-3" onClick={() => navigate(from?.back ?? to)}><Icon name="back" size={18} />{from?.name ?? children}</button>;
}

interface Props {
  title: string;
  /** Pieces, last move and side at the bottom. */
  picture: { fen: string; lastMove: { from: string; to: string } | null; side: 'w' | 'b' } | null;
  text: ReactNode;
  /** What the set is made of, without a level. */
  themes?: string[];
  opening?: string;
  counts: readonly number[];
  /** Width of the bands that `counts` are in. */
  width?: number;
  result?: ThemeResult;
  here: Route;
}

/** One set of puzzles: what it is about, how hard it should be, and a few to pick from. */
export function SetPage({ title, picture, text, themes, opening, counts, width, result, here }: Props) {
  const { level, from, to } = useRange();
  const log = usePractice((s) => s.log);
  const known = useMemo(() => latest(log), [log]);
  const [samples, setSamples] = useState<RatedPuzzle[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const query = useMemo<PuzzleQuery>(() => ({ themes, opening, from, to }), [themes, opening, from, to]);
  useEffect(() => {
    let live = true;
    setError(null);
    shelf.draw(query, SAMPLES, new Set(usePractice.getState().log.map((s) => s.id)))
      .then((list) => live && setSamples(list.sort((a, b) => a.rating - b.rating)))
      .catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [query, round]);
  const theme = themes?.length === 1 ? themes[0] : undefined;
  const start = () => useRun.getState().start({ mode: 'set', title, back: here, query, theme, ...(level === 'mine' ? { follow: 0 } : {}) });
  const ready = countIn(counts, from, to, width);
  return (
    <div className="mx-auto max-w-5xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <div className="mt-2 grid items-start gap-5 md:grid-cols-[minmax(0,19rem)_1fr]">
        <div className="max-md:mx-auto max-md:w-full max-md:max-w-[17rem]">
          {picture && <Board fen={`${picture.fen} w - - 0 1`} orientation={picture.side} lastMove={picture.lastMove} still description={`An example of ${title}`} />}
        </div>
        <div className="grid gap-4">
          <h1 className="text-3xl md:text-4xl">{title}</h1>
          <div className="text-[1.02rem]">{text}</div>
          {result && (
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              {([['Tried', String(result.n)], ['Solved', `${Math.round((100 * result.solved) / result.n)}%`], ['Your level here', result.n < 5 ? 'after 5 puzzles' : `about ${Math.round(result.level / 25) * 25}`], ['Usual time', timeText(result.ms)]] as const).map(([name, value]) => (
                <div key={name}><dt className="text-sm font-semibold text-muted">{name}</dt><dd className="num text-lg font-bold">{value}</dd></div>
              ))}
            </dl>
          )}
          <LevelPicker counts={counts} width={width} />
          <button type="button" className="btn btn-solid btn-lg" disabled={!ready} onClick={start}>Start</button>
        </div>
      </div>
      <section className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl">Or pick one</h2>
          <button type="button" className="btn" disabled={!samples?.length} onClick={() => setRound((r) => r + 1)}><Icon name="refresh" size={17} />Others</button>
        </div>
        {error ? <p className="mt-3 text-muted" role="alert">{error}.</p> : samples && !samples.length ? <p className="mt-3 text-muted">None at this level.</p> : (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {(samples ?? []).map((p) => <PuzzleCard key={p.id} puzzle={p} result={known.get(p.id)?.result} onOpen={(x) => openPuzzle(x, title, here, theme)} />)}
          </div>
        )}
      </section>
    </div>
  );
}
