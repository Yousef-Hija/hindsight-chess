/** Speaks with a neural voice on this device: fetches a pack of voices once, and turns sentences into sound. */
import * as ort from 'onnxruntime-web/wasm';
import { phonemize } from 'phonemizer';
import { fetchPart, NoNetwork, openStore } from '@/audio/parts';
import { inflate } from '@/core/inflate';
import { say, type Speaker } from '@/core/speech/model';
import type { Pack, VoiceReply, VoiceRequest } from '@/core/speech/pack';
import type { Phonemize } from '@/core/speech/sounds';

const tell = (reply: VoiceReply, move: Transferable[] = []): void => self.postMessage(reply, { transfer: move });

/** The files of a pack, from this browser's store or from the site. Parts are stored as they come, so a load that was broken off goes on from there. */
async function files(pack: Pack, base: string): Promise<Record<'runtime' | 'styles' | 'model', Uint8Array<ArrayBuffer>>> {
  const store = await openStore();
  let done = 0;
  let told = 0;
  const got = (bytes: number) => {
    done += bytes;
    if (done - told > pack.bytes / 200 || done === pack.bytes) tell({ kind: 'progress', done: (told = done) });
  };
  const join = async ({ length, parts }: Pack['model']) => {
    const all = new Uint8Array(length);
    let at = 0;
    for (const [name, size] of parts) {
      const url = new URL(name, base).href;
      const kept = await store?.match(url);
      let packed: Uint8Array<ArrayBuffer>;
      if (kept) {
        packed = new Uint8Array(await kept.arrayBuffer());
        got(size);
      } else {
        packed = await fetchPart(url, size, got);
        // A full disk or a private window: the voice still works, only not without the network next time.
        await store?.put(url, new Response(packed)).catch(() => {});
      }
      const bytes = await inflate(packed);
      all.set(bytes, at);
      at += bytes.length;
    }
    return all;
  };
  return { runtime: await join(pack.runtime), styles: await join(pack.styles), model: await join(pack.model) };
}

let speaker: Speaker | null = null;

async function load({ id, pack, base, glue, threads }: Extract<VoiceRequest, { kind: 'load' }>): Promise<void> {
  const { runtime, model, styles } = await files(pack, base);
  ort.env.logLevel = 'error';
  ort.env.wasm.numThreads = threads;
  ort.env.wasm.initTimeout = 30_000;
  ort.env.wasm.wasmPaths = { mjs: glue };
  ort.env.wasm.wasmBinary = runtime;
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
  speaker = { id, pack, styles: new Uint16Array(styles.buffer), session };
}

const phonetic: Phonemize = async (text, accent) => (await phonemize(text, accent === 'en-gb' ? 'en' : 'en-us')).join(' ');

self.onmessage = async (e: MessageEvent<VoiceRequest>) => {
  const q = e.data;
  if (q.kind === 'load') {
    try {
      await load(q);
      tell({ kind: 'ready' });
    } catch (err) {
      tell({ kind: 'failed', message: err instanceof Error ? err.message : 'The voices could not start', offline: err instanceof NoNetwork });
    }
    return;
  }
  try {
    const start = performance.now();
    if (!speaker) throw new Error('No voices are loaded');
    const samples = await say(speaker, q, ort.Tensor, phonetic);
    tell({ kind: 'said', id: q.id, samples, ms: performance.now() - start }, [samples.buffer]);
  } catch (err) {
    tell({ kind: 'unsaid', id: q.id, message: err instanceof Error ? err.message : 'The voice failed' });
  }
};
