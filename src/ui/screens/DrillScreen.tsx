import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { playMove } from '@/audio/sound';
import { plural } from '@/core/plural';
import { DRILL, longestRow, tally, type Beat } from '@/core/puzzles/drill';
import { levelOf } from '@/core/puzzles/level';
import { useDrill, type Tried } from '@/store/drill';
import { redirect } from '@/store/route';
import { useRun } from '@/store/run';
import { solveBoard, useSolve } from '@/store/solve';
import { Board } from '@/ui/board/Board';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { Empty, Glyph } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { ART } from '@/ui/puzzles/art';
import { ChallengeButton } from '@/ui/puzzles/Challenge';
import { LevelTag } from '@/ui/puzzles/LevelTag';
import { Portrait } from '@/ui/puzzles/Portrait';
import { OutcomeMark, solverSide } from '@/ui/puzzles/PuzzleCard';
import { timeText } from '@/ui/puzzles/words';

/** How long the result of a puzzle stays on the board, in milliseconds. */
const STAY = { ok: 260, bad: 900 } as const;

export const drillName = (mode: string, seconds: number): string => (mode === 'survival' ? 'Survival' : `${mode === 'battle' ? 'Battle' : 'Sprint'}, ${plural(seconds / 60, 'minute')}`);

export default function DrillScreen() {
  const plan = useDrill((s) => s.plan);
  const status = useDrill((s) => s.status);
  const error = useDrill((s) => s.error);
  const { close, start } = useDrill.getState();
  useEffect(() => { if (!plan) redirect({ screen: 'puzzles' }); }, [plan]);
  if (!plan) return null;
  if (status === 'failed')
    return (
      <Empty main title="This can't start right now" action={<><button type="button" className="btn btn-solid" onClick={() => start(plan)}>Try again</button><button type="button" className="btn" onClick={close}>Back</button></>}>
        {error}.
      </Empty>
    );
  return <Drill />;
}

