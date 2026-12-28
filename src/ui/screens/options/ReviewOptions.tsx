import { useEffect, useState } from 'react';
import { ENGINE, PRESETS } from '@/config/engine';
import { useSettings, type DepthPreset } from '@/store/settings';
import { Pick, Toggle } from '@/ui/common/bits';
import { planEngine } from '@/workers/engine';
import { canThread, tryThreads } from '@/workers/threads';

/** How games are reviewed and what the review board shows. */
export function ReviewOptions() {
  const s = useSettings();
  // Whether threads work is only certain once they were tried.
  const [, setThreaded] = useState(canThread);
  useEffect(() => void tryThreads().then(setThreaded), []);
  const plan = planEngine(s);
  const counts = [1, 2, 3, 4, 6, 8, 12, 16].filter((n) => n <= Math.min(ENGINE.maxWorkers, Math.max(4, plan.cores)));
  return (
    <>
      <Pick<DepthPreset> legend="Usual depth" value={s.preset} onChange={(preset) => s.set({ preset })} options={(Object.keys(PRESETS) as DepthPreset[]).map((p) => [p, `${PRESETS[p].label}, depth ${PRESETS[p].depth}`])} />
      <Toggle id="auto-review" label="Review a game as soon as it is opened" checked={s.autoReview} onChange={(autoReview) => s.set({ autoReview })} />
      <Toggle id="eval-bar" label="Evaluation bar" checked={s.evalBar} onChange={(evalBar) => s.set({ evalBar })} />
      <Toggle id="best-arrow" label="Arrow for the best move" checked={s.bestArrow} onChange={(bestArrow) => s.set({ bestArrow })} />
      <Toggle id="threat-arrow" label="Arrow for the opponent's threat" checked={s.threatArrow} onChange={(threatArrow) => s.set({ threatArrow })} />
      <Toggle id="debug" label="Show why each move got its label" hint="Opens the table of checks and numbers under the coach" checked={s.debug} onChange={(debug) => s.set({ debug })} />
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label><span className="label">Engine workers</span>
          <select className="field" value={s.workers} onChange={(e) => s.set({ workers: Number(e.target.value) })}>
            <option value={0}>Automatic</option>
            {counts.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label><span className="label">Threads per worker</span>
          <select className="field" value={plan.threaded ? s.threads : 0} disabled={!plan.threaded} onChange={(e) => s.set({ threads: Number(e.target.value) })}>
            <option value={0}>One, the fastest for whole games</option>
            {counts.filter((n) => n > 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-2 text-sm text-muted">
        Reviews will use {plan.workers} {plan.workers === 1 ? 'worker' : 'workers'} with {plan.threads} {plan.threads === 1 ? 'thread' : 'threads'} each, on {plan.cores} cores.
        {plan.threaded ? '' : ' More threads are not available right now.'}
      </p>
    </>
  );
}
