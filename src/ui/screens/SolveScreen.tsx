import { useEffect, useState, type ReactNode } from 'react';
import { playMove } from '@/audio/sound';
import { parseFen, parseSquare, PIECE_NAMES, typeOf } from '@/core/chess/position';
import { lineText } from '@/core/chess/replay';
import { plural } from '@/core/plural';
import { performance as levelFor } from '@/core/puzzles/rating';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { themeInfo } from '@/core/puzzles/themes';
import { openAnalysis } from '@/store/analysis';
import { usePractice } from '@/store/practice';
import { navigate, redirect } from '@/store/route';
import { useRun, type RunItem, type RunPlan } from '@/store/run';
import { solveBoard, useSolve } from '@/store/solve';
import { Board, type SquareMark } from '@/ui/board/Board';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { useRemark } from '@/ui/common/aloud';
import { CoachText, Says } from '@/ui/common/Coach';
import { Empty, Glyph, NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART } from '@/ui/common/navArt';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton } from '@/ui/common/Voice';
import { San } from '@/ui/panels/San';
import { THREAT_COLOR } from '@/ui/training/solverBoard';
import { ART } from '@/ui/puzzles/art';
import { LevelTag } from '@/ui/puzzles/LevelTag';
import { OUTCOME, OutcomeMark, solverSide } from '@/ui/puzzles/PuzzleCard';
import { useIndex } from '@/ui/puzzles/useIndex';
import { tellingThemes, timeText, whatItDoes } from '@/ui/puzzles/words';

const HINT_COLOR = '#ffd22e';
const SIDE = { w: 'White', b: 'Black' } as const;
const ART_OF: Partial<Record<RunPlan['mode'], string>> = { rated: ART.rated, daily: ART.daily, mix: ART.mix, again: ART.missed };

export default function SolveScreen() {
  const plan = useRun((s) => s.plan);
  const item = useRun((s) => s.items[s.at]);
  const loading = useRun((s) => s.loading);
  const error = useRun((s) => s.error);
  // Nothing is running after a reload, or when an old link is opened.
  useEffect(() => { if (!plan) redirect({ screen: 'puzzles' }); }, [plan]);
  if (!plan) return null;
  if (item) return <Solve key={item.puzzle.id} plan={plan} item={item} />;
  if (error)
    return (
      <Empty main title="No puzzles right now" action={<><button type="button" className="btn btn-solid" onClick={() => void useRun.getState().refill()}>Try again</button><button type="button" className="btn" onClick={() => useRun.getState().close()}>Back</button></>}>
        {error}.
      </Empty>
    );
  if (loading) return <p className="p-8 text-muted">Looking for puzzles</p>;
  return <RunDone plan={plan} />;
}

