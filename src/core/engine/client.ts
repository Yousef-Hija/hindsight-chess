import { legalMoves, parseFen } from '../chess/position';
import type { EngineLine, PositionEval } from '../review/types';
import type { ColorChar } from '../types';
import { parseInfo, scoreValue, type UciInfo } from './uci';

/** How a client talks to an engine: a Web Worker in the browser, a child process in Node. */
export interface Transport {
  post(line: string): void;
  onLine(handler: (line: string) => void): void;
  onError(handler: (error: Error) => void): void;
  terminate(): void;
}

export interface SearchRequest {
  fen: string;
  depth: number;
  multipv: number;
  /** Give up deepening after this many milliseconds and return what is known. */
  capMs?: number;
  /** Restrict the search to these moves. */
  searchMoves?: string[];
  signal?: AbortSignal;
  /** Called after each completed depth. */
  onUpdate?: (e: PositionEval, info: { nps: number; nodes: number }) => void;
}

export interface EngineOptions {
  threads: number;
  hashMb: number;
}

/** Longer variations are never shown, and trimming them keeps the cache small. */
const MAX_PV = 18;

export const abortError = (): DOMException => new DOMException('Cancelled', 'AbortError');
export const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

interface Running {
  request: SearchRequest;
  turn: ColorChar;
  expected: number;
  /** Lines per depth, until every expected line has arrived. */
  partial: Map<number, UciInfo>;
  partialDepth: number;
  complete: UciInfo[] | null;
  resolve: (e: PositionEval) => void;
  reject: (e: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
}

/** One UCI engine that runs one search at a time. */
export class EngineClient {
  private running: Running | null = null;
  private readonly waiting: { token: string; done: () => void }[] = [];
  private failure: Error | null = null;
  private readonly booted: Promise<void>;
  private readonly rejectBoot: (e: Error) => void;
  private multipv = 0;
  private readonly applied = new Map<string, string>();

  constructor(private readonly transport: Transport, options: EngineOptions) {
    let rejectBoot: (e: Error) => void = () => {};
    const failed = new Promise<never>((_, reject) => (rejectBoot = reject));
    failed.catch(() => {});
    this.rejectBoot = rejectBoot;
    transport.onLine((l) => this.receive(l));
    transport.onError((e) => this.fail(e));
    this.booted = Promise.race([this.boot(options), failed]);
    this.booted.catch(() => {});
  }

  private async boot(o: EngineOptions): Promise<void> {
    this.transport.post('uci');
    await this.expect('uciok');
    if (o.threads > 1) this.setOption('Threads', o.threads);
    this.setOption('Hash', o.hashMb);
    this.transport.post('isready');
    await this.expect('readyok');
  }

  ready(): Promise<void> {
    return this.booted;
  }

  get busy(): boolean {
    return this.running !== null;
  }

  get broken(): boolean {
    return this.failure !== null;
  }

  setOption(name: string, value: string | number | boolean): void {
    if (this.applied.get(name) === String(value)) return;
    this.applied.set(name, String(value));
    this.transport.post(`setoption name ${name} value ${value}`);
  }

  private expect(token: string): Promise<void> {
    return new Promise((done) => this.waiting.push({ token, done }));
  }

  async search(request: SearchRequest): Promise<PositionEval> {
    await this.booted;
    if (this.failure) throw this.failure;
    if (this.running) throw new Error('Engine is already searching');
    if (request.signal?.aborted) throw abortError();
    const pos = parseFen(request.fen);
    const legal = legalMoves(pos).length;
    if (!legal) throw new Error('No legal moves to search');
    const expected = Math.min(request.multipv, request.searchMoves?.length ?? legal);
    return new Promise((resolve, reject) => {
      const run: Running = {
        request, turn: pos.turn === 0 ? 'w' : 'b', expected, partial: new Map(), partialDepth: 0, complete: null, resolve, reject,
      };
      this.running = run;
      if (request.signal) {
        run.onAbort = () => this.transport.post('stop');
        request.signal.addEventListener('abort', run.onAbort, { once: true });
      }
      if (this.multipv !== request.multipv) {
        this.multipv = request.multipv;
        this.setOption('MultiPV', request.multipv);
      }
      this.transport.post(`position fen ${request.fen}`);
      this.transport.post(`go depth ${request.depth}${request.searchMoves ? ` searchmoves ${request.searchMoves.join(' ')}` : ''}`);
      if (request.capMs) run.timer = setTimeout(() => this.transport.post('stop'), request.capMs);
    });
  }

  /** Asks for a move under a time or strength limit, for play mode. The moves let the engine see repetitions. */
  async bestMove(fen: string, moves: readonly string[], go: string): Promise<string> {
    await this.booted;
    if (this.failure) throw this.failure;
    this.transport.post(`position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
    const reply = new Promise<string>((done) => (this.moveListener = done));
    this.transport.post(`go ${go}`);
    return reply;
  }
  private moveListener: ((uci: string) => void) | null = null;

  private receive(line: string): void {
    const i = this.waiting.findIndex((w) => line === w.token || line.startsWith(`${w.token} `));
    if (i >= 0) {
      this.waiting.splice(i, 1)[0].done();
      return;
    }
    const run = this.running;
    if (line.startsWith('bestmove')) {
      if (run) this.finish(run);
      else if (this.moveListener) {
        const done = this.moveListener;
        this.moveListener = null;
        done(line.split(' ')[1] ?? '');
      }
      return;
    }
    if (!run) return;
    const info = parseInfo(line, run.turn);
    if (!info || info.bound || info.depth < 1) return;
    if (info.depth !== run.partialDepth) {
      run.partial.clear();
      run.partialDepth = info.depth;
    }
    run.partial.set(info.multipv, info);
    if (run.partial.size >= run.expected) {
      run.complete = [...run.partial.values()].sort((a, b) => a.multipv - b.multipv);
      run.request.onUpdate?.(this.toEval(run, run.complete), { nps: info.nps, nodes: info.nodes });
    }
  }

  private toEval(run: Running, infos: UciInfo[]): PositionEval {
    const lines: EngineLine[] = infos.map((l) => ({ score: l.score, depth: l.depth, pv: l.pv.slice(0, MAX_PV) }));
    // MultiPV order can lag the scores by a hair at the final depth. A stable sort keeps ties as the engine had them.
    lines.sort((a, b) => scoreValue(b.score, run.turn) - scoreValue(a.score, run.turn));
    return { fen: run.request.fen, depth: lines[0]?.depth ?? 0, asked: run.request.depth, multipv: run.request.multipv, lines, score: lines[0]?.score ?? { cp: 0 } };
  }

  private finish(run: Running): void {
    this.running = null;
    clearTimeout(run.timer);
    if (run.onAbort) run.request.signal?.removeEventListener('abort', run.onAbort);
    if (run.request.signal?.aborted) return run.reject(abortError());
    const infos = run.complete ?? [...run.partial.values()].sort((a, b) => a.multipv - b.multipv);
    if (!infos.length) return run.reject(new Error('The engine returned no line'));
    run.resolve(this.toEval(run, infos));
  }

  stop(): void {
    if (this.running || this.moveListener) this.transport.post('stop');
  }

  private fail(e: Error): void {
    this.failure = e;
    this.rejectBoot(e);
    const run = this.running;
    this.running = null;
    if (run) {
      clearTimeout(run.timer);
      run.reject(e);
    }
  }

  dispose(): void {
    this.fail(new Error('Engine closed'));
    this.transport.terminate();
  }
}
