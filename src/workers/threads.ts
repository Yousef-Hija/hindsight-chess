/**
 * Whether threads work here. They need shared memory, which only an isolated page has. A browser can offer that and still refuse the
 * workers that a worker starts, and an engine would then wait for its threads for ever. So they are tried out once.
 */
const promised = (): boolean => typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated === true;

/** Enough for a slow phone that is busy with loading the page. */
const LIMIT_MS = 6000;

let refused = false;
let trial: Promise<boolean> | null = null;

const attempt = (): Promise<boolean> => new Promise<boolean>((resolve) => {
  const worker = new Worker(new URL('threads.js', document.baseURI));
  const tell = (works: boolean) => {
    clearTimeout(limit);
    worker.terminate();
    resolve(works);
  };
  const limit = setTimeout(() => tell(false), LIMIT_MS);
  worker.onmessage = (e: MessageEvent<boolean>) => tell(e.data);
  worker.onerror = (e) => {
    e.preventDefault();
    tell(false);
  };
}).catch(() => false);

/** What is known so far. Whoever is about to start threads waits for `tryThreads` first. */
export const canThread = (): boolean => promised() && !refused;

/** Tries threads out, the first time it is asked. */
export async function tryThreads(): Promise<boolean> {
  trial ??= promised() ? attempt() : Promise.resolve(false);
  if (!(await trial)) refused = true;
  return canThread();
}

/** They failed all the same. Everything uses one thread from here on. */
export function giveUpThreads(): void {
  refused = true;
}
