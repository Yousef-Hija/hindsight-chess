import { useEffect, type ReactNode } from 'react';
import { playMove } from '@/audio/sound';
import { plural } from '@/core/plural';
import { endingFeat, endingOf, ENDINGS, QUIZ, taskOf, type Ending } from '@/core/endgames/catalog';
import { pieceName } from '@/core/problems/pieces';
import { openAnalysis } from '@/store/analysis';
import { endgameBoard, useEndgame } from '@/store/endgame';
import { useFeats } from '@/store/feats';
import { navigate, redirect, useCameFrom } from '@/store/route';
import { Board, type SquareMark } from '@/ui/board/Board';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { useRemark } from '@/ui/common/aloud';
import { Says } from '@/ui/common/Coach';
import { Empty, Glyph, NavArt } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART } from '@/ui/common/navArt';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton } from '@/ui/common/Voice';
import { San } from '@/ui/panels/San';
import { ART } from '@/ui/puzzles/art';
import { ENDING_SPREAD } from '@/ui/puzzles/EndgamePages';
import { LevelTag } from '@/ui/puzzles/LevelTag';
import { OutcomeMark } from '@/ui/puzzles/PuzzleCard';
import { WinOrDraw } from '@/ui/puzzles/WinOrDraw';
import { timeText } from '@/ui/puzzles/words';
import { THREAT_COLOR } from '@/ui/training/solverBoard';

const HINT_COLOR = '#ffd22e';

/** One ending, by its id. */
export default function EndgameScreen({ id }: { id: string }) {
  useEffect(() => void useFeats.getState().load(), []);
  if (id === QUIZ.id) return <WinOrDraw />;
  const e = endingOf(id);
  if (!e) return <Empty main title="There is no such ending" action={<button type="button" className="btn btn-solid" onClick={() => redirect({ screen: 'puzzles', id: 'endgames' })}>All endings</button>}>The link may be incomplete.</Empty>;
  return <Play key={e.id} ending={e} />;
}

/** The next ending of the list that hasn't gone well yet, or simply the next one. */
function nextEnding(e: Ending): string {
  const { feats } = useFeats.getState();
  const at = ENDINGS.indexOf(e);
  const order = [...ENDINGS.slice(at + 1), ...ENDINGS.slice(0, at)];
  return (order.find((x) => feats.get(endingFeat(x.id))?.best !== 'good') ?? order[0]).id;
}

