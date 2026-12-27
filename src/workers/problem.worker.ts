/** Solves chess problems off the main thread. */
import { expand, judge, nearMisses } from '@/core/problems/play';

const TASKS = { judge, expand, nearMisses };
export type SolverTask = keyof typeof TASKS;
export interface SolverRequest {
  id: number;
  task: SolverTask;
  args: unknown[];
}

self.onmessage = (e: MessageEvent<SolverRequest>) => {
  const { id, task, args } = e.data;
  try {
    self.postMessage({ id, value: (TASKS[task] as (...a: unknown[]) => unknown)(...args) });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : 'The solver failed' });
  }
};
