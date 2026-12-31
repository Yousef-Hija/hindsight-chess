/** Chess problems: their files on the site, and the solver behind them. */
import { readProblem, type Problem, type ProblemIndex, type ProblemType } from '@/core/problems/catalog';
import type { expand, judge, nearMisses } from '@/core/problems/play';
import { fetchFile } from '@/core/site';
import { Remote } from './remote';

async function get<T>(file: string): Promise<T> {
  let r: Response;
  try {
    r = await fetchFile(new URL(`problems/${file}.json`, document.baseURI));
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

const remote = new Remote(() => new Worker(new URL('./problem.worker.ts', import.meta.url), { type: 'module' }));

export const problemSolver = {
  judge: (p: Problem, moves: readonly string[], turn: number) => remote.ask<ReturnType<typeof judge>>('judge', p, moves, turn),
  expand: (p: Problem, moves: readonly string[]) => remote.ask<ReturnType<typeof expand>>('expand', p, moves),
  nearMisses: (p: Problem) => remote.ask<ReturnType<typeof nearMisses>>('nearMisses', p),
};
