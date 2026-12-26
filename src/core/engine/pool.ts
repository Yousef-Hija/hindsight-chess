import type { PositionEval } from '../review/types';
import { abortError, EngineClient, isAbort, type SearchRequest } from './client';

interface Job {
  request: SearchRequest;
  resolve: (e: PositionEval) => void;
  reject: (e: unknown) => void;
  attempts: number;
  onAbort?: () => void;
}

/**
 * Runs searches on several engines at once. Each worker takes a different position, which scales far
 * better than throwing every thread at one position after another.
 */
export class EnginePool {
  private readonly idle: EngineClient[] = [];
  private readonly all = new Set<EngineClient>();
  private readonly queue: Job[] = [];
  private closed = false;

  constructor(private readonly create: () => EngineClient, readonly size: number) {}

  run(request: SearchRequest): Promise<PositionEval> {
    if (this.closed) return Promise.reject(new Error('Engine pool is closed'));
    if (request.signal?.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const job: Job = { request, resolve, reject, attempts: 0 };
      if (request.signal) {
        // Still queued when cancelled: drop it. Once running, the client handles the signal.
        job.onAbort = () => {
          const i = this.queue.indexOf(job);
          if (i < 0) return;
          this.queue.splice(i, 1);
          reject(abortError());
        };
        request.signal.addEventListener('abort', job.onAbort, { once: true });
      }
      this.queue.push(job);
      this.pump();
    });
  }

  private pump(): void {
    while (this.queue.length) {
      let engine = this.idle.pop();
      if (!engine) {
        if (this.all.size >= this.size) return;
        engine = this.create();
        this.all.add(engine);
      }
      void this.work(engine, this.queue.shift()!);
    }
  }

  private async work(engine: EngineClient, job: Job): Promise<void> {
    if (job.onAbort) job.request.signal?.removeEventListener('abort', job.onAbort);
    try {
      job.attempts++;
      const result = await engine.search(job.request);
      this.release(engine);
      job.resolve(result);
    } catch (e) {
      if (engine.broken) {
        this.all.delete(engine);
        engine.dispose();
        // A crashed worker costs one retry on a fresh engine, not the whole review.
        if (!this.closed && job.attempts < 2 && !job.request.signal?.aborted) {
          this.queue.unshift(job);
          this.pump();
          return;
        }
      } else this.release(engine);
      job.reject(isAbort(e) || !job.request.signal?.aborted ? e : abortError());
      this.pump();
    }
  }

  private release(engine: EngineClient): void {
    if (this.closed) {
      engine.dispose();
      return;
    }
    this.idle.push(engine);
    this.pump();
  }

  dispose(): void {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(abortError());
    for (const e of this.all) e.dispose();
    this.all.clear();
    this.idle.length = 0;
  }
}
