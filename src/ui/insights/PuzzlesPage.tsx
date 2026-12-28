import { useEffect, useMemo } from 'react';
import { plural } from '@/core/plural';
import { bestOf } from '@/store/drill';
import { useFeats } from '@/store/feats';
import { usePractice, type DrillRun } from '@/store/practice';
import { navigate, visit } from '@/store/route';
import { ChartCard, Key } from '@/ui/charts/ChartCard';
import { LineChart } from '@/ui/charts/LineChart';
import { shortDay } from '@/ui/common/dates';
import { ENDING_COUNT, endingsDone } from '@/ui/puzzles/EndgamePages';
import { PuzzleStats } from '@/ui/puzzles/HistoryPage';
import { solvedByType } from '@/ui/puzzles/ProblemPages';
import { Cards, Plain, Tile } from './parts';

export function PuzzlesPage() {
  const { loaded, log, runs } = usePractice();
  const feats = useFeats((s) => s.feats);
  useEffect(() => { void usePractice.getState().load(); void useFeats.getState().load(); }, []);
  const problems = useMemo(() => [...solvedByType(feats).values()].reduce((a, b) => a + b, 0), [feats]);
  const endings = useMemo(() => endingsDone(feats), [feats]);
  if (!loaded) return <p className="py-8 text-muted">Loading your results</p>;
  if (!log.length && !runs.length && !problems && !endings)
    return (
      <Plain title="No puzzles yet" className="mt-3">
        <p className="mt-1 text-muted">Solve a few puzzles. You then see your puzzle rating, how you do at each level, and which themes need work.</p>
        <button type="button" className="btn btn-solid mt-4" onClick={() => navigate({ screen: 'puzzles' })}>Go to the puzzles</button>
      </Plain>
    );
  return (
    <>
      {log.length > 0 && <PuzzleStats />}
      <Cards>
        <Runs runs={runs} />
        <Plain title="Endgames and problems">
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <Tile label="Endgames done" value={endings} className="bg-raised!">of {ENDING_COUNT}</Tile>
            <Tile label="Chess problems" value={problems.toLocaleString('en')} className="bg-raised!">solved</Tile>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => visit({ screen: 'puzzles', id: 'endgames' })}>Endgames</button>
            <button type="button" className="btn" onClick={() => visit({ screen: 'puzzles', id: 'problems' })}>Chess problems</button>
            {log.length > 0 && <button type="button" className="btn" onClick={() => visit({ screen: 'puzzles', id: 'history' })}>Every puzzle you tried</button>}
          </div>
        </Plain>
      </Cards>
    </>
  );
}

const KINDS = [
  { id: 'three', name: '3 minutes', color: 'var(--speed-blitz)', ok: (r: DrillRun) => r.mode !== 'survival' && r.seconds === 180 },
  { id: 'five', name: '5 minutes', color: 'var(--speed-rapid)', ok: (r: DrillRun) => r.mode !== 'survival' && r.seconds === 300 },
  { id: 'survival', name: 'Survival', color: 'var(--speed-bullet)', ok: (r: DrillRun) => r.mode === 'survival' },
] as const;

/** Scores against the clock, one line for every length. */
function Runs({ runs }: { runs: readonly DrillRun[] }) {
  const lines = useMemo(() => KINDS.map((k) => ({ ...k, runs: runs.filter(k.ok) })).filter((k) => k.runs.length), [runs]);
  if (!lines.length)
    return <Plain title="Sprints and survival"><p className="mt-1 text-muted">Solve against the clock, and your scores appear here.</p><button type="button" className="btn mt-4" onClick={() => visit({ screen: 'puzzles', id: 'sprint' })}>Try a sprint</button></Plain>;
  const best = Math.max(...lines.flatMap((k) => k.runs.map((r) => r.score)));
  return (
    <ChartCard title="Sprints and survival" finding={`${plural(runs.length, 'run')}, and ${plural(best, 'puzzle')} in the best one.`} legend={lines.map((k) => <Key key={k.id} color={k.color}>{k.name}</Key>)}
      table={{ head: ['Day', 'Kind', 'Solved', 'Mistakes'], rows: [...runs].reverse().map((r) => [shortDay(r.at), KINDS.find((k) => k.ok(r))?.name ?? 'Other', r.score, r.misses]) }}>
      <LineChart label="Puzzles solved in each run" least={10} series={lines.map((k) => ({ id: k.id, name: k.name, color: k.color, points: k.runs.map((r) => ({ at: r.at, value: r.score })) }))} />
      <p className="mt-2 text-sm text-muted">{[[180, 'sprint', '3 minutes'], [300, 'sprint', '5 minutes'], [0, 'survival', 'survival']].map(([s, mode, name]) => { const n = bestOf(runs, mode as DrillRun['mode'], Number(s)); return n ? `Best in ${name}: ${n}. ` : ''; }).join('')}</p>
    </ChartCard>
  );
}
