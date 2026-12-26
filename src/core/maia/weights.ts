/** Reads the Lc0 protobuf container that Maia-1 weights ship in. Only what this network shape needs. */

interface Field {
  no: number;
  bytes: Uint8Array;
}

function varint(b: Uint8Array, at: number): [number, number] {
  let value = 0;
  let scale = 1;
  for (;;) {
    const byte = b[at++];
    value += (byte & 127) * scale;
    if (byte < 128) return [value, at];
    scale *= 128;
  }
}

/** Length-delimited fields of a message. Scalars are returned as their raw bytes. */
function fields(b: Uint8Array): Field[] {
  const out: Field[] = [];
  let at = 0;
  while (at < b.length) {
    let tag: number;
    [tag, at] = varint(b, at);
    const no = tag >> 3;
    const wire = tag & 7;
    if (wire === 0) [, at] = varint(b, at);
    else if (wire === 5) {
      out.push({ no, bytes: b.subarray(at, at + 4) });
      at += 4;
    } else if (wire === 1) at += 8;
    else if (wire === 2) {
      let len: number;
      [len, at] = varint(b, at);
      out.push({ no, bytes: b.subarray(at, at + len) });
      at += len;
    } else throw new Error('Unexpected protobuf wire type');
  }
  return out;
}

const float = (b: Uint8Array): number => new DataView(b.buffer, b.byteOffset, 4).getFloat32(0, true);
const one = (list: Field[], no: number): Uint8Array => {
  const f = list.find((x) => x.no === no);
  if (!f) throw new Error(`Network file is missing field ${no}`);
  return f.bytes;
};

/** Layer { min_val = 1, max_val = 2, params = 3 } holding 16-bit linearly quantised values. */
function layer(b: Uint8Array): Float32Array {
  const f = fields(b);
  const min = f.some((x) => x.no === 1) ? float(one(f, 1)) : 0;
  const max = f.some((x) => x.no === 2) ? float(one(f, 2)) : 0;
  const raw = one(f, 3);
  const out = new Float32Array(raw.length / 2);
  const step = (max - min) / 65535;
  for (let i = 0; i < out.length; i++) out[i] = min + (raw[2 * i] | (raw[2 * i + 1] << 8)) * step;
  return out;
}

export interface ConvBlock {
  /** [out][in][3x3 or 1x1] */
  weights: Float32Array;
  /** Per output channel: y = conv(x) * scale + shift, with batch norm folded in. */
  scale: Float32Array;
  shift: Float32Array;
}

/** ConvBlock { weights 1, biases 2, bn_means 3, bn_stddivs 4 (variances), bn_gammas 5, bn_betas 6 } */
function convBlock(b: Uint8Array, channels: number): ConvBlock {
  const f = fields(b);
  const weights = layer(one(f, 1));
  const scale = new Float32Array(channels).fill(1);
  const shift = new Float32Array(channels);
  const has = (no: number) => f.some((x) => x.no === no && x.bytes.length > 0 && layer(x.bytes).length > 0);
  if (has(3)) {
    const means = layer(one(f, 3));
    const variances = layer(one(f, 4));
    const gammas = has(5) ? layer(one(f, 5)) : new Float32Array(channels).fill(1);
    const betas = has(6) ? layer(one(f, 6)) : new Float32Array(channels);
    for (let c = 0; c < channels; c++) {
      scale[c] = gammas[c] / Math.sqrt(variances[c] + 1e-5);
      shift[c] = betas[c] - means[c] * scale[c];
    }
  } else if (has(2)) shift.set(layer(one(f, 2)));
  return { weights, scale, shift };
}

export interface SqueezeExcite {
  w1: Float32Array;
  b1: Float32Array;
  w2: Float32Array;
  b2: Float32Array;
}

export interface MaiaWeights {
  channels: number;
  input: ConvBlock;
  blocks: { conv1: ConvBlock; conv2: ConvBlock; se: SqueezeExcite }[];
  policy1: ConvBlock;
  policy: ConvBlock;
}

export const INPUT_PLANES = 112;
export const POLICY_PLANES = 80;

/** Net { weights = 10 }, Weights { input 1, residual 2, policy 3, policy1 11 } */
export function parseWeights(bytes: Uint8Array): MaiaWeights {
  const weights = fields(one(fields(bytes), 10));
  const inputLayer = layer(one(fields(one(weights, 1)), 1));
  const channels = inputLayer.length / (INPUT_PLANES * 9);
  if (!Number.isInteger(channels)) throw new Error('Unsupported network shape');
  return {
    channels,
    input: convBlock(one(weights, 1), channels),
    blocks: weights
      .filter((f) => f.no === 2)
      .map((f) => {
        const r = fields(f.bytes);
        const se = fields(one(r, 3));
        return {
          conv1: convBlock(one(r, 1), channels),
          conv2: convBlock(one(r, 2), channels),
          se: { w1: layer(one(se, 1)), b1: layer(one(se, 2)), w2: layer(one(se, 3)), b2: layer(one(se, 4)) },
        };
      }),
    policy1: convBlock(one(weights, 11), channels),
    policy: convBlock(one(weights, 3), POLICY_PLANES),
  };
}
