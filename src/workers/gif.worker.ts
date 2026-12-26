/** Encodes GIF frames off the main thread. */
import { GifFilm } from '@/share/encode';

export type GifRequest =
  | { type: 'start'; width: number; height: number }
  | { type: 'frame'; rgba: ArrayBuffer; ms: number }
  | { type: 'finish' };
export type GifReply = { type: 'packed' } | { type: 'done'; bytes: Uint8Array<ArrayBuffer> } | { type: 'failed'; message: string };

let film: GifFilm | null = null;
const reply = (r: GifReply, transfer: Transferable[] = []): void => self.postMessage(r, { transfer });

self.onmessage = (e: MessageEvent<GifRequest>) => {
  const m = e.data;
  try {
    if (m.type === 'start') film = new GifFilm(m.width, m.height);
    else if (m.type === 'frame') {
      film!.add(m.rgba, m.ms);
      reply({ type: 'packed' });
    } else {
      const bytes = film!.finish();
      reply({ type: 'done', bytes }, [bytes.buffer]);
    }
  } catch (err) {
    reply({ type: 'failed', message: err instanceof Error ? err.message : String(err) });
  }
};
