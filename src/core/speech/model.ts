/** From a sentence to sound: what the two speech models have in common, in the browser and in the scripts. */
import type { InferenceSession, TensorConstructor } from 'onnxruntime-web/wasm';
import { STYLE_WIDTH, styleRow, type Line, type Pack, type PackId } from './pack';
import { finish, kittenInput, kokoroInput, soundsOf, type Phonemize } from './sounds';

export interface Speaker {
  id: PackId;
  pack: Pick<Pack, 'voices' | 'rows'>;
  styles: Uint16Array;
  session: InferenceSession;
}

/** Kitten draws out the end of a line with noise. */
const KITTEN_TAIL = 5000;

export async function say({ id, pack, styles, session }: Speaker, { text, voice, speed }: Line, Tensor: TensorConstructor, phonemize: Phonemize): Promise<Float32Array<ArrayBuffer>> {
  const studio = id === 'studio';
  // The British voices are those whose names start with a b.
  const sounds = await soundsOf(text, studio && voice.startsWith('b') ? 'en-gb' : 'en-us', phonemize);
  const input = studio ? kokoroInput(sounds) : kittenInput(sounds);
  const style = styleRow(styles, pack, voice, studio ? input.length - 2 : text.length);
  const out = await session.run({
    [studio ? 'tokens' : 'input_ids']: new Tensor('int64', BigInt64Array.from(input, BigInt), [1, input.length]),
    style: new Tensor('float32', style, [1, STYLE_WIDTH]),
    speed: new Tensor('float32', Float32Array.of(speed), [1]),
  });
  const samples = out[session.outputNames[0]].data as Float32Array;
  return finish(studio ? samples : samples.subarray(0, Math.max(0, samples.length - KITTEN_TAIL)));
}
