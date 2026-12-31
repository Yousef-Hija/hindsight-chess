// Files of the website: a server that is busy for a moment is asked again, and nothing else is.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchFile } from '@/core/site';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What comes of asking a server that gives these answers one after the other: the last one, and when it was asked. */
async function ask(...answers: (number | Error)[]) {
  const from = Date.now();
  const asked: number[] = [];
  vi.stubGlobal('fetch', async () => {
    const a = answers[asked.length];
    asked.push(Date.now() - from);
    if (a instanceof Error) throw a;
    return new Response(null, { status: a });
  });
  const answer = fetchFile('coaches/ada/one.bin').then((r) => r.status, (e: Error) => e.message);
  await vi.runAllTimersAsync();
  return { answer: await answer, asked };
}

it('takes the first answer when it is a good one', async () => {
  expect(await ask(200)).toEqual({ answer: 200, asked: [0] });
});

it('asks a busy server again, twice at most', async () => {
  expect(await ask(503, 200)).toEqual({ answer: 200, asked: [0, 150] });
  expect(await ask(429, 502, 200)).toEqual({ answer: 200, asked: [0, 150, 750] });
  expect(await ask(503, 503, 503)).toEqual({ answer: 503, asked: [0, 150, 750] });
});

it('doesn’t ask again for a file that isn’t there, or without a network', async () => {
  expect(await ask(404)).toEqual({ answer: 404, asked: [0] });
  expect(await ask(new TypeError('Failed to fetch'))).toEqual({ answer: 'Failed to fetch', asked: [0] });
});
