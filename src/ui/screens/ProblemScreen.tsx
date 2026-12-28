import { useEffect, useMemo, type ReactNode } from 'react';
import { playMove } from '@/audio/sound';
import { fairyIn, isForced, isSeries, numberAt, taskName, taskSymbol, taskText, twistsOf, typeOfId, type Problem } from '@/core/problems/catalog';
import { pieceName } from '@/core/problems/pieces';
import { openAnalysis } from '@/store/analysis';
import { usePractice } from '@/store/practice';
import { problemBoard, startOf, useProblem } from '@/store/problem';
import { nextProblem, useProblemsView } from '@/store/problemsView';
import { useFeats } from '@/store/feats';
import { navigate, redirect } from '@/store/route';
import { Board, type SquareMark } from '@/ui/board/Board';
import { piecesOf } from '@/ui/board/track';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { useRemark } from '@/ui/common/aloud';
import { Says } from '@/ui/common/Coach';
import { Empty, Glyph, Loading, NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART } from '@/ui/common/navArt';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton } from '@/ui/common/Voice';
import { San } from '@/ui/panels/San';
import { PieceGuide } from '@/ui/problems/PieceGuide';
import { SPREAD } from '@/ui/problems/ProblemCard';
import { problemRules } from '@/ui/problems/rules';
import { ART } from '@/ui/puzzles/art';
import { LevelTag } from '@/ui/puzzles/LevelTag';
import { useProblemSet } from '@/ui/puzzles/ProblemPages';
import { OutcomeMark } from '@/ui/puzzles/PuzzleCard';
import { timeText } from '@/ui/puzzles/words';
import { THREAT_COLOR } from '@/ui/training/solverBoard';

const HINT_COLOR = '#ffd22e';
const toList = (p: Pick<Problem, 'type'>) => navigate({ screen: 'puzzles', id: `problems-${p.type}` });

/** One chess problem, by its id. */
export default function ProblemScreen({ id }: { id: string }) {
  const type = typeOfId(id);
  if (!type) return <Missing />;
  return <Loaded id={id} type={type} />;
}

const Missing = () => (
  <Empty main title="There is no such problem" action={<button type="button" className="btn btn-solid" onClick={() => redirect({ screen: 'puzzles', id: 'problems' })}>All problems</button>}>The link may be incomplete.</Empty>
);

function Loaded({ id, type }: { id: string; type: Problem['type'] }) {
  const { value: all, error, again } = useProblemSet(type);
  useEffect(() => {
    void useFeats.getState().load();
    void usePractice.getState().load();
    useProblemsView.getState().visit(type);
  }, [type]);
  if (error) return <Empty main title="The problem didn't load" action={<button type="button" className="btn btn-solid" onClick={again}>Try again</button>}>{error}.</Empty>;
  if (!all) return <Loading what="the problem" />;
  const p = all.find((x) => x.id === id);
  return p ? <Solve problem={p} all={all} /> : <Missing />;
}

