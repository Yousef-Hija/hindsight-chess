/**
 * Lets every coach say hello with every natural voice, and saves that as public/samples: "npm run samples".
 *
 * The samples are what a visitor hears before a voice has been fetched. They are part of the repository, so this only
 * has to run again when an introduction, a voice or the way it is played has changed. It needs "npm run voices" first,
 * and ffmpeg.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as ort from 'onnxruntime-web';
import { phonemize } from 'phonemizer';
import { spokenText } from '@/core/coach/say';
import { COACH_ORDER, VOICES } from '@/core/coach/voices';
import { say, type Speaker } from '@/core/speech/model';
import { lineFor, playRate, SAMPLE_RATE, type Pack, type PackIndex } from '@/core/speech/pack';
import type { Phonemize } from '@/core/speech/sounds';
import { pauseAfter, pieces, sayable } from '@/core/speech/words';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const voices = join(root, 'public/voices');
const index = JSON.parse(readFileSync(join(voices, 'index.json'), 'utf8')) as PackIndex;
const whole = (cut: Pack['model']): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.concat(cut.parts.map(([file]) => gunzipSync(readFileSync(join(voices, file))))));

const phonetic: Phonemize = async (text, accent) => (await phonemize(text, accent === 'en-gb' ? 'en' : 'en-us')).join(' ');

ort.env.logLevel = 'error';
ort.env.wasm.numThreads = 4;

for (const id of ['studio', 'light'] as const) {
  const pack = index[id];
  const speaker: Speaker = { id, pack, styles: new Uint16Array(whole(pack.styles).buffer), session: await ort.InferenceSession.create(whole(pack.model), { executionProviders: ['wasm'], logSeverityLevel: 3 }) };
  mkdirSync(join(root, 'public/samples', id), { recursive: true });
  for (const coach of COACH_ORDER) {
    const cast = VOICES[coach].speech[id];
    const rate = playRate(cast);
    const sound: Float32Array[] = [];
    for (const piece of pieces(sayable(spokenText(VOICES[coach].intro)))) {
      sound.push(await say(speaker, lineFor(piece, cast, id), ort.Tensor, phonetic));
      sound.push(new Float32Array(Math.round(pauseAfter(piece) * SAMPLE_RATE * rate)));
    }
    sound.pop();
    const file = join(root, 'public/samples', id, `${coach}.mp3`);
    // Read at another rate than it was made, the voice moves up or down.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(Math.round(SAMPLE_RATE * rate)), '-ac', '1', '-i', 'pipe:0', '-ar', String(SAMPLE_RATE), '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '48k', file],
      { input: Buffer.concat(sound.map((s) => Buffer.from(s.buffer, s.byteOffset, s.byteLength))) });
    const seconds = sound.reduce((n, s) => n + s.length, 0) / SAMPLE_RATE / rate;
    console.log(`${id}/${coach}: ${seconds.toFixed(1)} s, ${(statSync(file).size / 1000).toFixed(0)} kB`);
  }
  await speaker.session.release();
}
