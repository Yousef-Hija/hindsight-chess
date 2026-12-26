/**
 * Forward pass for the Maia-1 policy network: 6 residual blocks of 64 filters with squeeze-and-excite.
 * Plain TypeScript: about 30 million multiply-adds, fast enough for a worker without an ML runtime.
 */
import { INPUT_PLANES, parseWeights, POLICY_PLANES, type ConvBlock, type MaiaWeights, type SqueezeExcite } from './weights';

/** Feature maps are stored padded, 10 x 10 squares with channels last, so 3x3 kernels need no bounds checks. */
const PAD = 10;
const CELLS = PAD * PAD;
const INNER = Int32Array.from({ length: 64 }, (_, sq) => ((sq >> 3) + 1) * PAD + (sq & 7) + 1);
/** Kernel offsets in [row][column] order, matching the weight layout. */
const KERNEL = [-PAD - 1, -PAD, -PAD + 1, -1, 0, 1, PAD - 1, PAD, PAD + 1];

interface Conv {
  inputs: number;
  outputs: number;
  /** [out][kernel cell][in] */
  w: Float32Array;
  scale: Float32Array;
  shift: Float32Array;
}

function prepare(b: ConvBlock, inputs: number, outputs: number): Conv {
  const w = new Float32Array(b.weights.length);
  for (let o = 0; o < outputs; o++)
    for (let i = 0; i < inputs; i++) for (let k = 0; k < 9; k++) w[(o * 9 + k) * inputs + i] = b.weights[(o * inputs + i) * 9 + k];
  return { inputs, outputs, w, scale: b.scale, shift: b.shift };
}

function conv3x3(c: Conv, x: Float32Array, out: Float32Array, relu: boolean): void {
  const { inputs, outputs, w, scale, shift } = c;
  for (let p = 0; p < 64; p++) {
    const cell = INNER[p];
    const base = cell * outputs;
    let wi = 0;
    for (let o = 0; o < outputs; o++) {
      let sum = 0;
      for (let k = 0; k < 9; k++) {
        let xi = (cell + KERNEL[k]) * inputs;
        const end = wi + inputs;
        // Input counts are multiples of 16, so unrolling by eight is always exact.
        for (; wi < end; wi += 8, xi += 8) {
          sum +=
            w[wi] * x[xi] + w[wi + 1] * x[xi + 1] + w[wi + 2] * x[xi + 2] + w[wi + 3] * x[xi + 3] +
            w[wi + 4] * x[xi + 4] + w[wi + 5] * x[xi + 5] + w[wi + 6] * x[xi + 6] + w[wi + 7] * x[xi + 7];
        }
      }
      const y = sum * scale[o] + shift[o];
      out[base + o] = relu && y < 0 ? 0 : y;
    }
  }
}

function squeezeExcite(se: SqueezeExcite, x: Float32Array, channels: number): void {
  const hidden = se.b1.length;
  const pool = new Float32Array(channels);
  for (let p = 0; p < 64; p++) for (let c = 0, i = INNER[p] * channels; c < channels; c++, i++) pool[c] += x[i] / 64;
  const h = new Float32Array(hidden);
  for (let j = 0; j < hidden; j++) {
    let sum = se.b1[j];
    for (let c = 0; c < channels; c++) sum += se.w1[j * channels + c] * pool[c];
    h[j] = Math.max(0, sum);
  }
  const gate = new Float32Array(channels * 2);
  for (let j = 0; j < channels * 2; j++) {
    let sum = se.b2[j];
    for (let c = 0; c < hidden; c++) sum += se.w2[j * hidden + c] * h[c];
    gate[j] = j < channels ? 1 / (1 + Math.exp(-sum)) : sum;
  }
  for (let p = 0; p < 64; p++) for (let c = 0, i = INNER[p] * channels; c < channels; c++, i++) x[i] = x[i] * gate[c] + gate[channels + c];
}

export class MaiaNetwork {
  private readonly channels: number;
  private readonly input: Conv;
  private readonly blocks: { conv1: Conv; conv2: Conv; se: SqueezeExcite }[];
  private readonly policy1: Conv;
  private readonly policy: Conv;

  constructor(w: MaiaWeights) {
    const c = w.channels;
    this.channels = c;
    this.input = prepare(w.input, INPUT_PLANES, c);
    this.blocks = w.blocks.map((b) => ({ conv1: prepare(b.conv1, c, c), conv2: prepare(b.conv2, c, c), se: b.se }));
    this.policy1 = prepare(w.policy1, c, c);
    this.policy = prepare(w.policy, c, POLICY_PLANES);
  }

  static fromBytes(bytes: Uint8Array): MaiaNetwork {
    return new MaiaNetwork(parseWeights(bytes));
  }

  /**
   * @param planes 112 planes of 64 squares, [plane][square] with a1 first, from the mover's side.
   * @returns 80 x 64 move logits, [plane][from square].
   */
  run(planes: Float32Array): Float32Array {
    const c = this.channels;
    const x0 = new Float32Array(CELLS * INPUT_PLANES);
    for (let pl = 0; pl < INPUT_PLANES; pl++) for (let sq = 0; sq < 64; sq++) x0[INNER[sq] * INPUT_PLANES + pl] = planes[pl * 64 + sq];
    let x = new Float32Array(CELLS * c);
    conv3x3(this.input, x0, x, true);
    const mid = new Float32Array(CELLS * c);
    for (const b of this.blocks) {
      const y = new Float32Array(CELLS * c);
      conv3x3(b.conv1, x, mid, true);
      conv3x3(b.conv2, mid, y, false);
      squeezeExcite(b.se, y, c);
      for (let i = 0; i < y.length; i++) y[i] = Math.max(0, y[i] + x[i]);
      // Padding must stay zero: the additions above never touch it because both inputs are zero there.
      x = y;
    }
    conv3x3(this.policy1, x, mid, true);
    const out = new Float32Array(CELLS * POLICY_PLANES);
    conv3x3(this.policy, mid, out, false);
    const logits = new Float32Array(POLICY_PLANES * 64);
    for (let sq = 0; sq < 64; sq++) for (let pl = 0; pl < POLICY_PLANES; pl++) logits[pl * 64 + sq] = out[INNER[sq] * POLICY_PLANES + pl];
    return logits;
  }
}