function Solve({ problem: p, all }: { problem: Problem; all: Problem[] }) {
  const s = useProblem();
  useEffect(() => {
    useProblem.getState().load(p);
    return () => useProblem.getState().load(null);
  }, [p]);
  const ready = s.problem === p;
  const phase = ready ? s.phase : 'wait';
  const done = phase === 'done';
  const forced = isForced(p.kind);
  const view = (ready && problemBoard(s)) || { fen: startOf(p), lastMove: null };
  const played = ready ? s.steps.length : 0;
  const rules = useMemo(() => problemRules(p, played), [p, played]);
  const turn = view.fen.split(' ')[1] as 'w' | 'b';

  const next = () => {
    const other = nextProblem(all, p);
    if (other) navigate({ screen: 'problem', id: other.id });
    else toList(p);
  };
  // The engine knows only the usual game.
  const usual = p.kind === 'direct' && !fairyIn(p.fen).length && !twistsOf(p.twist).length && rules.size === 8;
  const analyse = () => openAnalysis(p.fen, 'w', s.steps.map((x) => x.uci));
  useKeys({
    h: s.ask, s: () => !done && s.show(), r: () => (phase === 'wrong' && forced ? s.retry() : s.restart()), n: () => done && next(), ' ': () => (done ? next() : phase === 'wrong' && s.retry()),
    a: () => done && usual && analyse(), ArrowLeft: () => (done ? s.go(s.at - 1) : s.back()), ArrowRight: () => s.go(s.at + 1), ArrowUp: () => s.go(0), ArrowDown: () => s.go(s.steps.length), Escape: () => toList(p),
  });

  const { hint, hints } = s;
  const marks: SquareMark[] = ready && hint && phase === 'think' ? [{ square: hint.from, color: HINT_COLOR }, ...(hints > 1 ? [{ square: hint.to, color: HINT_COLOR, kind: 'ring' as const }] : [])] : [];
  const reply = phase === 'wrong' && forced ? s.refutation : null;
  const label = phase === 'wrong' && forced ? 'mistake' : done && s.at > 0 && (forced ? s.at % 2 === 1 : s.at === s.steps.length) ? 'best' : null;
  return (
    <BoardLayout orientation="w" board={
      <Board fen={view.fen} rules={rules} lastMove={view.lastMove} label={label} marks={marks} arrows={reply ? [{ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), color: THREAT_COLOR }] : []}
        movable={phase === 'think' ? (forced ? 'w' : 'both') : 'none'} onMove={s.play} onIllegal={() => playMove('illegal')} />
    }>
      <PanelHead art={ART.problems} title={taskName(p)} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="Close" title="Close" onClick={() => toList(p)}><Icon name="close" /></button>} right={<SpeechButton place="puzzles" />} />
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-3.5 p-4 roomy:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <LevelTag rating={p.rating} spread={SPREAD} estimate />
          <span className="num text-sm text-muted" title="How problem books write it">{taskSymbol(p)}</span>
        </div>
        {p.kind === 'proof' ? (
          <div className="grid grid-cols-[46%_1fr] items-start gap-3.5 roomy:grid-cols-1">
            <Target p={p} />
            <div className="roomy:-order-1"><Says live aloud="puzzles" faceClass="flat:hidden"><Message p={p} turn={turn} ready={ready} /></Says></div>
          </div>
        ) : <Says live aloud="puzzles"><Message p={p} turn={turn} ready={ready} /></Says>}
        {ready && s.steps.length > 0 && <Line p={p} />}
        {done && forced && <Variations p={p} />}
        <Unusual p={p} />
        {done && p.source && <p className="text-muted">By {p.source}</p>}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        {done ? (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={next}>Next problem</button>
            {usual ? <button type="button" className="btn" onClick={analyse}><NavArt svg={NAV_ART.analysis!} size={20} />Analyse</button> : <button type="button" className="btn" onClick={s.restart}><Icon name="refresh" size={17} />Again</button>}
          </>
        ) : phase === 'wrong' ? (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={s.retry}>{forced ? 'Try again' : 'Take back the move'}</button>
            {!forced && s.steps.length > 1 && <button type="button" className="btn" onClick={s.restart}>Start again</button>}
            <button type="button" className="btn" onClick={s.show}>Show the solution</button>
          </>
        ) : (
          <>
            {!forced && s.steps.length > 0 && <button type="button" className="btn btn-icon" aria-label="Take back a move" title="Take back a move" disabled={phase !== 'think'} onClick={s.back}><Icon name="back" size={18} /></button>}
            <button type="button" className="btn flex-1" disabled={phase !== 'think' || s.hints === 2 || s.astray} onClick={s.ask}><Icon name="hint" size={18} />{ready && s.hints ? 'Another hint' : 'Hint'}</button>
            <button type="button" className="btn flex-1" disabled={phase !== 'think'} onClick={s.show}>Show the solution</button>
          </>
        )}
      </div>
    </BoardLayout>
  );
}

const Turn = ({ side, children }: { side: 'w' | 'b'; children?: ReactNode }) => (
  <p className="flex items-center gap-2 text-[1.08rem] font-bold"><Glyph type="k" side={side} size={22} />{side === 'w' ? 'White' : 'Black'} to move{children}</p>
);

/** Which move of the attempt comes next, such as "move 2 of 3". */
function progress(p: Problem, played: number): string {
  if (isSeries(p.kind)) return played < p.n ? `move ${played + 1} of ${p.n}` : 'and mate';
  const shift = p.kind === 'help' && !Number.isInteger(p.n) ? 1 : 0;
  return `move ${Math.floor((played + shift) / 2) + 1} of ${Math.ceil(p.n)}`;
}