function Play({ ending: e }: { ending: Ending }) {
  const s = useEndgame();
  useEffect(() => {
    useEndgame.getState().load(e);
    return () => useEndgame.getState().load(null);
  }, [e]);
  const ready = s.ending === e;
  const phase = ready ? s.phase : 'load';
  const done = phase === 'done';
  const stages = e.random?.stages ?? [];
  const rating = stages[ready ? s.stage : stages.length - 1]?.rating ?? e.rating;
  const view = (ready && endgameBoard(s)) || { fen: e.fen, lastMove: null };
  const next = () => navigate({ screen: 'endgame', id: nextEnding(e) });
  const analyse = () => s.start && openAnalysis(s.start.fen, e.side, s.steps.map((x) => x.uci));
  const onward = e.random ? s.another : next;
  const from = useCameFrom();
  const leave = () => navigate(from?.back ?? { screen: 'puzzles', id: 'endgames' });
  useKeys({
    h: s.ask, b: s.back, s: s.show, r: s.again, n: () => done && next(), ' ': () => (done ? onward() : phase === 'slip' && s.retry()), a: () => done && analyse(),
    ArrowLeft: () => (done ? s.go(s.at - 1) : s.back()), ArrowRight: () => s.go(s.at + 1), ArrowUp: () => s.go(0), ArrowDown: () => s.go(s.steps.length), Escape: leave,
  });

  const { hint, hints, slip } = s;
  const marks: SquareMark[] = ready && hint && phase === 'think' ? [{ square: hint.from, color: HINT_COLOR }, ...(hints > 1 ? [{ square: hint.to, color: HINT_COLOR, kind: 'ring' as const }] : [])] : [];
  const reply = phase === 'slip' ? slip?.reply : null;
  const undo = !!slip && slip.end !== 'fifty' && slip.end !== 'repetition';
  return (
    <BoardLayout orientation={e.side} board={
      <Board fen={view.fen} orientation={e.side} lastMove={view.lastMove} label={phase === 'slip' && !s.error ? 'mistake' : done && s.at === s.steps.length && s.outcome !== 'bad' ? 'best' : null} marks={marks}
        arrows={reply ? [{ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), color: THREAT_COLOR }] : []} movable={phase === 'think' ? e.side : 'none'} onMove={s.play} onIllegal={() => playMove('illegal')} />
    }>
      <PanelHead art={ART.endgames} title={e.name} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="Close" title="Close" onClick={leave}><Icon name="close" /></button>} right={<SpeechButton place="puzzles" />} />
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-3.5 p-4 roomy:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <LevelTag rating={rating} spread={ENDING_SPREAD} estimate />
          {ready && s.start?.n != null && e.goal === 'mate' && <span className="num text-sm text-muted">Shortest way: mate in {s.start.n}</span>}
        </div>
        <Says live aloud="puzzles"><Message e={e} ready={ready} /></Says>
        {ready && s.steps.length > 0 && <Moves e={e} />}
        {stages.length > 1 && (
          <div role="group" aria-label="Where to start" className="grid auto-cols-fr grid-flow-col gap-1.5">
            {stages.map((x, i) => (
              <button key={x.name} type="button" className="chip h-auto! flex-col gap-0! px-1! py-1.5! leading-tight" aria-pressed={ready && s.stage === i} onClick={() => s.load(e, i)}>
                {x.name}<span className="num text-xs font-normal text-muted">{x.from}–{x.to} moves</span>
              </button>
            ))}
          </div>
        )}
        {e.secret && !done ? null : <Method e={e} />}
        {done && e.by && <p className="text-muted">By {e.by}</p>}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        {done ? (
          <>
            {from && <button type="button" className="btn btn-solid flex-1" onClick={leave}>{from.name}</button>}
            <button type="button" className={`btn flex-1 ${from ? '' : 'btn-solid'}`} onClick={onward}>{e.random ? 'Another position' : 'Next ending'}</button>
            <button type="button" className="btn" onClick={s.again}><Icon name="refresh" size={17} />Again</button>
            <button type="button" className="btn btn-icon" aria-label="Analyse" title="Analyse" onClick={analyse}><NavArt svg={NAV_ART.analysis!} size={20} /></button>
          </>
        ) : phase === 'slip' ? (
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={undo ? s.retry : s.again}>{s.error ? 'Try again' : undo ? 'Take it back' : 'Start again'}</button>
            {undo && <button type="button" className="btn" onClick={s.again}>Start again</button>}
            <button type="button" className="btn" onClick={s.show}>Show me</button>
          </>
        ) : phase === 'show' ? <button type="button" className="btn flex-1" onClick={s.halt}>Stop here</button> : (
          <>
            {s.steps.length > 1 && <button type="button" className="btn btn-icon" aria-label="Take back a move" title="Take back a move" disabled={phase !== 'think'} onClick={s.back}><Icon name="back" size={18} /></button>}
            <button type="button" className="btn flex-1" disabled={phase !== 'think' || s.hints === 2} onClick={s.ask}><Icon name="hint" size={18} />{ready && s.hints ? 'Another hint' : 'Hint'}</button>
            <button type="button" className="btn flex-1" disabled={phase !== 'think'} onClick={s.show}>Show me</button>
          </>
        )}
      </div>
    </BoardLayout>
  );
}

