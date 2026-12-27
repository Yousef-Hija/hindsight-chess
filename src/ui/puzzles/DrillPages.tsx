import type { ReactNode } from 'react';
import { bestOf, useDrill } from '@/store/drill';
import { usePractice, type DrillRun } from '@/store/practice';
import { NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { ART } from './art';
import { BackTo } from './SetPage';
import { timeText } from './words';

const when = (at: number): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(at);

function RunList({ runs }: { runs: DrillRun[] }) {
  if (!runs.length) return null;
  return (
    <section className="mt-7">
      <h2 className="text-xl">Your latest runs</h2>
      <div className="panel mt-3 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-sm text-muted"><tr>{['Day', 'Clock', 'Solved', 'Mistakes', 'Hardest', 'Longest row'].map((h) => <th key={h} className="px-4 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody className="num divide-y divide-line">
            {runs.map((r) => (
              <tr key={r.id}><td className="px-4 py-2 whitespace-nowrap">{when(r.at)}</td><td className="px-4 py-2 whitespace-nowrap">{r.seconds ? `${r.seconds / 60} min` : timeText(r.ms)}</td><td className="px-4 py-2 font-bold">{r.score}</td><td className="px-4 py-2">{r.misses}</td><td className="px-4 py-2">{r.best || 'None'}</td><td className="px-4 py-2">{r.row}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const Choice = ({ title, text, best, onStart }: { title: string; text: ReactNode; best: number; onStart: () => void }) => (
  <button type="button" className="panel flex items-center gap-4 p-4 text-left hover:bg-raised sm:p-5" onClick={onStart}>
    <span className="flex-1"><span className="block text-xl font-bold">{title}</span><span className="mt-0.5 block text-muted">{text}</span></span>
    {best > 0 && <span className="text-right"><span className="block text-sm text-muted">Best</span><span className="num block text-2xl font-bold">{best}</span></span>}
    <Icon name="play" size={26} className="text-muted" />
  </button>
);

export function SprintPage() {
  const runs = usePractice((s) => s.runs);
  const start = (seconds: number) => useDrill.getState().start({ mode: 'sprint', seconds, rival: null, back: { screen: 'puzzles', id: 'sprint' } });
  const mine = runs.filter((r) => r.mode === 'sprint');
  return (
    <div className="mx-auto max-w-3xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 flex items-center gap-3 text-3xl md:text-4xl"><NavArt svg={ART.sprint} size={40} />Sprint</h1>
      <p className="mt-2 text-[1.02rem]">Solve as many puzzles as you can before the clock runs out. They start at 450 Elo and get harder one by one. Three mistakes end the run.</p>
      <div className="mt-4 grid gap-3">
        <Choice title="3 minutes" text="Fast eyes, fast hands." best={bestOf(runs, 'sprint', 180)} onStart={() => start(180)} />
        <Choice title="5 minutes" text="A little more time for the hard ones." best={bestOf(runs, 'sprint', 300)} onStart={() => start(300)} />
      </div>
      <RunList runs={mine.slice(-12).reverse()} />
    </div>
  );
}

export function SurvivalPage() {
  const runs = usePractice((s) => s.runs);
  const mine = runs.filter((r) => r.mode === 'survival');
  return (
    <div className="mx-auto max-w-3xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 flex items-center gap-3 text-3xl md:text-4xl"><NavArt svg={ART.survival} size={40} />Survival</h1>
      <p className="mt-2 text-[1.02rem]">No clock. Every puzzle is harder than the last, and three mistakes end the run. How far can you climb?</p>
      <div className="mt-4 grid gap-3">
        <Choice title="Start" text="Take your time. Calculate to the end." best={bestOf(runs, 'survival', 0)} onStart={() => useDrill.getState().start({ mode: 'survival', seconds: 0, rival: null, back: { screen: 'puzzles', id: 'survival' } })} />
      </div>
      <RunList runs={mine.slice(-12).reverse()} />
    </div>
  );
}