const MOOD = { good: 'great', help: 'good', bad: 'miss' } as const;

function Message({ p, turn, ready }: { p: Problem; turn: 'w' | 'b'; ready: boolean }): ReactNode {
  const { phase, steps, hints, hint, refutation, outcome, ms, tries, astray, error } = useProblem();
  const forced = isForced(p.kind);
  const remark = useRemark(phase === 'done' && outcome ? MOOD[outcome] : null, p.id);
  if (!ready) return <p className="text-[1.05rem]" data-say="">{taskText(p)}</p>;
  const last = steps.at(-1);
  if (error) return <p className="text-[1.05rem]">{error}. Try once more.</p>;
  if (phase === 'wrong' && last) {
    if (!forced) {
      const missed = p.kind === 'proof' ? 'and the position is another one' : p.kind === 'seriesself' ? 'and Black doesn’t have to mate' : p.goal === 'stalemate' ? 'and Black is not stalemated' : 'and the king is not mated';
      return <><p className="flex items-center gap-2 text-[1.08rem] font-bold"><OutcomeMark result="bad" size={24} />Not yet</p><p className="mt-1 text-muted">That was the last move, {missed}.</p></>;
    }
    const mated = last.san.endsWith('#');
    return (
      <>
        <p className="flex items-center gap-2 text-[1.08rem] font-bold"><OutcomeMark result="bad" size={24} /><San san={last.san} /> isn’t it</p>
        <p className="mt-1 text-muted">{refutation ? <>Black answers <strong className="text-ink"><San san={refutation.san} size={15} /></strong>, and it takes too long.</> : mated ? 'That mates Black. Here it should be the other way round.' : 'Black has no move left, and that is stalemate.'}</p>
      </>
    );
  }
  if (phase === 'show') return <p className="text-[1.05rem]">This is how it goes.</p>;
  if (phase === 'done' && outcome) {
    const title = { good: 'Solved!', help: tries ? `Solved at the ${tries === 1 ? 'second' : tries === 2 ? 'third' : `${tries + 1}th`} try` : 'Solved with a hint', bad: 'The solution' }[outcome];
    return (
      <>
        <p className="flex items-center gap-2 text-[1.12rem] font-bold"><OutcomeMark result={outcome} size={26} />{title}{outcome !== 'bad' && <span className="num ml-auto text-sm font-semibold text-muted" data-say="">{timeText(ms)}</span>}</p>
        {remark && <p className="mt-1">{remark}</p>}
        <p className="mt-1 text-muted" data-say="">{forced ? 'Click a move below to see what else Black could have done.' : 'It is the only way. Go through it with the arrow keys or by clicking the moves.'}</p>
      </>
    );
  }
  const good = p.line.findIndex((m, i) => steps[i]?.uci !== m);
  const square = hint && piecesOf(steps.at(-1)?.fen ?? startOf(p)).get(hint.from);
  return (
    <>
      <div data-say={steps.length ? '' : taskText(p)}>
        <Turn side={turn}>{!forced && steps.length > 0 && <span className="num ml-auto text-sm font-semibold text-muted">{progress(p, steps.length)}</span>}</Turn>
        <p className="mt-1">{!steps.length ? taskText(p) : forced && phase === 'think' ? <>Right. Black answered <strong><San san={last!.san} size={15} /></strong>. What now?</> : taskText(p)}</p>
      </div>
      {astray && <p className="mt-2 flex items-start gap-2 text-muted"><Icon name="hint" size={18} className="mt-0.5" />{good === 0 ? 'The first move is another one.' : `The first ${good === 1 ? 'move is' : `${good} moves are`} right, the next one isn’t.`}</p>}
      {hints > 0 && hint && square && <p className="mt-2 flex items-center gap-2 text-muted"><Icon name="hint" size={18} />{hints === 1 ? `Look at the ${pieceName(square[1])} on ${hint.from}.` : `The ${pieceName(square[1])} belongs on ${hint.to}.`}</p>}
    </>
  );
}

/** Where a proof game has to end. */
const Target = ({ p }: { p: Problem }) => (
  <section aria-label="Where the game has to end" className="grid justify-items-center gap-1.5">
    <h2 className="text-[1.05rem] flat:text-sm flat:text-muted">The game has to end here</h2>
    <div className="w-full max-w-[17rem]"><Board fen={p.fen} still description="The position to reach" /></div>
  </section>
);

