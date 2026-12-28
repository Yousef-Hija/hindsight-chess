/** From words to the numbers the two speech models read. */
import { KITTEN_SIGNS, KOKORO_SIGNS } from './vocab';

export type Accent = 'en-us' | 'en-gb';
/** Writes words in the phonetic alphabet, as eSpeak NG does. */
export type Phonemize = (text: string, accent: Accent) => Promise<string>;

const PAUSES = /(?:\s*[;:,.!?—…"“”()]+\s*)+/g;

/** The sounds of a text with its punctuation in place: that is where the models take their pauses and melody from. */
export async function soundsOf(text: string, accent: Accent, phonemize: Phonemize): Promise<string> {
  let out = '';
  let at = 0;
  for (const m of text.matchAll(PAUSES)) {
    if (m.index > at) out += await phonemize(text.slice(at, m.index), accent);
    out += m[0];
    at = m.index + m[0].length;
  }
  if (at < text.length) out += await phonemize(text.slice(at), accent);
  return out.trim();
}

const numbers = (sounds: string, signs: ReadonlyMap<string, number>): number[] => [...sounds].map((c) => signs.get(c)).filter((n) => n !== undefined);

/** Sounds that Kokoro was not taught, as the nearest one it knows. */
const kokoroSounds = (sounds: string): string => sounds.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').replace(/ z(?=[;:,.!?—…"“”() ]|$)/g, 'z');

export const kokoroInput = (sounds: string): number[] => [0, ...numbers(kokoroSounds(sounds), KOKORO_SIGNS), 0];

/** Kitten wants a space between words and punctuation, and an ellipsis at the end. */
export const kittenInput = (sounds: string): number[] => [0, ...numbers((sounds.match(/[\p{L}\p{M}ˈˌːˑ]+|[^\s\p{L}]/gu) ?? []).join(' '), KITTEN_SIGNS), KITTEN_SIGNS.get('…')!, 0];

const FRAME = 240;
const QUIET = 0.004;
/** Loudness every voice is brought to, as the average level of what is not silence. */
const LEVEL = 0.14;

const levelOf = (samples: Float32Array, from: number): number => {
  let sum = 0;
  const to = Math.min(samples.length, from + FRAME);
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, to - from));
};

/** Cuts the silence from both ends and brings the voice to the usual loudness. At 24,000 samples a second. */
export function finish(samples: Float32Array): Float32Array<ArrayBuffer> {
  const levels: number[] = [];
  for (let i = 0; i < samples.length; i += FRAME) levels.push(levelOf(samples, i));
  const first = levels.findIndex((l) => l > QUIET);
  if (first < 0) return new Float32Array(0);
  const last = levels.findLastIndex((l) => l > QUIET);
  // A soft start and end keep breath and the tail of a word.
  const from = Math.max(0, (first - 2) * FRAME);
  const to = Math.min(samples.length, (last + 5) * FRAME);
  const loud = levels.filter((l) => l > QUIET * 4);
  const mean = Math.sqrt(loud.reduce((sum, l) => sum + l * l, 0) / Math.max(1, loud.length)) || LEVEL;
  let peak = 0;
  for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const gain = Math.min(LEVEL / mean, 0.97 / Math.max(peak, 1e-4), 6);
  const out = new Float32Array(to - from);
  const fade = Math.min(FRAME, out.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = samples[from + i] * gain * Math.min(1, (i + 1) / fade, (out.length - i) / fade);
  return out;
}
