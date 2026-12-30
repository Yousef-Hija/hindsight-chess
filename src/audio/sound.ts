/**
 * Every sound is synthesised here with Web Audio: wooden knocks for moves and a short motif per label.
 * No sample files, so there is nothing to load and nothing borrowed.
 */
import type { LabelId } from '@/config/labels';
import { useSettings } from '@/store/settings';

export type MoveSound = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'illegal' | 'end' | 'start' | 'tick' | 'solved' | 'failed';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** The one audio context of the page, made when first needed. Browsers start it with a tap or a key. */
export function audioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext();
  return ctx;
}

function audio(): { ac: AudioContext; out: GainNode } | null {
  const s = useSettings.getState();
  if (!s.sound || s.volume <= 0) return null;
  const ac = audioContext();
  if (!ac) return null;
  if (!master) {
    master = ac.createGain();
    const comp = ac.createDynamicsCompressor();
    master.connect(comp).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 1073741823.5) - 1;
    }
  }
  if (ac.state !== 'running') void ac.resume().catch(() => {});
  master.gain.value = s.volume;
  return { ac, out: master };
}

interface Tone {
  f: number;
  /** Start offset and length in seconds. */
  at?: number;
  len?: number;
  gain?: number;
  type?: OscillatorType;
  /** Glide to this frequency. */
  to?: number;
}

function tone(ac: AudioContext, out: AudioNode, t0: number, { f, at = 0, len = 0.2, gain = 0.2, type = 'sine', to }: Tone): void {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  const start = t0 + at;
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + len);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + len);
  osc.connect(g).connect(out);
  osc.start(start);
  osc.stop(start + len + 0.02);
}

/** A piece meeting a wooden board: a filtered noise burst plus a short low thump. */
function knock(ac: AudioContext, out: AudioNode, t0: number, at: number, pitch: number, gain: number): void {
  const src = ac.createBufferSource();
  src.buffer = noise;
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = pitch;
  band.Q.value = 2.2;
  const g = ac.createGain();
  const start = t0 + at;
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.07);
  src.connect(band).connect(g).connect(out);
  src.start(start, 0, 0.09);
  tone(ac, out, t0, { f: pitch / 5, to: pitch / 8, at, len: 0.07, gain: gain * 0.5, type: 'triangle' });
}

export function playMove(kind: MoveSound): void {
  const a = audio();
  if (!a) return;
  const { ac, out } = a;
  const t = ac.currentTime + 0.005;
  switch (kind) {
    case 'move':
      return knock(ac, out, t, 0, 1150, 0.9);
    case 'capture':
      knock(ac, out, t, 0, 1900, 0.8);
      return knock(ac, out, t, 0.055, 900, 1);
    case 'castle':
      knock(ac, out, t, 0, 1150, 0.8);
      return knock(ac, out, t, 0.12, 1000, 0.9);
    case 'check':
      knock(ac, out, t, 0, 1200, 0.8);
      return tone(ac, out, t, { f: 880, at: 0.03, len: 0.16, gain: 0.13, type: 'triangle' });
    case 'promote':
      knock(ac, out, t, 0, 1200, 0.7);
      return [523, 659, 784].forEach((f, i) => tone(ac, out, t, { f, at: 0.05 + i * 0.06, len: 0.22, gain: 0.12 }));
    case 'illegal':
      return tone(ac, out, t, { f: 170, to: 130, len: 0.12, gain: 0.2, type: 'triangle' });
    case 'start':
      return [392, 587].forEach((f, i) => tone(ac, out, t, { f, at: i * 0.09, len: 0.25, gain: 0.12 }));
    case 'end':
      return [587, 440, 294].forEach((f, i) => tone(ac, out, t, { f, at: i * 0.13, len: 0.42, gain: 0.14, type: 'triangle' }));
    case 'tick':
      return tone(ac, out, t, { f: 1500, len: 0.03, gain: 0.05 });
    case 'solved':
      return [523, 784, 1047].forEach((f, i) => tone(ac, out, t, { f, at: i * 0.07, len: 0.26, gain: 0.14 }));
    case 'failed':
      return [330, 262].forEach((f, i) => tone(ac, out, t, { f, at: i * 0.11, len: 0.24, gain: 0.14, type: 'triangle' }));
  }
}

/** One short motif per label, rising for good moves and falling for bad ones. */
const MOTIFS: Record<LabelId, Tone[]> = {
  brilliant: [784, 988, 1175, 1568].map((f, i) => ({ f, at: i * 0.055, len: 0.42, gain: 0.12 })),
  great: [659, 880, 1109].map((f, i) => ({ f, at: i * 0.06, len: 0.3, gain: 0.12 })),
  best: [{ f: 659, len: 0.14, gain: 0.11 }, { f: 988, at: 0.07, len: 0.26, gain: 0.11 }],
  excellent: [{ f: 740, len: 0.12, gain: 0.09 }, { f: 880, at: 0.06, len: 0.2, gain: 0.09 }],
  good: [{ f: 698, len: 0.18, gain: 0.08 }],
  book: [{ f: 392, len: 0.1, gain: 0.09, type: 'triangle' }, { f: 392, at: 0.09, len: 0.14, gain: 0.07, type: 'triangle' }],
  forced: [{ f: 330, len: 0.16, gain: 0.09, type: 'triangle' }],
  tricky: [{ f: 622, len: 0.1, gain: 0.1 }, { f: 880, at: 0.07, len: 0.1, gain: 0.1 }, { f: 740, at: 0.14, len: 0.28, gain: 0.11, to: 784 }],
  inaccuracy: [{ f: 494, len: 0.14, gain: 0.1, type: 'triangle' }, { f: 440, at: 0.1, len: 0.22, gain: 0.1, type: 'triangle' }],
  miss: [{ f: 587, len: 0.12, gain: 0.1, type: 'triangle' }, { f: 587, at: 0.12, len: 0.3, gain: 0.1, type: 'triangle', to: 392 }],
  mistake: [{ f: 392, len: 0.16, gain: 0.13, type: 'triangle' }, { f: 311, at: 0.12, len: 0.3, gain: 0.13, type: 'triangle' }],
  blunder: [{ f: 294, len: 0.18, gain: 0.14, type: 'sawtooth' }, { f: 208, at: 0.13, len: 0.42, gain: 0.14, type: 'sawtooth', to: 139 }],
};

/** Loudness of the label sounds under a voice that starts together with them. */
const UNDER_WORDS = 0.4;
let under = 1;
/** While a voiced coach talks about every move, the label sounds stay in the background. Returns how to end that. */
export function giveWay(): () => void {
  under = UNDER_WORDS;
  return () => void (under = 1);
}

export function playLabel(id: LabelId, delay = 0.12): void {
  const a = audio();
  if (!a) return;
  // Soften the sawtooth motifs so a blunder sounds glum rather than harsh.
  const soft = a.ac.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 1800;
  soft.connect(a.out);
  const target = id === 'blunder' ? soft : a.out;
  const t = a.ac.currentTime + delay;
  for (const n of MOTIFS[id]) tone(a.ac, target, t, { ...n, gain: n.gain! * under });
}

/** Picks the move sound from SAN. */
export function soundForSan(san: string): MoveSound {
  if (san.endsWith('#')) return 'end';
  if (san.endsWith('+')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  return san.includes('x') ? 'capture' : 'move';
}
