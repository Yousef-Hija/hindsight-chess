/** Chess problems: their files on the site, and the solver behind them. */
import { readProblem, type Problem, type ProblemIndex, type ProblemType } from '@/core/problems/catalog';
import type { expand, judge, nearMisses } from '@/core/problems/play';
import type { SolverTask } from './problem.worker';

async function get<T>(file: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(new URL(`problems/${file}.json`, document.baseURI));
  } catch {
    throw new Error('The problems could not be loaded. Check your connection');
  }
  if (!r.ok) throw new Error(`The problems could not be loaded (${r.status})`);
  return r.json() as Promise<T>;
}

/** Remembers an answer, but not a failure. */
function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let answer: Promise<T> | null = null;
  return () => {
    answer ??= ask();
    answer.catch(() => (answer = null));
    return answer;
  };
}

const sets = new Map<ProblemType, () => Promise<Problem[]>>();

export const problemFiles = {
  index: once(() => get<ProblemIndex>('index')),
  /** All problems of a type, from easy to hard. */
  read(type: ProblemType): Promise<Problem[]> {
    let ask = sets.get(type);
    if (!ask) sets.set(type, (ask = once(async () => (await get<string[]>(type)).map((text) => readProblem(type, text)))));
    return ask();
  },
};

class Solver {
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, { resolve: (value: never) => void; reject: (e: Error) => void }>();

  private ask<T>(task: SolverTask, ...args: unknown[]): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./problem.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; value?: never; error?: string }>) => {
        const w = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        if (e.data.error === undefined) w?.resolve(e.data.value!);
        else w?.reject(new Error(e.data.error));
      };
      this.worker.onerror = (e) => {
        e.preventDefault();
        for (const w of this.waiting.values()) w.reject(new Error('The solver failed'));
        this.waiting.clear();
        this.worker = null;
      };
    }
    return new Promise<T>((resolve, reject) => {
      const id = this.next++;
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, task, args });
    });
  }

  judge = (p: Problem, moves: readonly string[], turn: number) => this.ask<ReturnType<typeof judge>>('judge', p, moves, turn);
  expand = (p: Problem, moves: readonly string[]) => this.ask<ReturnType<typeof expand>>('expand', p, moves);
  nearMisses = (p: Problem) => this.ask<ReturnType<typeof nearMisses>>('nearMisses', p);
}

export const problemSolver = new Solver();
