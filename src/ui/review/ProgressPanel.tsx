import { useMemo } from 'react';
import { PRESETS } from '@/config/engine';
import { timeLeft, type ReviewStage } from '@/core/review/progress';
import type { GameRecord } from '@/core/types';
import { useReviews } from '@/store/reviews';
import { useSettings, type DepthPreset } from '@/store/settings';
import { EvalGraph } from '@/ui/charts/EvalGraph';
import { Progress } from '@/ui/common/bits';

const STAGES: Record<ReviewStage, string> = {
  evaluate: 'Reading every position',
  recheck: 'Looking twice at the sharp moments',
  replies: 'Testing how people would reply',
  finish: 'Writing it up',
};

/** Start, progress, cancel and resume for the review of one game. */
export function ProgressPanel({ game }: { game: GameRecord }) {
  const job = useReviews((s) => s.jobs[game.id]);
  const ahead = useReviews((s) => s.queue.indexOf(game.id));
  const { start, cancel } = useReviews.getState();
  const { preset, set } = useSettings();
  const scores = job?.scores;
  const points = useMemo(() => (scores ?? []).map((score, i) => ({ score, name: i ? game.moves[i - 1].san : 'Start' })), [scores, game]);
  if (job?.state === 'running' || job?.state === 'queued') {
    const p = job.progress;
    return (
      <div className="grid gap-4 p-4" aria-live="polite">
        <div>
          <h2 className="text-xl">Reviewing this game</h2>
          <p className="mt-1 text-muted">
            {job.state === 'queued' ? (ahead > 0 ? `Waiting for ${ahead} other ${ahead === 1 ? 'game' : 'games'}` : 'Starting the engine') : p ? STAGES[p.stage] : 'Starting the engine'}
          </p>
        </div>
        <EvalGraph points={points.length ? points : [{ score: null, name: '' }]} height={110} />
        <div>
          <Progress value={p?.fraction ?? 0} label="Review progress" />
          <p className="num mt-1.5 flex justify-between text-sm text-muted">
            <span>{p && p.total > 0 ? `${p.done} of ${p.total} positions` : ' '}</span>
            <span>{p?.etaMs != null && p.fraction > 0.04 ? timeLeft(p.etaMs) : ''}</span>
          </p>
          {p !== null && p.cached > 2 && <p className="num text-sm text-muted">{p.cached} already known from earlier work</p>}
        </div>
        <button type="button" className="btn" onClick={() => cancel(game.id)}>Cancel</button>
      </div>
    );
  }
  const paused = game.review.state === 'partial' ? game.review : null;
  return (
    <div className="grid gap-4 p-4">
      <div>
        <h2 className="text-xl">{job?.state === 'failed' ? 'The review stopped' : paused ? 'Review paused' : 'Review this game'}</h2>
        <p className="mt-1 text-muted">
          {job?.state === 'failed' ? `${job.error}. Finished positions are saved, so trying again carries on from there.`
            : paused && paused.done ? `${paused.done} of ${paused.total} positions are done and saved.`
              : 'The engine checks every move, then explains the ones that mattered.'}
        </p>
      </div>
      <fieldset>
        <legend className="label">Depth</legend>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PRESETS) as DepthPreset[]).map((id) => (
            <button key={id} type="button" aria-pressed={preset === id} onClick={() => set({ preset: id })} className="rounded-lg border border-line px-2 py-2 text-center hover:border-faint aria-pressed:border-ink aria-pressed:bg-raised">
              <span className="block font-semibold">{PRESETS[id].label}</span>
              <span className="num block text-sm text-muted">{PRESETS[id].hint}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn-solid btn-lg" onClick={() => start(game.id)}>{paused ? 'Resume review' : job?.state === 'failed' ? 'Try again' : 'Start review'}</button>
    </div>
  );
}