function Solve({ plan, item }: { plan: RunPlan; item: RunItem }) {
  const s = useSolve();
  const { items, at } = useRun();
  const { finish, next, close } = useRun.getState();
  const index = useIndex();
  const p = item.puzzle;
  const side = solverSide(p);
  // The solver still holds the previous puzzle while this one mounts.
  const ready = s.puzzle === p;
  const phase = ready ? s.phase : 'set';
  const outcome = ready ? s.outcome : null;
  const done = phase === 'done';
  useEffect(() => {
    useSolve.getState().load(p);
    return () => useSolve.getState().load(null);
  }, [p]);
  useEffect(() => {
    if (outcome && !item.result) finish(outcome, useSolve.getState().ms);
  }, [outcome, item.result, finish]);
  const left = useCountdown(plan.seconds, phase === 'think' && !outcome, p.id, () => useSolve.getState().show());

  const last = plan.count === at + 1 || (!plan.query && plan.follow === undefined && items.length === at + 1);
  // After a single puzzle there is nothing to sum up.
  const onward = last && at === 0 ? close : next;
  const analyse = () => openAnalysis(s.steps[0]?.fen ?? p.fen, side, s.steps.slice(1).map((x) => x.uci));
  useKeys({
    h: s.hint, s: () => !done && s.show(), r: s.retry, n: () => done && onward(), ' ': () => (done ? onward() : s.retry()),
    a: () => done && analyse(), ArrowLeft: () => s.go(s.at - 1), ArrowRight: () => s.go(s.at + 1), ArrowUp: () => s.go(1), ArrowDown: () => s.go(s.steps.length), Escape: close,
  });

  const view = (ready && solveBoard(s)) || { fen: p.fen, lastMove: null };
  const answer = ready && !done ? s.steps[s.at]?.uci : undefined;
  const marks: SquareMark[] = answer && s.hints && phase === 'think'
    ? [{ square: answer.slice(0, 2), color: HINT_COLOR }, ...(s.hints > 1 ? [{ square: answer.slice(2, 4), color: HINT_COLOR, kind: 'ring' as const }] : [])] : [];
  const reply = phase === 'wrong' ? s.wrong?.reply : null;
  // The last move of a finished line belongs to the reader. While going through the line, their other moves do too.
  const label = phase === 'wrong' ? 'mistake' : ready && (s.mate || (s.at > 0 && s.at % 2 === 0)) && phase !== 'think' ? 'best' : null;
  return (
    <BoardLayout orientation={side} board={
      <Board fen={view.fen} orientation={side} lastMove={view.lastMove} label={label} marks={marks} arrows={reply ? [{ from: reply.slice(0, 2), to: reply.slice(2, 4), color: THREAT_COLOR }] : []}
        movable={phase === 'think' ? side : 'none'} onMove={s.play} onIllegal={() => playMove('illegal')} />
    }>
      <PanelHead art={ART_OF[plan.mode] ?? NAV_ART.puzzles} title={plan.title} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="Close" title="Close" onClick={close}><Icon name="close" /></button>} right={<SpeechButton place="puzzles" />} />
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-3.5 p-4 roomy:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <LevelTag rating={p.rating} spread={p.spread} />
          {left !== null ? <Clock left={left} /> : plan.mode === 'rated' ? <OwnRating change={item.change} /> : <span className="num text-sm text-muted">{plan.count || plan.puzzles ? `${at + 1} of ${plan.count ?? items.length}` : `Puzzle ${at + 1}`}</span>}
        </div>
        <Says live aloud="puzzles">
          <Message plan={plan} first={at === 0} />
          {done && <Explanation index={index} />}
        </Says>
        {done && <Solution />}
        {done && <ThemeChips index={index} />}
      </div>
      <Trail items={items} at={at} />
      <div className="flex flex-wrap gap-2 border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        {done ? (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={onward}>{last ? 'Finish' : 'Next puzzle'}</button>
            <button type="button" className="btn" onClick={analyse}><NavArt svg={NAV_ART.analysis!} size={20} />Analyse</button>
          </>
        ) : phase === 'wrong' ? (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={s.retry}>Try again</button>
            <button type="button" className="btn" onClick={s.show}>Show the answer</button>
          </>
        ) : (
          <>
            <button type="button" className="btn flex-1" disabled={phase !== 'think' || s.hints === 2} onClick={s.hint}><Icon name="hint" size={18} />{ready && s.hints ? 'Another hint' : 'Hint'}</button>
            <button type="button" className="btn flex-1" disabled={phase !== 'think'} onClick={s.show}>Show the answer</button>
          </>
        )}
      </div>
    </BoardLayout>
  );
}

