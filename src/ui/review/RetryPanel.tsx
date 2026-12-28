import { useEffect, useMemo, useState } from 'react';
import { LABELS } from '@/config/labels';
import type { GameReview } from '@/core/review/types';
import { moveName, retryable } from '@/core/review/view';
import { mistakeExercise } from '@/core/training/exercise';
import { answersOf } from '@/core/training/puzzles';
import { gradeFor } from '@/core/training/solver';
import type { ColorChar, GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSolver } from '@/store/solver';
import { useTraining } from '@/store/training';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';
import { OwnLevel } from '@/ui/training/OwnLevel';
import { SolverButtons, SolverFeedback, useFinished } from '@/ui/training/SolverView';

const NAME: Record<ColorChar, string> = { w: 'White', b: 'Black' };
type Outcome = 'solved' | 'helped';

/** Find a better move than the one played, with hints and the solution. */
export function RetryPanel({ game, review }: { game: GameRecord; review: GameReview }) {
  const retry = useSession((s) => s.retry);
  const { startRetry, setMode } = useSession.getState();
  const { status, hints, misses, exercise, again } = useSolver();
  const finished = useFinished();
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const color = retry?.color ?? 'w';
  const list = useMemo(() => {
    const all = retryable(review, color);
    return retry && !all.includes(retry.index) ? [...all, retry.index].sort((a, b) => a - b) : all;
  }, [review, color, retry]);
  const index = retry?.index;
  const mistake = useMemo(() => (index === undefined ? null : mistakeExercise(game, review, index)), [game, review, index]);
  const puzzle = useMemo(() => (mistake?.lines.length ? { exercise: mistake, answers: answersOf(mistake), index: index! } : null), [mistake, index]);
  useEffect(() => {
    useSolver.getState().load(mistake);
  }, [mistake]);
  useEffect(() => () => useSolver.getState().load(null), []);
  useEffect(() => {
    // The first result stands: solving it again after seeing the answer doesn't count.
    if (index === undefined || !finished || outcomes[index] || !exercise?.id.endsWith(`:${index}`)) return;
    const grade = gradeFor({ solved: status === 'judged', hints, misses });
    setOutcomes((o) => ({ ...o, [index]: grade === 'again' ? 'helped' : 'solved' }));
    // The same position waits in training, so it learns from this too.
    useTraining.getState().record(exercise.id, grade);
  }, [finished, status, index, hints, misses, outcomes, exercise]);

  const sides = (
    <div className="flex gap-1" role="group" aria-label="Whose mistakes">
      {(['w', 'b'] as const).map((c) => <button key={c} type="button" className="chip min-h-8!" aria-pressed={color === c} onClick={() => startRetry(undefined, c)}>{NAME[c]}</button>)}
    </div>
  );
  if (index === undefined || !list.length)
    return (
      <div className="grid gap-3 p-4">
        <div className="flex items-center justify-between"><h2 className="text-lg">Nothing to retry</h2>{sides}</div>
        <p>{NAME[color]} made no mistakes here that call for a second try.</p>
      </div>
    );
  const m = review.moves[index];
  const at = list.indexOf(index);
  const done = list.filter((i) => outcomes[i]).length;
  const next = list.find((i, k) => k > at && !outcomes[i]) ?? list.find((i) => !outcomes[i] && i !== index);
  return (
    <div className="grid content-start gap-3 px-4 py-3 md:gap-4 md:py-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg">Mistake {at + 1} of {list.length}</h2>
        {sides}
      </div>
      <ol className="flex flex-wrap gap-1.5" aria-label="Progress">
        {list.map((i) => (
          <li key={i}>
            <button type="button" onClick={() => startRetry(i)} aria-current={i === index ? 'step' : undefined} aria-label={`${moveName(review, i)}${outcomes[i] ? `, ${outcomes[i] === 'solved' ? 'solved' : 'solved with help'}` : ''}`}
              className="choice grid size-9 place-items-center">
              {outcomes[i] === 'solved' ? <Icon name="check" size={18} /> : outcomes[i] === 'helped' ? <Icon name="hint" size={18} /> : <LabelIcon id={review.moves[i].label} size={18} />}
            </button>
          </li>
        ))}
      </ol>
      <SolverFeedback place="review" question={
        <>
          <p className="flex flex-wrap items-center gap-x-1.5 text-[1.05rem]"><San san={moveName(review, index)} /> {LABELS[m.label].phrase.replace(/^is |^was /, 'was ')}.</p>
          <p className="mt-1 text-[1.05rem] font-semibold">Find a better move for {NAME[m.color]}.</p>
        </>
      } />
      {puzzle && <OwnLevel puzzle={puzzle} game={game} />}
      <SolverButtons done={
        <>
          {next !== undefined ? <button type="button" className="btn btn-solid flex-1" onClick={() => startRetry(next)}>Next mistake</button>
            : <button type="button" className="btn btn-solid flex-1" onClick={() => setMode('summary')}>Back to the report</button>}
          <button type="button" className="btn" onClick={again}>Try again</button>
        </>
      } />
      {done === list.length && (
        <p className="rounded-lg bg-raised px-3 py-2">All done: {list.filter((i) => outcomes[i] === 'solved').length} of {list.length} solved without the answer.</p>
      )}
    </div>
  );
}