const BY_RULE = {
  stalemate: 'Stalemate. The king isn\'t in check and has nowhere to go, so the game is drawn.',
  repetition: 'The same position for the third time. That is a draw.',
  fifty: '50 moves without a capture or a pawn move. That is a draw.',
  material: 'Nobody has enough left to give mate.',
} as const;
const wayOff = (n: number): string => (n === 1 ? '1 move' : `${n} moves`);

/** What a wrong move has done. */
function slipText(e: Ending, end: string | null, n: number | null): string {
  if (end === 'mated') return 'That is mate against you.';
  if (end && end in BY_RULE) return BY_RULE[end as keyof typeof BY_RULE];
  const enemy = e.side === 'w' ? 'Black' : 'White';
  if (e.goal === 'draw') return `Now ${enemy} wins${n ? `, with mate in ${wayOff(n)} at the latest` : ''}.`;
  return `With best play it is no longer a win.`;
}

const ENDS = {
  queen: 'You have your new piece, and it is safe. The rest is easy.',
  alone: 'The king has nothing left. The rest is easy.',
  held: 'That was long enough. With this defence it stays a draw.',
  ...BY_RULE, mate: '', mated: '',
} as const;

const MOOD = { good: 'great', help: 'good', bad: null } as const;

function Message({ e, ready }: { e: Ending; ready: boolean }): ReactNode {
  const { phase, start, steps, outcome, end, slip, hint, hints, tries, helped, error, ms } = useEndgame();
  const remark = useRemark(phase === 'done' && outcome ? MOOD[outcome] : null, `${start?.fen}`);
  if (!ready || phase === 'load') {
    return (
      <>
        <p className="text-[1.05rem] font-bold" data-say="">{taskOf(e)}</p>
        {error ? <p className="mt-1 text-muted">{error}. <button type="button" className="font-semibold underline underline-offset-3" onClick={() => useEndgame.getState().load(e)}>Try again</button></p> : <p className="mt-1 text-muted" data-say="">Working out every position of this ending. That takes a few seconds, once.</p>}
      </>
    );
  }
  const own = Math.ceil(steps.length / 2);
  const last = steps.at(-1);
  if (phase === 'slip' && slip && last) {
    if (error) return <p className="text-[1.05rem]">{error}. Try once more.</p>;
    const wrong = steps[steps.length - slip.plies] ?? last;
    return (
      <>
        <p className="flex items-center gap-2 text-[1.08rem] font-bold"><OutcomeMark result="bad" size={24} />{slip.end === 'fifty' || slip.end === 'repetition' ? 'A draw' : <span><San san={wrong.san} /> lets it slip</span>}</p>
        <p className="mt-1 text-muted">{slipText(e, slip.end, slip.n)}{slip.reply && <> The answer is <strong className="text-ink"><San san={slip.reply.san} size={15} /></strong>.</>}</p>
      </>
    );
  }
  if (phase === 'show') return <p className="text-[1.05rem]">This is how it goes.</p>;
  if (phase === 'done' && outcome) {
    const shown = outcome === 'bad';
    const extra = end === 'mate' && start?.n != null ? own - start.n : null;
    const title = shown ? 'That is the way' : end === 'mate' ? 'Mate!' : e.goal === 'draw' ? 'Held!' : 'Won!';
    return (
      <>
        <p className="flex items-center gap-2 text-[1.12rem] font-bold">{!shown && <OutcomeMark result={outcome} size={26} />}{title}{!shown && <span className="num ml-auto text-sm font-semibold text-muted" data-say="">{timeText(ms)}</span>}</p>
        {remark && <p className="mt-1">{remark}</p>}
        <p className="mt-1 text-muted">
          {shown ? 'Play it yourself now.' : end === 'mate' && e.goal === 'mate' && extra !== null ? (extra <= 0 ? `In ${wayOff(own)}, the shortest way there is.` : `In ${wayOff(own)}. The shortest way takes ${start!.n}.`) : end === 'mate' ? 'The best end there is.' : end ? ENDS[end] : ''}
          {outcome === 'help' && ` ${tries ? `You took back ${plural(tries, 'move')}.` : helped ? 'You had some help.' : ''}`}
        </p>
      </>
    );
  }
  const mine = steps.at(-2);
  const lost = mine?.lost ?? 0;
  return (
    <>
      <div data-say={steps.length ? '' : undefined}>
        <p className="flex items-center gap-2 text-[1.08rem] font-bold"><Glyph type="k" side={e.side} size={22} />{steps.length ? (phase === 'wait' ? 'Let me see' : 'Your move') : taskOf(e)}
          {steps.length > 0 && <span className="num ml-auto text-sm font-semibold text-muted">{e.goal === 'draw' ? `${own} of ${e.hold}` : `move ${own + (phase === 'wait' ? 0 : 1)}`}</span>}</p>
        <p className="mt-1">
          {!steps.length ? (e.goal === 'draw' ? `Hold on for ${e.hold} moves, or until the rules make it a draw.` : 'You move first.')
            : phase === 'wait' ? (e.goal === 'draw' ? 'Does it still hold?' : 'Does it still win?')
              : e.goal === 'draw' ? 'Still a draw.'
                : e.goal === 'mate' && last?.n != null ? <>{lost > 0 && <><strong><San san={mine!.san} size={15} /></strong> took a detour of {wayOff(lost)}. </>}Mate in {last.n} is possible.</>
                  : 'Still winning.'}
        </p>
      </div>
      {hints > 0 && hint && <p className="mt-2 flex items-center gap-2 text-muted"><Icon name="hint" size={18} />{hints === 1 ? `Move the piece on ${hint.from}.` : `From ${hint.from} to ${hint.to}${hint.promo ? `, and make it a ${pieceName(hint.promo)}` : ''}.`}</p>}
    </>
  );
}

