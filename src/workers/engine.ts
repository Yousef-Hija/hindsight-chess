/** Browser side of the engine: picks a build for this device and hands out workers. */
import { ENGINE } from '@/config/engine';
import { EngineClient, isAbort, type SearchRequest, type Transport } from '@/core/engine/client';
import { EnginePool } from '@/core/engine/pool';
import type { PositionEval } from '@/core/review/types';
import { useSettings } from '@/store/settings';

const asset = (file: string): string => new URL(`engine/${file}`, document.baseURI).href;

/** SharedArrayBuffer, and so the threaded build, needs a cross-origin isolated page. */
export const canThread = (): boolean => typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated === true;

export function workerTransport(threaded: boolean): Transport {
  const worker = new Worker(asset(threaded ? 'stockfish-19-lite.js' : 'stockfish-19-lite-single.js'));
  let onLine: (l: string) => void = () => {};
  let onError: (e: Error) => void = () => {};
  worker.onmessage = (e: MessageEvent) => {
    if (typeof e.data === 'string') for (const line of e.data.split('\n')) onLine(line.trim());
  };
  worker.onerror = (e) => {
    e.preventDefault();
    onError(new Error(e.message || 'The engine could not start'));
  };
  return {
    post: (line) => worker.postMessage(line),
    onLine: (h) => (onLine = h),
    onError: (h) => (onError = h),
    terminate: () => worker.terminate(),
  };
}

export interface EnginePlan {
  cores: number;
  /** Engines working on different positions at once. */
  workers: number;
  /** Search threads inside each of them. */
  threads: number;
  /** Threads for the single live-analysis engine. */
  liveThreads: number;
  threaded: boolean;
}

export function planEngine(settings: { workers: number; threads: number }, device = { cores: navigator.hardwareConcurrency || 4, phone: matchMedia('(pointer: coarse) and (max-width: 900px)').matches, threaded: canThread() }): EnginePlan {
  const { cores, phone, threaded } = device;
  const threads = threaded ? Math.min(Math.max(1, settings.threads || 1), Math.max(1, cores)) : 1;
  // Leave one core for the page. Phones also throttle and have less memory to share.
  const auto = Math.max(1, Math.min(phone ? 3 : 8, Math.floor((cores - 1) / threads)));
  const workers = Math.min(ENGINE.maxWorkers, settings.workers || auto);
  return { cores, workers, threads, liveThreads: threaded ? Math.max(1, Math.min(phone ? 2 : 8, cores - 1)) : 1, threaded };
}

export const createEngine = (threads: number, hashMb: number): EngineClient => new EngineClient(workerTransport(threads > 1), { threads, hashMb });

let pool: { pool: EnginePool; key: string } | null = null;

/** The shared review pool. Rebuilt when the worker settings change. */
export function reviewPool(): EnginePool {
  const plan = planEngine(useSettings.getState());
  const key = `${plan.workers}x${plan.threads}`;
  if (pool && pool.key !== key) {
    pool.pool.dispose();
    pool = null;
  }
  if (!pool) {
    pool = { key, pool: new EnginePool(() => createEngine(plan.threads, ENGINE.hashMb), plan.workers) };
    share();
  }
  return pool.pool;
}

/** Cores that something more urgent needs for a moment. */
let claimed = 0;
const share = (): void => pool?.pool.limit(claimed ? pool.pool.size - claimed + 1 : pool.pool.size);

/** Reviews step back while something else needs this many cores, and get them back with 0. */
export function claimCores(cores: number): void {
  if (cores === claimed) return;
  claimed = cores;
  share();
}

/** Games are being reviewed right now, so everything else is slower than it could be. */
export const reviewing = (): boolean => (pool?.pool.working ?? 0) > 0;

/** Frees the workers' memory once reviews are finished. */
export function releaseReviewPool(): void {
  pool?.pool.dispose();
  pool = null;
}

/** One engine that always works on the latest question asked. */
export class LiveEngine {
  private engine: EngineClient | null = null;
  private control: AbortController | null = null;
  private tail: Promise<unknown> = Promise.resolve();

  /** Starts the engine, so the first question doesn't have to wait for it. */
  warm(): void {
    if (!this.engine || this.engine.broken) this.engine = createEngine(planEngine(useSettings.getState()).liveThreads, ENGINE.liveHashMb);
  }

  /** Resolves with the final evaluation, or null when a newer request replaced this one. */
  analyse(request: Omit<SearchRequest, 'signal'>): Promise<PositionEval | null> {
    this.control?.abort();
    const control = new AbortController();
    this.control = control;
    const run = async (): Promise<PositionEval | null> => {
      if (control.signal.aborted) return null;
      this.warm();
      try {
        return await this.engine!.search({ ...request, signal: control.signal, onUpdate: (e, i) => !control.signal.aborted && request.onUpdate?.(e, i) });
      } catch (e) {
        if (isAbort(e) || control.signal.aborted) return null;
        throw e;
      }
    };
    const result = this.tail.then(run, run);
    this.tail = result.catch(() => {});
    return result;
  }

  stop(): void {
    this.control?.abort();
    this.control = null;
  }

  dispose(): void {
    this.stop();
    this.engine?.dispose();
    this.engine = null;
  }
}

export const liveEngine = new LiveEngine();
