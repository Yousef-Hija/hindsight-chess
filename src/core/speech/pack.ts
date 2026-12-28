/** Packs of natural voices, as scripts/voices/build.mjs writes them, and what the page and the voice worker tell each other. */
export type PackId = 'studio' | 'light';

/** A file in compressed parts: names with sizes in bytes. */
interface Cut {
  /** Bytes when unpacked. */
  length: number;
  parts: [file: string, bytes: number][];
}

export interface Pack {
  /** Bytes to download. */
  bytes: number;
  /** The program that runs the model. Both packs share it. */
  runtime: Cut;
  model: Cut;
  /** One table per voice, as half-precision numbers: a row of 256 for every length of text. */
  styles: Cut;
  voices: string[];
  rows: number;
}
export type PackIndex = Record<PackId, Pack>;

export const STYLE_WIDTH = 256;
/** Samples per second, for both models. */
export const SAMPLE_RATE = 24000;
/** Cache Storage in which the parts are kept. */
export const VOICE_STORE = 'hindsight-voices';

export interface Device {
  /** Phones and tablets have less memory for a page. */
  phone: boolean;
  /** The voices can use several cores. */
  threads: boolean;
  cores: number;
  /** Gigabytes, as far as the browser says. */
  memory: number;
}

/** The best pack a device can keep up with. `slow` holds those that turned out to be too much for it. */
export const packFor = ({ phone, threads, cores, memory }: Device, slow: readonly PackId[] = []): PackId | null =>
  (['studio', 'light'] as const).find((id) => !slow.includes(id) && (id === 'light' || (!phone && threads && cores >= 4 && memory >= 4))) ?? null;

/** Nobody waits for the large pack who has the small one: it goes on until all of the other is here. */
export const packNow = (best: PackId | null, kept: readonly PackId[]): PackId | null => (best === 'studio' && !kept.includes('studio') && kept.includes('light') ? 'light' : best);

/** Who speaks: a voice of a pack, moved up or down by some semitones, and how fast it talks. */
export interface Cast {
  voice: string;
  tune: number;
  pace: number;
}

/** A sentence as a model is asked for it. */
export interface Line {
  text: string;
  voice: string;
  speed: number;
}

/** The speed at which each model talks like a person at rest. */
const STRIDE: Record<PackId, number> = { studio: 1, light: 0.8 };

/** How fast the sound has to be played to move a voice by its semitones. */
export const playRate = ({ tune }: Cast): number => 2 ** (tune / 12);

/** What to ask a model for. A voice is raised by playing it faster, so it has to talk slower by as much. */
export const lineFor = (text: string, cast: Cast, id: PackId, rate = 1): Line => ({ text, voice: cast.voice, speed: Math.min(2, Math.max(0.4, (cast.pace * STRIDE[id] * rate) / playRate(cast))) });

export type VoiceRequest =
  | { kind: 'load'; id: PackId; pack: Pack; base: string; glue: string; threads: number }
  | { kind: 'say'; id: number; text: string; voice: string; speed: number };
export type VoiceReply =
  | { kind: 'progress'; done: number }
  | { kind: 'ready' }
  | { kind: 'failed'; message: string; offline: boolean }
  | { kind: 'said'; id: number; samples: Float32Array<ArrayBuffer>; ms: number }
  | { kind: 'unsaid'; id: number; message: string };

/** Half precision to an ordinary number. */
export function fromHalf(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 0x1f;
  const fraction = h & 0x3ff;
  return exponent ? sign * 2 ** (exponent - 15) * (1 + fraction / 1024) : (sign * 2 ** -14 * fraction) / 1024;
}

/** The row of a voice that suits a text of this length. */
export function styleRow(styles: Uint16Array, pack: Pick<Pack, 'voices' | 'rows'>, voice: string, length: number): Float32Array<ArrayBuffer> {
  const at = pack.voices.indexOf(voice);
  if (at < 0) throw new Error(`No voice named ${voice}`);
  const from = (at * pack.rows + Math.min(Math.max(length, 0), pack.rows - 1)) * STYLE_WIDTH;
  return Float32Array.from(styles.subarray(from, from + STYLE_WIDTH), fromHalf);
}
