import { abortError } from '../engine/client';
import type { EvalCache } from '../engine/cache';
import { terminalEval, terminalScore } from '../engine/terminal';
import type { SearchRequest } from '../engine/client';
import type { PositionEval } from './types';

export interface Searcher {
  /** How many searches run at the same time. */
  readonly size?: number;
  run(request: SearchRequest): Promise<PositionEval>;
}

export interface Want {
  fen: string;
  depth: number;
  multipv: number;
  capMs?: number;
}

/**
 * Evaluates positions through the cache and the pool. Every finished position is stored at once, so
 * cancelling loses nothing and running again picks up where it stopped.
 */
export async function evaluateAll(
  wants: readonly Want[],
  deps: { pool: Searcher; cache: EvalCache },
  options: { signal?: AbortSignal; onDone?: (index: number, e: PositionEval, cached: boolean) => void } = {},
): Promise<PositionEval[]> {
  const { signal, onDone } = options;
  await deps.cache.warm(wants.map((w) => w.fen));
  const pending = new Map<string, Promise<PositionEval>>();
  const results = await Promise.allSettled(
    wants.map(async (w, i) => {
      if (signal?.aborted) throw abortError();
      const over = terminalScore(w.fen);
      if (over) {
        const e = terminalEval(w.fen, over);
        onDone?.(i, e, true);
        return e;
      }
      const cached = deps.cache.peek(w.fen, w.depth, w.multipv);
      if (cached) {
        onDone?.(i, cached, true);
        return cached;
      }
      // Repeated positions in one game share a single search.
      const key = `${w.fen.split(' ').slice(0, 4).join(' ')}|${w.depth}|${w.multipv}`;
      let search = pending.get(key);
      if (!search) {
        search = deps.pool.run({ fen: w.fen, depth: w.depth, multipv: w.multipv, capMs: w.capMs, signal }).then(async (e) => {
          await deps.cache.put(e);
          return e;
        });
        pending.set(key, search);
      }
      const e = { ...(await search), fen: w.fen };
      onDone?.(i, e, false);
      return e;
    }),
  );
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (signal?.aborted) throw abortError();
  if (failed) throw failed.reason;
  return results.map((r) => (r as PromiseFulfilledResult<PositionEval>).value);
}