/** Milliseconds since the start, renewed ten times a second while it runs. */
function useElapsed(): number {
  const { status, startedAt, ms } = useDrill();
  const [, tick] = useState(0);
  useEffect(() => {
    if (status !== 'running') return;
    const t = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [status]);
  return status === 'over' ? ms : status === 'running' ? performance.now() - startedAt : 0;
}

const clockText = (ms: number): string => {
  const s = Math.max(0, ms / 1000);
  return s < 10 ? s.toFixed(1) : `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
};

const Lives = ({ misses }: { misses: number }) => (
  <span className="flex gap-1" role="img" aria-label={`${plural(DRILL.lives - misses, 'life', 'lives')} left`}>
    {Array.from({ length: DRILL.lives }, (_, i) => (
      <svg key={i} width="20" height="20" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 27.5C8 21.6 3.5 17.2 3.5 11.6A6.7 6.7 0 0 1 16 8.2a6.7 6.7 0 0 1 12.5 3.4c0 5.6-4.5 10-12.5 15.9z" fill={i < DRILL.lives - misses ? 'var(--loss)' : 'var(--button)'} /></svg>
    ))}
  </span>
);

/** One runner: portrait, name, lives and score. */
function Racer({ name, note, colors, beats, ms }: { name: string; note?: string; colors: readonly [string, string]; beats: readonly Beat[]; ms: number }) {
  const t = tally(beats, ms);
  return (
    <div className="flex h-11 items-center gap-2.5">
      <Portrait colors={colors} size={34} />
      <span className="flex-1 truncate font-bold">{name}{note && <span className="num ml-1.5 font-normal text-muted">{note}</span>}</span>
      <Lives misses={t.misses} />
      <span className="num min-w-11 rounded bg-raised px-2 py-0.5 text-right text-xl font-bold" aria-label={`${name} solved ${t.score}`}>{t.score}</span>
    </div>
  );
}

export const OWN_COLORS = ['#cfe3b4', '#4a7a2c'] as const;

function Drill() {
  const { plan, status, ladder, at, count, rival, tried, beats } = useDrill();
  const { answer, next, stop, close } = useDrill.getState();
  const s = useSolve();
  const ms = useElapsed();
  const p = ladder[at];
  const running = status === 'running';
  const over = status === 'over';
  const ready = s.puzzle === p;
  const outcome = ready ? s.outcome : null;
  useEffect(() => {
    if (running && p) useSolve.getState().load(p, true);
  }, [running, p]);
  useEffect(() => () => useSolve.getState().load(null), []);
  useEffect(() => {
    if (!running || !outcome) return;
    answer(outcome === 'good', useSolve.getState().ms);
    const t = setTimeout(next, outcome === 'good' ? STAY.ok : STAY.bad);
    return () => clearTimeout(t);
  }, [running, outcome, answer, next]);
  const left = plan!.seconds ? plan!.seconds * 1000 - ms : null;
  const out = running && left !== null && left <= 0;
  useEffect(() => { if (out) stop(); }, [out, stop]);
  const last = running && left !== null && left < 10_500 && left > 0 ? Math.ceil(left / 1000) : null;
  useEffect(() => { if (last) playMove('tick'); }, [last]);
  useKeys({ Escape: close });

  const side = p ? solverSide(p) : 'w';
  const view = (ready && solveBoard(s)) || { fen: p?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1', lastMove: null };
  const own = <Racer name="You" colors={OWN_COLORS} beats={beats} ms={Infinity} />;
  return (
    <BoardLayout orientation={side}
      top={rival ? <Racer name={rival.name} note={rival.rating ? String(rival.rating) : undefined} colors={rival.colors} beats={rival.beats} ms={over ? Infinity : ms} /> : undefined} bottom={own}
      board={
        <div className="relative">
          <Board fen={view.fen} orientation={side} lastMove={view.lastMove} label={ready && s.phase === 'wrong' ? 'mistake' : ready && s.phase === 'done' ? 'best' : null} movable={running && ready && s.phase === 'think' ? side : 'none'} onMove={s.play} onIllegal={() => playMove('illegal')} />
          {(status === 'loading' || status === 'count') && (
            <div className="absolute inset-0 grid place-items-center rounded-[3px] bg-[rgb(20_18_16/.55)] text-white" role="status">
              <span key={count} className="font-display text-[clamp(4rem,18vw,8rem)] leading-none font-extrabold">{status === 'loading' ? '…' : count}</span>
            </div>
          )}
        </div>
      }>
      <PanelHead art={ART[plan!.mode]} title={drillName(plan!.mode, plan!.seconds)} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="Close" title="Close" onClick={close}><Icon name="close" /></button>} />
      {over ? <Result /> : (
        <>
          <div className="grid gap-3 p-4">
            <div className="flex items-center justify-between">
              <span className={`num font-display text-5xl font-extrabold ${left !== null && left < 10_000 && running ? 'text-danger' : ''}`} role="timer" aria-label={left === null ? 'Time' : 'Time left'}>{clockText(left ?? ms)}</span>
              {p && running && <span className="flex items-center gap-2 font-bold"><Glyph type="k" side={side} size={24} />{side === 'w' ? 'White' : 'Black'} to move</span>}
            </div>
            {p && <LevelTag rating={p.rating} spread={p.spread} />}
          </div>
          <Results tried={tried} />
          <div className="border-t border-line p-3 flat:hidden"><button type="button" className="btn w-full" disabled={!running} onClick={stop}>Stop here</button></div>
        </>
      )}
    </BoardLayout>
  );
}

/** Every puzzle so far with its rating. */
const Results = ({ tried }: { tried: readonly Tried[] }): ReactNode => (
  <ol className="thin-scroll grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(4.6rem,1fr))] content-start gap-x-2 gap-y-1.5 px-4 pb-4 roomy:overflow-y-auto" aria-label="Results">
    {tried.map((t) => <li key={t.puzzle.id} className="num flex items-center gap-1.5 text-sm"><OutcomeMark result={t.ok ? 'good' : 'bad'} size={18} />{t.puzzle.rating}</li>)}
  </ol>
);

function Result() {
  const { plan, tried, beats, rival, ms, record } = useDrill();
  const { start, close } = useDrill.getState();
  const { score } = tally(beats, Infinity);
  const theirs = rival ? tally(rival.beats, Infinity).score : null;
  const best = Math.max(0, ...tried.filter((t) => t.ok).map((t) => t.puzzle.rating));
  const wrong = tried.filter((t) => !t.ok).map((t) => t.puzzle);
  const slowest = useMemo(() => [...tried].filter((t) => t.ok).sort((a, b) => b.ms - a.ms)[0], [tried]);
  const title = theirs !== null ? (score > theirs ? 'You win!' : score < theirs ? `${rival!.name} wins` : 'A draw') : score > record && record > 0 ? 'A new best!' : score > record ? 'A first score' : 'Finished';
  return (
    <div className="thin-scroll grid min-h-0 flex-1 content-start gap-4 p-4 roomy:overflow-y-auto" aria-live="polite">
      <div className="text-center">
        <h2 className="text-2xl">{title}</h2>
        <p className="num mt-1 font-display text-6xl font-extrabold">{score}{theirs !== null && <span className="text-muted"> : {theirs}</span>}</p>
        <p className="mt-1 text-muted">{theirs === null && record > 0 ? `Best before: ${record}` : theirs !== null ? 'puzzles solved' : `${score === 1 ? 'puzzle' : 'puzzles'} solved`}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {([['Hardest solved', best ? `${best} (${levelOf(best).name})` : 'None'], ['Longest row', String(longestRow(beats))], ['Per puzzle', tried.length ? timeText(ms / tried.length) : 'None'], ['Slowest solved', slowest ? timeText(slowest.ms) : 'None']] as const).map(([name, value]) => (
          <div key={name} className="rounded-lg bg-raised px-3 py-2"><dt className="text-sm text-muted">{name}</dt><dd className="num font-bold">{value}</dd></div>
        ))}
      </dl>
      <div className="grid gap-2">
        <button type="button" className="btn btn-solid btn-lg" onClick={() => start({ ...plan!, seed: undefined })}>Play again</button>
        {wrong.length > 0 && <button type="button" className="btn btn-lg" onClick={() => useRun.getState().start({ mode: 'again', title: 'Second try', back: plan!.back, puzzles: wrong })}>Try the {plural(wrong.length, 'missed puzzle')} again</button>}
        {beats.length > 0 && <ChallengeButton seed={plan!.seed} seconds={plan!.seconds} beats={beats} />}
        <button type="button" className="btn btn-lg" onClick={close}>Done</button>
      </div>
      <section>
        <h3 className="text-base">Every puzzle</h3>
        <div className="mt-2 -mx-4"><Results tried={tried} /></div>
      </section>
    </div>
  );
}