/** Seconds left for this puzzle, or null without a limit. */
function useCountdown(seconds: number | undefined, running: boolean, id: string, over: () => void): number | null {
  const [used, setUsed] = useState(0);
  useEffect(() => setUsed(0), [id]);
  useEffect(() => {
    if (!seconds || !running) return;
    const from = performance.now() - used * 1000;
    const t = setInterval(() => {
      const now = (performance.now() - from) / 1000;
      if (now >= seconds) {
        clearInterval(t);
        over();
      }
      setUsed(Math.min(seconds, now));
    }, 200);
    return () => clearInterval(t);
  }, [seconds, running, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return seconds ? Math.ceil(seconds - used) : null;
}

const Clock = ({ left }: { left: number }) => (
  <span className={`num flex items-center gap-1.5 rounded px-2 py-0.5 text-lg font-bold ${left <= 5 ? 'bg-[var(--loss)] text-white' : 'bg-raised'}`} role="timer" aria-label={`${left} seconds left`}><Icon name="clock" size={17} />{left}</span>
);

function OwnRating({ change }: { change: number | null }) {
  const rating = usePractice((s) => s.rating);
  return (
    <span className="num flex items-center gap-1.5 text-sm"><span className="text-muted">You</span> <strong className="text-base">{Math.round(rating.value)}</strong>
      {change !== null && <span className="font-bold" style={{ color: change > 0 ? 'light-dark(#3f7a1c, #a4d873)' : change < 0 ? 'var(--danger)' : undefined }}>{change > 0 ? `+${change}` : change < 0 ? `−${-change}` : '±0'}</span>}
    </span>
  );
}

const MOOD = { good: 'great', help: 'good', bad: 'miss' } as const;

/** `first` for the first puzzle of a run. After that the task is known and nobody needs to say it again. */
function Message({ plan, first }: { plan: RunPlan; first: boolean }): ReactNode {
  const { puzzle: p, side, phase, at, steps, hints, wrong, outcome, ms } = useSolve();
  const remark = useRemark(phase === 'done' && outcome ? MOOD[outcome] : phase === 'wrong' ? 'inaccuracy' : null, `${p?.id} ${wrong?.san}`);
  if (!p) return <p className="text-[1.05rem]" data-say="">Watch the first move.</p>;
  const goal = plan.theme ? themeInfo(plan.theme) : null;
  const turn = <p className="flex items-center gap-2 text-[1.08rem] font-bold"><Glyph type="k" side={side} size={22} />{SIDE[side]} to move</p>;
  if (phase === 'wrong' && wrong) {
    return (
      <>
        <p className="flex items-center gap-2 text-[1.08rem] font-bold"><OutcomeMark result="bad" size={24} /><San san={wrong.san} /> isn't it</p>
        {remark && <p className="mt-1">{remark}</p>}
        <p className="mt-1 text-muted">{wrong.reply ? 'The arrow shows the answer to it. ' : ''}Try another move.</p>
      </>
    );
  }
  if (phase === 'show') return <p className="text-[1.05rem]">This is how it goes.</p>;
  if (phase === 'done' && outcome) {
    const title = { good: ms < 5000 ? 'At a glance!' : 'Solved!', help: 'Solved with help', bad: 'The solution' }[outcome];
    return (
      <>
        <p className="flex items-center gap-2 text-[1.12rem] font-bold"><OutcomeMark result={outcome} size={26} />{title}{outcome === 'good' && <span className="num ml-auto text-sm font-semibold text-muted" data-say="">{timeText(ms)}</span>}</p>
        {remark && <p className="mt-1">{remark}</p>}
      </>
    );
  }
  const best = steps[at]?.uci;
  const piece = best ? PIECE_NAMES[typeOf(parseFen(steps[at - 1]?.fen ?? p.fen).board[parseSquare(best.slice(0, 2))])] : '';
  return (
    <>
      <div data-say={first && at <= 1 ? undefined : ''}>
        {turn}
        <p className="mt-1">{at > 1 ? 'Right so far. What comes next?' : goal ? `${goal.name}. ${goal.group === 'goal' ? goal.what : goal.tip}` : 'Find the best move.'}</p>
      </div>
      {hints > 0 && phase === 'think' && best && <p className="mt-2 flex items-center gap-2 text-muted"><Icon name="hint" size={18} />{hints === 1 ? `Look at the ${piece} on ${best.slice(0, 2)}.` : `The ${piece} belongs on ${best.slice(2, 4)}.`}</p>}
    </>
  );
}

function Explanation({ index }: { index: PuzzleIndex | null }) {
  const { puzzle, steps } = useSolve();
  if (!puzzle) return null;
  const [main] = tellingThemes(puzzle, index);
  return (
    <>
      <p className="mt-1.5"><CoachText text={whatItDoes(steps)} /></p>
      {main && <p className="mt-1.5 text-muted" data-say=""><strong className="font-semibold text-ink">{main.name}.</strong> {main.what}</p>}
    </>
  );
}

/** The whole line, to step through. */
function Solution() {
  const { puzzle, steps, at, go } = useSolve();
  if (!puzzle) return null;
  const first = parseFen(puzzle.fen);
  return (
    <section aria-label="Solution" className="flex items-center gap-1">
      <button type="button" className="btn btn-icon" aria-label="Back one move" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="prev" /></button>
      <ol className="flex flex-1 flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-[0.95rem]">
        {steps.map((s, i) => {
          const ply = first.turn + i;
          const number = first.full + Math.floor(ply / 2);
          return (
            <li key={i} className="flex items-center">
              {(ply % 2 === 0 || i === 0) && <span className="num mr-1 text-muted">{number}{ply % 2 ? '...' : '.'}</span>}
              <button type="button" onClick={() => go(i + 1)} aria-current={at === i + 1 ? 'step' : undefined} className={`rounded px-1.5 py-0.5 hover:bg-raised aria-[current=step]:bg-chosen ${i % 2 ? 'font-bold' : 'text-muted'}`}><San san={s.san} /></button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="btn btn-icon" aria-label="Forward one move" disabled={at === steps.length} onClick={() => go(at + 1)}><Icon name="next" /></button>
    </section>
  );
}

function ThemeChips({ index }: { index: PuzzleIndex | null }) {
  const p = useSolve((s) => s.puzzle);
  if (!p) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tellingThemes(p, index).slice(0, 4).map((t) => <button key={t.id} type="button" className="chip" title={`More of this: ${t.name}`} onClick={() => navigate({ screen: 'puzzles', id: `theme-${t.id}` })}>{t.name}</button>)}
      {p.opening && <span className="text-sm text-muted">{p.opening}</span>}
      <a className="ml-auto flex items-center gap-1 text-sm text-muted underline hover:text-ink" href={`https://lichess.org/training/${p.id}`} target="_blank" rel="noreferrer">Puzzle {p.id}<Icon name="external" size={14} /></a>
    </div>
  );
}

/** The latest results as a row of small marks. */
function Trail({ items, at }: { items: RunItem[]; at: number }) {
  const past = items.slice(0, at + 1).filter((x) => x.result).slice(-14);
  if (!past.length) return null;
  const good = items.filter((x) => x.result === 'good').length;
  return (
    <div className="flex items-center gap-3 border-t border-line px-4 py-2.5">
      <ol className="flex flex-1 gap-1 overflow-hidden" aria-label="Results so far">
        {past.map((x) => <li key={x.puzzle.id} title={`${OUTCOME[x.result!].name}, ${x.puzzle.rating}`}><OutcomeMark result={x.result!} size={20} /></li>)}
      </ol>
      <span className="num text-sm font-semibold text-muted">{good} solved</span>
    </div>
  );
}

function RunDone({ plan }: { plan: RunPlan }) {
  const items = useRun((s) => s.items);
  const rating = usePractice((s) => s.rating);
  const { start, close } = useRun.getState();
  const done = items.filter((x) => x.result);
  const good = done.filter((x) => x.result === 'good').length;
  const again = plan.mode === 'mix' || plan.mode === 'set';
  useKeys({ Escape: close });
  if (!done.length)
    return (
      <Empty main title="Nothing left at this level" action={<button type="button" className="btn btn-solid" onClick={close}>Back</button>}>
        No puzzle fits this choice. Try a wider range.
      </Empty>
    );
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">{good === done.length ? 'All solved' : good * 2 >= done.length ? 'Well done' : 'That was hard work'}</h1>
      <p className="mt-2 text-lg text-muted">{plan.title}: {good} of {plural(done.length, 'puzzle')} solved{done.length > 4 ? `, at a level of about ${Math.round(levelFor(done.map((x) => ({ rating: x.puzzle.rating, score: x.result === 'good' ? 1 : 0 })), rating.value) / 50) * 50}` : ''}.</p>
      <ul className="panel mt-5 divide-y divide-line">
        {done.map((x) => (
          <li key={x.puzzle.id} className="flex items-center gap-3 px-3 py-2">
            <MiniBoard fen={x.puzzle.fen} orientation={solverSide(x.puzzle)} size={52} className="shrink-0 rounded-sm" />
            <span className="flex-1"><LevelTag rating={x.puzzle.rating} spread={x.puzzle.spread} /><span className="block text-sm text-muted">{lineText(x.puzzle.fen, []) || tellingThemes(x.puzzle, null).slice(0, 2).map((t) => t.name).join(', ')}</span></span>
            <span className="num text-sm text-muted">{timeText(x.ms)}</span>
            <OutcomeMark result={x.result!} />
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        {again && plan.query && <button type="button" className="btn btn-solid btn-lg flex-1" onClick={() => start(plan)}>More like this</button>}
        <button type="button" className={`btn btn-lg flex-1 ${again && plan.query ? '' : 'btn-solid'}`} onClick={close}>Done</button>
      </div>
    </div>
  );
}
