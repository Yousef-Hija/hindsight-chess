import { useEffect, type ReactNode } from 'react';
import type { Place } from '@/audio/speech';
import { parseFen, parseSquare, PIECE_NAMES, typeOf } from '@/core/chess/position';
import { lineText, playUcis, sanOf } from '@/core/chess/replay';
import { mark } from '@/core/coach/say';
import { solved } from '@/core/training/solver';
import { useSolver, verdictLabel } from '@/store/solver';
import { liveEngine } from '@/workers/engine';
import { useRemark } from '@/ui/common/aloud';
import { Says } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

/** True once the exercise is over: solved, or the answer was shown. */
export const isFinished = (s: ReturnType<typeof useSolver.getState>): boolean => s.status === 'shown' || (s.status === 'judged' && s.attempt !== null && solved(s.attempt.verdict));
export const useFinished = (): boolean => useSolver(isFinished);

const MOOD = { best: 'great', right: 'good', close: 'inaccuracy', wrong: 'inaccuracy' } as const;

/** The question with its hints, then the verdict on an answer. `bait` are moves that fall into a trap. */
export function SolverFeedback({ question, place, bait = [] }: { question: ReactNode; place: Place; bait?: string[] }) {
  const { exercise: e, status, attempt, hints, error } = useSolver();
  const finished = useFinished();
  const remark = useRemark(status === 'judged' && attempt ? MOOD[attempt.verdict] : null, `${e?.id} ${attempt?.uci}`);
  useEffect(() => liveEngine.warm(), []);
  if (!e) return null;
  const best = e.lines[0]?.pv[0];
  const from = best?.slice(0, 2);
  const piece = from ? PIECE_NAMES[typeOf(parseFen(e.fen).board[parseSquare(from)])] : '';
  const after = attempt ? playUcis(attempt.fen, attempt.reply.slice(0, 5)).map((x) => x.san) : [];
  const wrong = attempt && bait.includes(attempt.uci) ? 'falls into the trap' : attempt?.uci === e.avoid ? 'is what was played' : 'does not work';
  return (
    <Says live aloud={place}>
      {status === 'trying' && (
        <>
          {question}
          {hints > 0 && best && <p className="mt-2 flex items-center gap-2 text-muted"><Icon name="hint" size={18} />{hints === 1 ? `Look at the ${piece} on ${from}.` : `The ${piece} belongs on ${best.slice(2, 4)}.`}</p>}
          {error && <p role="alert" className="mt-2 text-danger">{error}. Try the move again.</p>}
        </>
      )}
      {status === 'checking' && attempt && <p className="text-[1.05rem]" data-say="">Checking <San san={attempt.san} /></p>}
      {(status === 'judged' || status === 'shown') && attempt && (
        <>
          <p className="flex items-center gap-2 text-[1.08rem] font-bold"><LabelIcon id={status === 'shown' ? 'best' : verdictLabel[attempt.verdict]} size={26} />
            <span className="flex flex-wrap items-center gap-x-1.5"><San san={attempt.san} />
              {status === 'shown' ? 'was the move' : { best: 'is the best move', right: 'works too', close: 'is better, but there is more', wrong }[attempt.verdict]}</span>
          </p>
          {remark && <p className="mt-1">{remark}</p>}
          {after.length > 0 && <p className="mt-1.5 text-muted" data-say={finished ? '' : `The answer is ${mark(after[0])}. `}>{finished ? 'Play could go on' : 'The answer is'} {lineText(attempt.fen, after)}</p>}
          {finished && status === 'judged' && attempt.verdict === 'right' && best && <p className="mt-1.5">The engine's first choice was <San san={sanOf(e.fen, best)} />.</p>}
        </>
      )}
    </Says>
  );
}

/** Hint, answer and try again. `done` replaces them once the exercise is over. */
export function SolverButtons({ done }: { done: ReactNode }) {
  const { status, hints, hint, show, again } = useSolver();
  const finished = useFinished();
  if (finished) return <div className="flex flex-wrap gap-2">{done}</div>;
  const checking = status === 'checking';
  return (
    <div className="flex flex-wrap gap-2">
      {status === 'judged' ? (
        <>
          <button type="button" className="btn btn-solid flex-1" onClick={again}>Try again</button>
          <button type="button" className="btn" onClick={show}>Show the answer</button>
        </>
      ) : (
        <>
          <button type="button" className="btn flex-1" disabled={hints === 2 || checking} onClick={hint}><Icon name="hint" size={18} />{hints ? 'Another hint' : 'Hint'}</button>
          <button type="button" className="btn flex-1" disabled={checking} onClick={show}>Show the answer</button>
        </>
      )}
    </div>
  );
}
