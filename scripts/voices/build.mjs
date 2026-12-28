/**
 * Puts the natural voices into public/voices: "npm run voices".
 *
 * They are two free speech models that run in the browser, a large one for computers and a small one for phones. The
 * files are too big for the repository, so this script fetches them from the releases below, checks them, and cuts them
 * into compressed parts. Without them the app reads aloud with the voices of the visitor's device. The program that
 * runs the models comes from node_modules: run this again after an update of onnxruntime-web.
 *
 * Downloads are kept in .voices, so a second run needs no network.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateRawSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const kept = join(root, '.voices');
const out = join(root, 'public/voices');
const PART = 12_000_000;

const KOKORO = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0';
const SOURCES = {
  studioModel: { url: `${KOKORO}/kokoro-v1.0.int8.onnx`, sha256: '6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb' },
  studioVoices: { url: `${KOKORO}/voices-v1.0.bin`, sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' },
  light: { url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-int8.tar.bz2', sha256: '6fa5be852612ce761094ba74ee6123b4fc4acfefa79bf64dc63acae4a83af2fd' },
};

/** The voices the coaches use. Kitten's own order: two voices each of four actors, a man's and a woman's. */
const STUDIO_VOICES = [
  'af_bella', 'af_heart', 'af_jessica', 'af_nicole', 'af_sky', 'am_eric', 'am_fenrir', 'am_liam', 'am_michael', 'am_onyx', 'am_puck', 'bf_emma', 'bm_fable', 'bm_george',
];
const LIGHT_VOICES = ['jasper', 'bella', 'bruno', 'luna', 'hugo', 'rosie', 'leo', 'kiki'];

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function source({ url, sha256 }) {
  mkdirSync(kept, { recursive: true });
  const file = join(kept, basename(url));
  if (!existsSync(file)) {
    console.log('fetching', url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
    renameSync(`${file}.part`, file);
  }
  const bytes = readFileSync(file);
  if (sha(bytes) !== sha256) throw new Error(`${file} is not the expected file. Delete it and run this again.`);
  return { file, bytes };
}

/** The arrays of a NumPy .npz file, which is a zip of .npy files. */
function readNpz(zip) {
  const arrays = new Map();
  let end = zip.length - 22;
  while (zip.readUInt32LE(end) !== 0x06054b50) end--;
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const [method, packed, nameLength, extra, comment, local] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + packed);
    const npy = method === 0 ? raw : inflateRawSync(raw);
    const header = npy.toString('latin1', 10, 10 + npy.readUInt16LE(8));
    if (!header.includes("'<f4'") || header.includes("'fortran_order': True")) throw new Error(`${name}: ${header}`);
    const body = npy.subarray(10 + npy.readUInt16LE(8));
    arrays.set(name.replace(/\.npy$/, ''), new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.length)));
    at += 46 + nameLength + extra + comment;
  }
  return arrays;
}

/** Half the size, and far finer than anyone can hear. */
function toHalf(floats) {
  const f = new Float32Array(1);
  const u = new Uint32Array(f.buffer);
  const half = new Uint16Array(floats.length);
  for (let i = 0; i < floats.length; i++) {
    f[0] = floats[i];
    const x = u[0];
    const sign = (x >>> 16) & 0x8000;
    const exponent = ((x >>> 23) & 0xff) - 112;
    if (exponent >= 31) throw new Error('A number too large for this format');
    // Rounded to nearest. A carry out of the fraction raises the exponent, as it should.
    if (exponent > 0) half[i] = sign | (((exponent << 10) | ((x >>> 13) & 0x3ff)) + ((x >>> 12) & 1));
    else if (exponent > -11) half[i] = sign | ((((x & 0x7fffff) | 0x800000) >>> (14 - exponent)) + ((((x & 0x7fffff) | 0x800000) >>> (13 - exponent)) & 1));
    else half[i] = sign;
  }
  return Buffer.from(half.buffer);
}

/** Writes compressed parts named after their content, so a browser may keep them for ever. */
function write(name, bytes) {
  const parts = [];
  for (let at = 0; at < bytes.length; at += PART) {
    const packed = gzipSync(bytes.subarray(at, at + PART), { level: 9 });
    const file = `${name}-${String(parts.length).padStart(2, '0')}-${sha(packed).slice(0, 10)}.bin`;
    writeFileSync(join(out, file), packed);
    parts.push([file, packed.length]);
  }
  return { length: bytes.length, parts };
}

function pack(name, model, styles, voices, rows) {
  const files = { runtime, model: write(`${name}-model`, model), styles: write(`${name}-styles`, toHalf(styles)) };
  const bytes = [...runtime.parts, ...files.model.parts, ...files.styles.parts].reduce((n, [, size]) => n + size, 0);
  console.log(`${name}: ${(bytes / 1e6).toFixed(1)} MB, ${voices.length} voices`);
  return { bytes, ...files, voices, rows };
}

const join32 = (arrays) => {
  const all = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) {
    all.set(a, at);
    at += a.length;
  }
  return all;
};

const [studioModel, studioVoices, light] = await Promise.all([SOURCES.studioModel, SOURCES.studioVoices, SOURCES.light].map(source));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const runtime = write('runtime', readFileSync(join(root, 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')));
const table = readNpz(studioVoices.bytes);
const studio = pack('studio', studioModel.bytes, join32(STUDIO_VOICES.map((v) => table.get(v))), STUDIO_VOICES, 510);

const box = mkdtempSync(join(tmpdir(), 'voices-'));
execFileSync('tar', ['xjf', light.file, '-C', box, '--strip-components=1']);
const styles = readFileSync(join(box, 'voices.bin'));
const small = pack('light', readFileSync(join(box, 'model.int8.onnx')), new Float32Array(styles.buffer.slice(styles.byteOffset, styles.byteOffset + styles.length)), LIGHT_VOICES, 400);
rmSync(box, { recursive: true });

writeFileSync(join(out, 'index.json'), JSON.stringify({ studio, light: small }));
writeFileSync(join(out, 'LICENSE.txt'), `Natural voices

The large voice is Kokoro-82M by hexgrad (https://huggingface.co/hexgrad/Kokoro-82M), converted by the kokoro-onnx project.
The small voice is Kitten TTS Nano 0.8 by KittenML (https://github.com/KittenML/KittenTTS), converted by the sherpa-onnx project.
Both are free under the Apache License, Version 2.0: https://www.apache.org/licenses/LICENSE-2.0

Both run on ONNX Runtime Web (https://github.com/microsoft/onnxruntime), free under the MIT License.

The files were cut into parts and compressed for this site, and the tables of voices were rounded to half precision.
`);