/** The moves so far. Once it is over, a click goes to the position after a move. */
function Line({ p }: { p: Problem }) {
  const { steps, at, phase, go } = useProblem();
  const done = phase === 'done';
  return (
    <section aria-label="Moves" className="flex items-center gap-1">
      {done && <button type="button" className="btn btn-icon" aria-label="Back one move" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="prev" /></button>}
      <ol className="flex flex-1 flex-wrap items-center justify-center gap-x-1 gap-y-0.5 text-[0.95rem]">
        {steps.map((s, i) => {
          const number = numberAt(p, i);
          return (
            <li key={i} className="flex items-center">
              {number && <span className="num mr-1 text-muted">{number}</span>}
              {done ? <button type="button" onClick={() => go(i + 1)} aria-current={at === i + 1 ? 'step' : undefined} className="rounded px-1.5 py-0.5 font-semibold hover:bg-raised aria-[current=step]:bg-chosen"><San san={s.san} /></button> : <span className="px-1 font-semibold"><San san={s.san} /></span>}
            </li>
          );
        })}
      </ol>
      {done && <button type="button" className="btn btn-icon" aria-label="Forward one move" disabled={at === steps.length} onClick={() => go(at + 1)}><Icon name="next" /></button>}
    </section>
  );
}

const MOVE = 'rounded px-1.5 py-0.5 text-left hover:bg-raised';

/** Everything the other side can try, and what answers it. */
function Variations({ p }: { p: Problem }) {
  const { steps, node, expansion, misses, explore, go } = useProblem();
  const before = steps[node - 1];
  if (!expansion) return null;
  const { replies, threat, answers } = expansion;
  /** Goes to the position of these variations first, then plays the moves. */
  const visit = (...ucis: string[]) => () => {
    go(node);
    for (const uci of ucis) explore(uci);
  };
  const number = Math.ceil(node / 2);
  return (
    <section aria-label="All variations" className="grid gap-2">
      <h2 className="text-[1.05rem]">{node && before ? <>After <San san={`${number}${node % 2 ? '. ' : '... '}${before.san}`} size={16} /></> : 'From the start'}</h2>
      {threat && <p className="text-muted">White threatens <strong className="text-ink"><San san={threat.san} size={15} /></strong>.</p>}
      {node % 2 === 1 ? (
        <ul className="grid gap-0.5 text-[0.95rem]">
          {replies.map((r) => (
            <li key={r.uci} className="flex flex-wrap items-center gap-x-2">
              <button type="button" className={`${MOVE} num min-w-20`} onClick={visit(r.uci)}><span className="text-muted">{number}...</span> <San san={r.san} /></button>
              {r.answers.map((x) => <button key={x.uci} type="button" className={`${MOVE} font-bold`} onClick={visit(r.uci, x.uci)}><San san={x.san} /></button>)}
            </li>
          ))}
        </ul>
      ) : answers.length > 0 && (
        <p className="flex flex-wrap items-center gap-1 text-[0.95rem]"><span className="text-muted">White plays</span>{answers.map((x) => <button key={x.uci} type="button" className={`${MOVE} font-bold`} onClick={visit(x.uci)}><San san={x.san} /></button>)}</p>
      )}
      {node === 1 && misses.length > 0 && (
        <p className="text-muted">Nearly: {misses.map((m, i) => <span key={m.move.uci} className="whitespace-nowrap">{i > 0 && ', '}<San san={m.move.san} size={14} />, but <San san={m.reply.san} size={14} /></span>)}.</p>
      )}
      {p.n > 2 && node === 1 && <p className="text-sm text-muted">Click a move to see how it goes on.</p>}
    </section>
  );
}

/** Pieces and rules that not everyone knows. */
function Unusual({ p }: { p: Problem }) {
  const pieces = fairyIn(p.fen);
  const rules = twistsOf(p.twist);
  if (!pieces.length && !rules.length) return null;
  return (
    <section aria-label="How it works" className="grid gap-3 border-t border-line pt-3.5">
      {pieces.map((x) => <PieceGuide key={x.letter} piece={x} small />)}
      {rules.map((r) => <div key={r.name}><h2 className="text-lg">{r.name}</h2><p className="mt-0.5 text-[0.97rem]">{r.text}</p></div>)}
    </section>
  );
}
