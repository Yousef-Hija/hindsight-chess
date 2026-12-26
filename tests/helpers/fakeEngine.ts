import type { Transport } from '@/core/engine/client';

export interface FakeOptions {
  /** Milliseconds per search. */
  delay?: number;
  /** Produces info lines for a "go" command. */
  info?: (fen: string, go: string) => string[];
  /** Crash on this search number (1-based). */
  crashOn?: number;
}

/** A scriptable UCI engine for testing the client and pool without WASM. */
export class FakeEngine implements Transport {
  static live = 0;
  static peak = 0;
  static searches = 0;
  readonly log: string[] = [];
  private handler: (l: string) => void = () => {};
  private error: (e: Error) => void = () => {};
  private fen = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly o: FakeOptions = {}) {}

  static reset(): void {
    FakeEngine.live = FakeEngine.peak = FakeEngine.searches = 0;
  }

  post(line: string): void {
    this.log.push(line);
    if (line === 'uci') queueMicrotask(() => this.handler('uciok'));
    else if (line === 'isready') queueMicrotask(() => this.handler('readyok'));
    else if (line.startsWith('position fen ')) this.fen = line.slice(13);
    else if (line.startsWith('go')) {
      FakeEngine.searches++;
      FakeEngine.peak = Math.max(FakeEngine.peak, ++FakeEngine.live);
      if (this.o.crashOn === FakeEngine.searches) {
        FakeEngine.live--;
        queueMicrotask(() => this.error(new Error('worker crashed')));
        return;
      }
      const lines = this.o.info?.(this.fen, line) ?? ['info depth 1 multipv 1 score cp 20 nodes 1 nps 1 pv e2e4'];
      this.timer = setTimeout(() => {
        lines.forEach((l) => this.handler(l));
        this.done();
      }, this.o.delay ?? 1);
    } else if (line === 'stop' && this.timer) {
      clearTimeout(this.timer);
      this.done();
    }
  }
  private done(): void {
    this.timer = null;
    FakeEngine.live--;
    this.handler('bestmove e2e4');
  }
  onLine(h: (l: string) => void): void {
    this.handler = h;
  }
  onError(h: (e: Error) => void): void {
    this.error = h;
  }
  terminate(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}