/** The moves so far. Once it is over, a click goes to the position after a move. */
function Moves({ e }: { e: Ending }) {
  const { steps, at, phase, go, start } = useEndgame();
  const done = phase === 'done';
  const black = start!.fen.split(' ')[1] === 'b';
  return (
    <section aria-label="Moves" className="flex items-start gap-1">
      {done && <button type="button" className="btn btn-icon" aria-label="Back one move" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="prev" /></button>}
      <ol className="flex flex-1 flex-wrap items-center gap-x-1 gap-y-0.5 self-center text-[0.95rem]">
        {steps.map((s, i) => {
          const slot = i + (black ? 1 : 0);
          return (
            <li key={i} className="flex items-center">
              {(slot % 2 === 0 || i === 0) && <span className="num mr-1 text-muted">{Math.floor(slot / 2) + 1}{slot % 2 ? '...' : '.'}</span>}
              {done ? <button type="button" onClick={() => go(i + 1)} aria-current={at === i + 1 ? 'step' : undefined} className="rounded px-1 py-0.5 font-semibold hover:bg-raised aria-[current=step]:bg-chosen"><San san={s.san} size={15} /></button> : <span className="px-0.5 font-semibold"><San san={s.san} size={15} /></span>}
              {(s.lost ?? 0) > 0 && <span className="num text-xs font-semibold text-muted" title={`${wayOff(s.lost!)} longer than needed`}>+{s.lost}</span>}
            </li>
          );
        })}
      </ol>
      {done && <button type="button" className="btn btn-icon" aria-label="Forward one move" disabled={at === steps.length} onClick={() => go(at + 1)}><Icon name="next" /></button>}
      <span className="sr-only">{e.name}</span>
    </section>
  );
}

const Method = ({ e }: { e: Ending }) => (
  <section aria-label="How it works" className="border-t border-line pt-3.5">
    <h2 className="text-lg">How it works</h2>
    <ol className="mt-1.5 grid gap-2 text-[0.97rem]">
      {e.steps.map((step, i) => <li key={step} className="grid grid-cols-[1.4rem_1fr] gap-1.5"><span className="num font-bold text-muted">{i + 1}</span><span>{step}</span></li>)}
    </ol>
  </section>
);
