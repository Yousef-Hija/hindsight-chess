/** The files of the voice packs and this browser's own store for them, for the page and for the worker that speaks. */
import { fetchFile } from '@/core/site';
import { VOICE_STORE, type Pack } from '@/core/speech/pack';

export class NoNetwork extends Error {}

export const openStore = (): Promise<Cache | null> => (typeof caches === 'undefined' ? Promise.resolve(null) : caches.open(VOICE_STORE).catch(() => null));

export const partsOf = (pack: Pack): [file: string, bytes: number][] => [...pack.runtime.parts, ...pack.styles.parts, ...pack.model.parts];

/** Parts are named after the first digits of their SHA-256, which catches files that arrived broken. */
async function intact(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return name.includes(Array.from(digest.subarray(0, 5), (b) => b.toString(16).padStart(2, '0')).join(''));
}

export async function fetchPart(url: string, size: number, got: (bytes: number) => void = () => {}): Promise<Uint8Array<ArrayBuffer>> {
  let res: Response;
  try {
    res = await fetchFile(url);
  } catch {
    throw new NoNetwork('The voices could not be loaded. Check your connection');
  }
  if (!res.ok || !res.body) throw new Error(`The voices could not be loaded (${res.status})`);
  const bytes = new Uint8Array(size);
  let at = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) throw new Error('The voices arrived broken. Please try again');
      bytes.set(value, at);
      at += value.length;
      got(value.length);
    }
  } catch (e) {
    throw e instanceof TypeError ? new NoNetwork('The connection broke off. What has arrived is kept') : e;
  }
  if (at !== size || !(await intact(url, bytes))) throw new Error('The voices arrived broken. Please try again');
  return bytes;
}
