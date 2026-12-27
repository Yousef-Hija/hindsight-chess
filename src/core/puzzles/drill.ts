/**
 * Sprints, survival and battles: a ladder of puzzles that get harder one by one. The same seed gives the same ladder everywhere,
 * so two people can race without a server between them.
 */
import type { RatedPuzzle } from './pack';
import { solveChance } from './rating';

export const DRILL = {
  /** Rating of the first puzzle, and how much harder each next one is. */
  start: 450,
  step: 42,
  top: 2900,
  /** Mistakes that end a run. */
  lives: 3,
} as const;

/** What someone did with one puzzle, and when, in milliseconds from the start. */
export interface Beat {
  at: number;
  ok: boolean;
}

/** Mulberry32: small, fast, and the same in every browser. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const newSeed = (): number => Math.floor(Math.random() * 0xffffffff);
export const ladderFor = (seed: number, ladders: number): string => `ladder-${seed % ladders}`;

const wanted = (i: number): number => Math.min(DRILL.top, DRILL.start + DRILL.step * i);

/** Puzzles of a pack in the order of a run. `pack` is sorted by rating. */
export function climb(pack: readonly RatedPuzzle[], seed: number, length = 150): RatedPuzzle[] {
  const random = dice(seed);
  const used = new Set<number>();
  const out: RatedPuzzle[] = [];
  for (let i = 0; i < length; i++) {
    const target = wanted(i);
    const near: number[] = [];
    for (let reach = 35; near.length < 4 && reach < 3000; reach *= 2) {
      near.length = 0;
      pack.forEach((p, at) => { if (!used.has(at) && Math.abs(p.rating - target) <= reach) near.push(at); });
    }
    if (!near.length) break;
    const at = near[Math.floor(random() * near.length)];
    used.add(at);
    out.push(pack[at]);
  }
  return out;
}

export interface Tally {
  score: number;
  misses: number;
  /** Out of lives. */
  over: boolean;
}

/** How a run stands after some time. */
export function tally(beats: readonly Beat[], ms: number): Tally {
  let score = 0;
  let misses = 0;
  for (const b of beats) {
    if (b.at > ms || misses >= DRILL.lives) break;
    if (b.ok) score++;
    else misses++;
  }
  return { score, misses, over: misses >= DRILL.lives };
}

/** Longest row of solved puzzles. */
export function longestRow(beats: readonly Beat[]): number {
  let best = 0;
  let now = 0;
  for (const b of beats) {
    now = b.ok ? now + 1 : 0;
    best = Math.max(best, now);
  }
  return best;
}

// ---- opponents --------------------------------------------------------------------------------------------

export interface Bot {
  id: string;
  name: string;
  rating: number;
  about: string;
  /** Colours of the portrait: background, then pawn. */
  colors: [string, string];
}

export const BOTS: readonly Bot[] = [
  { id: 'otis', name: 'Otis', rating: 700, about: 'Knows how the pieces move. Most of them.', colors: ['#ffd9a0', '#b56a1f'] },
  { id: 'wren', name: 'Wren', rating: 1000, about: 'Quick to spot a free piece, and quick to grab it.', colors: ['#c9e8b4', '#4a7a2c'] },
  { id: 'basil', name: 'Basil', rating: 1300, about: 'Loves forks. Sees them even where there are none.', colors: ['#bfe3e0', '#23776f'] },
  { id: 'juno', name: 'Juno', rating: 1600, about: 'Plays every evening, and it shows.', colors: ['#c4def7', '#2f6ea8'] },
  { id: 'magda', name: 'Magda', rating: 1900, about: 'Calm hands. Counts to the end before moving.', colors: ['#dccff8', '#6646b3'] },
  { id: 'tariq', name: 'Tariq', rating: 2200, about: 'Gives up a queen without blinking.', colors: ['#f8cfe3', '#a63a72'] },
  { id: 'ilse', name: 'Ilse', rating: 2500, about: 'Has seen this position before. And that one.', colors: ['#f7c8c2', '#b03a2f'] },
  { id: 'nova', name: 'Nova', rating: 2800, about: 'Hardly ever wrong, and never slow.', colors: ['#d6d3ce', '#33302c'] },
];

const normal = (random: () => number): number => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** How someone of this rating gets through a ladder in a hurry. */
export function simulate(rating: number, ladder: readonly RatedPuzzle[], seconds: number, seed: number): Beat[] {
  const random = dice(seed ^ 0x5bd1e995);
  const beats: Beat[] = [];
  let ms = 0;
  let misses = 0;
  // Nobody plays at their best against the clock.
  const level = rating + 120;
  for (const p of ladder) {
    const chance = solveChance(level, p.rating, 60);
    const ok = random() < 0.05 + 0.93 * chance;
    // Easy ones take a glance and the time to move the pieces. Hard ones take thought, up to a point.
    const thought = 1.9 + 15 * (1 - chance) ** 1.1;
    const moves = 0.75 * (p.moves.length / 2);
    ms += 1000 * (thought * Math.exp(0.38 * normal(random)) * (2.6 - rating / 1650) + moves);
    if (ms > (seconds || Infinity) * 1000) break;
    beats.push({ at: Math.round(ms), ok });
    if (!ok && ++misses >= DRILL.lives) break;
  }
  return beats;
}

// ---- challenges as links ------------------------------------------------------------------------------------

export interface Challenge {
  seed: number;
  /** Seconds on the clock, or 0 for survival. */
  seconds: number;
  name: string;
  beats: Beat[];
}

const VERSION = 1;
const NAME_MAX = 24;
const toBase64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromBase64Url = (text: string): Uint8Array => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Everything a friend needs to race against a run: about a hundred letters. */
export function writeChallenge(c: Challenge): string {
  const name = new TextEncoder().encode([...c.name.trim()].slice(0, NAME_MAX).join(''));
  const out = [VERSION, c.seed & 255, (c.seed >>> 8) & 255, (c.seed >>> 16) & 255, c.seed >>> 24, c.seconds & 255, c.seconds >> 8, name.length, ...name];
  let last = 0;
  for (const b of c.beats) {
    // Tenths of a second since the one before. The lowest bit says whether it was solved.
    const tenths = Math.max(0, Math.round(b.at / 100));
    let v = ((tenths - last) << 1) | (b.ok ? 1 : 0);
    last = tenths;
    for (; v > 127; v >>>= 7) out.push((v & 127) | 128);
    out.push(v);
  }
  return toBase64Url(Uint8Array.from(out));
}

/** Null for anything that is not a challenge. */
export function readChallenge(code: string): Challenge | null {
  try {
    const b = fromBase64Url(code);
    if (b[0] !== VERSION || b.length < 8 || b.length > 2000) return null;
    const seed = (b[1] | (b[2] << 8) | (b[3] << 16)) + b[4] * 0x1000000;
    const seconds = b[5] | (b[6] << 8);
    const from = 8 + b[7];
    if (seconds > 3600 || from > b.length) return null;
    const name = new TextDecoder().decode(b.subarray(8, from)).replace(/\p{C}/gu, '').trim();
    const beats: Beat[] = [];
    let tenths = 0;
    for (let at = from; at < b.length;) {
      let v = 0;
      for (let shift = 0; ; shift += 7) {
        if (at >= b.length || shift > 21) return null;
        const byte = b[at++];
        v |= (byte & 127) << shift;
        if (byte < 128) break;
      }
      tenths += v >> 1;
      beats.push({ at: tenths * 100, ok: (v & 1) === 1 });
    }
    return { seed, seconds, name: [...name].slice(0, NAME_MAX).join('') || 'A friend', beats };
  } catch {
    return null;
  }
}
