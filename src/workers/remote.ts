/** Functions that live in a worker, called like any other. */
interface Request { id: number; task: string; args: unknown[] }
interface Reply { id: number; value?: unknown; error?: string }

/** In the worker: answers calls with these functions. */
export function serve(tasks: Record<string, (...args: never[]) => unknown>): void {
  self.onmessage = (e: MessageEvent<Request>) => {
    const { id, task, args } = e.data;
    try {
      self.postMessage({ id, value: tasks[task](...(args as never[])) } satisfies Reply);
    } catch (err) {
      self.postMessage({ id, error: err instanceof Error ? err.message : 'The solver failed' } satisfies Reply);
    }
  };
}

/** On the page: starts the worker with the first call, and again after it has crashed. */
export class Remote {
  private worker: Worker | null = null;
  private next = 1;
  private readonly waiting = new Map<number, { resolve: (value: never) => void; reject: (e: Error) => void }>();

  constructor(private readonly make: () => Worker) {}

  ask<T>(task: string, ...args: unknown[]): Promise<T> {
    if (!this.worker) {
      this.worker = this.make();
      this.worker.onmessage = (e: MessageEvent<Reply>) => {
        const w = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        if (e.data.error === undefined) w?.resolve(e.data.value as never);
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
      this.worker!.postMessage({ id, task, args } satisfies Request);
    });
  }
}
