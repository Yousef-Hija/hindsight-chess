/**
 * Asks the server a few small questions: "npm run online:awake". Supabase pauses a free project that hardly anybody uses for a
 * week, so GitHub runs this every day, see .github/workflows/awake.yml. It needs nothing but Node. ONLINE_URL and ONLINE_KEY
 * choose another project than the one in src/config/online.ts.
 */
import { pathToFileURL } from 'node:url';
import { ONLINE } from '../../src/config/online.ts';

/** No account has this number. The server function asks the database for its name, and says that it is gone. */
const NOBODY = '00000000-0000-0000-0000-000000000000';
export const QUESTIONS = 5;
/** Seconds to wait each time that something goes wrong. Most trouble is over by then. */
export const WAITS = [15, 60, 240];

interface Asking {
  url: string;
  key: string;
  fetch: typeof fetch;
  wait: (seconds: number) => Promise<unknown>;
  say: (line: string) => void;
}

/** True once the server and its database have answered every question. */
export async function keepAwake({ url, key, fetch: send, wait, say }: Asking): Promise<boolean> {
  /** What is wrong, or null. */
  const ask = async (): Promise<string | null> => {
    try {
      const r = await send(`${url}/functions/v1/account`, {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ do: 'name', id: NOBODY }), signal: AbortSignal.timeout(25_000),
      });
      const text = await r.text();
      return r.status === 410 && text === '{"error":"gone"}' ? null : `${r.status} ${text.slice(0, 200)}`;
    } catch (e) {
      const { message, cause } = e as Error & { cause?: { message?: string } };
      return cause?.message || message;
    }
  };
  let wrong = 0;
  for (let answered = 0; answered < QUESTIONS;) {
    const from = performance.now();
    const trouble = await ask();
    if (trouble === null) {
      say(`Answer ${++answered} of ${QUESTIONS} after ${Math.round(performance.now() - from)} ms`);
      if (answered < QUESTIONS) await wait(1);
    } else {
      say(`No good answer: ${trouble}`);
      if (wrong === WAITS.length) return false;
      await wait(WAITS[wrong++]);
    }
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.env.ONLINE_URL || ONLINE.url;
  const key = process.env.ONLINE_KEY || ONLINE.key;
  const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));
  if (!url) console.log('This copy of the app has no server.');
  else if (!(await keepAwake({ url, key, fetch, wait, say: console.log }))) {
    const words = "The server for online accounts doesn't answer. If Supabase has paused the project, open it on supabase.com and press Resume project.";
    // GitHub shows such a line above the log.
    console.log(process.env.GITHUB_ACTIONS ? `::error::${words}` : words);
    process.exitCode = 1;
  }
}
