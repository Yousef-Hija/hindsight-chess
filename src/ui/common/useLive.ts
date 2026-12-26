import { useEffect, useState } from 'react';
import { ENGINE } from '@/config/engine';
import { terminalEval, terminalScore } from '@/core/engine/terminal';
import type { PositionEval } from '@/core/review/types';
import { liveEngine } from '@/workers/engine';
import { evalCache } from '@/workers/services';

export interface LiveState {
  /** Null until the first line arrives for this position. */
  result: PositionEval | null;
  nps: number;
  running: boolean;
  error: string | null;
}

const EMPTY: LiveState = { result: null, nps: 0, running: false, error: null };

/** Analyses whatever position is shown, keeping the last known result for it on screen while it deepens. */
export function useLive(fen: string | null, { enabled, multipv = ENGINE.multipv, depth = ENGINE.liveDepth }: { enabled: boolean; multipv?: number; depth?: number }): LiveState {
  const [state, setState] = useState<LiveState & { fen: string | null }>({ ...EMPTY, fen: null });
  useEffect(() => {
    if (!enabled || !fen) {
      setState({ ...EMPTY, fen });
      return;
    }
    const over = terminalScore(fen);
    if (over) {
      setState({ ...EMPTY, fen, result: terminalEval(fen, over) });
      return;
    }
    let live = true;
    setState({ ...EMPTY, fen, running: true });
    void evalCache().then(async (cache) => {
      await cache.warm([fen]);
      const known = cache.best(fen);
      if (live && known && known.multipv >= multipv) setState((s) => (s.result ? s : { ...s, result: known }));
    });
    // A short wait, so stepping quickly through moves doesn't start a search for each one.
    const t = setTimeout(() => {
      liveEngine
        .analyse({
          fen, depth, multipv,
          onUpdate: (e, info) => {
            if (!live) return;
            // Shallow first iterations would only flicker over a better cached line.
            setState((s) => ({ fen, error: null, running: true, nps: info.nps, result: s.result && s.result.depth > e.depth ? s.result : e }));
          },
        })
        .then((e) => live && setState((s) => ({ ...s, running: false, result: e ?? s.result })))
        .catch((e: unknown) => live && setState((s) => ({ ...s, running: false, error: e instanceof Error ? e.message : 'The engine stopped' })));
    }, 90);
    return () => {
      live = false;
      clearTimeout(t);
      liveEngine.stop();
    };
  }, [fen, enabled, multipv, depth]);
  // The render between a position change and the effect must not show the old position's lines.
  return state.fen === fen ? state : EMPTY;
}
