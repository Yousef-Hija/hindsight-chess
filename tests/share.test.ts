import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ERROR_LABELS } from '@/config/labels';
import { LABEL_PALETTES } from '@/config/look';
import { keyMoments } from '@/core/review/scores';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { GifFilm } from '@/share/encode';
import { fileSize } from '@/share/deliver';
import { storyboard, type FilmPlan } from '@/share/storyboard';
import { cardPly, shotAt } from '@/share/card';

const dir = new URL('../e2e/fixtures/', import.meta.url);
const all = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { game: GameRecord; review: GameReview });
const { game, review } = JSON.parse(readFileSync(new URL('trap.json', dir), 'utf8')) as { game: GameRecord; review: GameReview };
const PLAN: FilmPlan = { count: 5, speed: 'normal', best: true, orientation: 'w', colors: LABEL_PALETTES.standard.colors };

/** Decodes a GIF the way a browser plays it, into one picture per frame. */
function decode(gif: Uint8Array): { width: number; height: number; loops: number | null; frames: { delay: number; rgb: number[] }[] } {
  let p = 0;
  const u8 = () => gif[p++];
  const u16 = () => u8() | (u8() << 8);
  const table = (size: number) => Array.from({ length: size }, () => (u8() << 16) | (u8() << 8) | u8());
  const blocks = () => {
    const out: number[] = [];
    for (let n = u8(); n; n = u8()) for (let i = 0; i < n; i++) out.push(u8());
    return out;
  };
  const lzw = (min: number, data: number[]): number[] => {
    const [clear, end] = [1 << min, (1 << min) + 1];
    let [size, bits, held, at] = [min + 1, 0, 0, 0];
    let dict: number[][] = [];
    const reset = () => { dict = Array.from({ length: end + 1 }, (_, i) => (i < clear ? [i] : [])); size = min + 1; };
    const out: number[] = [];
    let prev: number[] | null = null;
    reset();
    for (;;) {
      while (bits < size) { held |= data[at++] << bits; bits += 8; }
      const code = held & ((1 << size) - 1);
      held >>= size;
      bits -= size;
      if (code === end) return out;
      if (code === clear) { reset(); prev = null; continue; }
      const entry: number[] = dict[code] ?? [...prev!, prev![0]];
      for (const v of entry) out.push(v);
      if (prev && dict.length < 4096) dict.push([...prev, entry[0]]);
      if (dict.length === 1 << size && size < 12) size++;
      prev = entry;
    }
  };
  expect(String.fromCharCode(...gif.slice(0, 6))).toBe('GIF89a');
  p = 6;
  const [width, height] = [u16(), u16()];
  const flags = u8();
  p += 2;
  const global = flags & 0x80 ? table(2 << (flags & 7)) : [];
  const screen = new Array<number>(width * height).fill(-1);
  const frames: { delay: number; rgb: number[] }[] = [];
  let loops: number | null = null;
  let control = { delay: 0, clear: -1, dispose: 0 };
  for (;;) {
    const kind = u8();
    if (kind === 0x3b) return { width, height, loops, frames };
    if (kind === 0x21) {
      const label = u8();
      const data = blocks();
      if (label === 0xf9) control = { delay: (data[1] | (data[2] << 8)) * 10, clear: data[0] & 1 ? data[3] : -1, dispose: (data[0] >> 2) & 7 };
      else if (label === 0xff) loops = data[12] | (data[13] << 8);
      continue;
    }
    expect(kind).toBe(0x2c);
    expect([u16(), u16(), u16(), u16()]).toEqual([0, 0, width, height]);
    const local = u8();
    const colors = local & 0x80 ? table(2 << (local & 7)) : global;
    const pixels = lzw(u8(), blocks());
    expect(pixels).toHaveLength(width * height);
    // Anything but "leave it" would make unchanged pixels vanish.
    expect(control.dispose).toBe(1);
    pixels.forEach((v, i) => { if (v !== control.clear) screen[i] = colors[v]; });
    frames.push({ delay: control.delay, rgb: [...screen] });
  }
}

const picture = (colors: number[]): ArrayBuffer => new Uint32Array(colors.map((c) => (0xff000000 | ((c & 0xff) << 16) | (c & 0xff00) | (c >> 16)) >>> 0)).buffer;

describe('GIF encoder', () => {
  it('plays back exactly what went in', () => {
    const [w, h] = [20, 10];
    const base = Array.from({ length: w * h }, (_, i) => ((i % 5) * 0x301810 + 0x102030));
    const moved = base.map((c, i) => (i % 7 === 0 ? 0xd83c30 : c));
    const back = base.map((c, i) => (i < 3 ? 0xf1ece3 : c));
    const film = new GifFilm(w, h);
    for (const [px, ms] of [[base, 1000], [moved, 40], [moved, 500], [back, 2300]] as const) film.add(picture(px), ms);
    const gif = decode(film.finish());
    expect([gif.width, gif.height, gif.loops]).toEqual([w, h, 0]);
    expect(gif.frames.map((f) => f.delay)).toEqual([1000, 40, 500, 2300]);
    const near = (a: number[], b: number[]) => a.every((c, i) => [16, 8, 0].every((s) => Math.abs(((c >> s) & 255) - ((b[i] >> s) & 255)) <= 1));
    [base, moved, moved, back].forEach((px, i) => expect(near(gif.frames[i].rgb, px), `frame ${i}`).toBe(true));
  });
  it('copes with more colours than a frame can hold', () => {
    const film = new GifFilm(40, 40);
    film.add(picture(Array.from({ length: 1600 }, (_, i) => i * 10_331 % 0xffffff)), 100);
    film.add(picture(Array.from({ length: 1600 }, (_, i) => (i + 1) * 7_919 % 0xffffff)), 100);
    expect(decode(film.finish()).frames).toHaveLength(2);
  });
  it('spends little on frames in which little changes', () => {
    const still = Array.from({ length: 10_000 }, (_, i) => (i * 2_654_435 % 200) * 0x010101);
    const size = (frames: number) => {
      const film = new GifFilm(100, 100);
      for (let i = 0; i < frames; i++) film.add(picture(still.map((c, j) => (j === i ? 0xd83c30 : c))), 50);
      return film.finish().length;
    };
    // 10 000 pixels a frame, of which two differ.
    expect((size(11) - size(1)) / 10).toBeLessThan(300);
  });
});

describe('film of key moments', () => {
  it('shows each moment before, during and after the move', () => {
    for (const x of all) {
      const film = storyboard(x.game, x.review, PLAN);
      const moments = keyMoments(x.review.moves, 5);
      expect(film.moments).toBe(moments.length);
      expect(film.frames[0].title).toBeDefined();
      moments.forEach((index, step) => {
        const mine = film.frames.filter((f) => f.step === step);
        const m = x.review.moves[index];
        expect(mine[0].shot.fen).toBe(x.review.positions[index].fen);
        expect(mine.slice(1, 6).every((f) => f.shot.flight)).toBe(true);
        expect(mine[6]).toMatchObject({ shot: { fen: x.review.positions[index + 1].fen, label: m.label }, caption: { label: m.label } });
        const better = ERROR_LABELS.has(m.label) && m.bestUci !== m.uci;
        expect(mine.some((f) => f.caption.text === 'was better')).toBe(better);
      });
      expect(film.frames.at(-1)!.shot.fen).toBe(x.review.positions.at(-1)!.fen);
      for (const f of film.frames) for (const label of [f.caption.label, f.shot.label]) if (label) expect(film.labels).toContain(label);
    }
  });
  it('keeps the moments that matter most when there are too many', () => {
    const top = keyMoments(review.moves, 3);
    expect(top).toHaveLength(3);
    const worst = review.moves.filter((m) => m.label === 'blunder').sort((a, b) => b.loss - a.loss)[0];
    expect(top).toContain(worst.index);
    expect([...top].sort((a, b) => a - b)).toEqual(top);
  });
  it('shows what a trap was waiting for', () => {
    const frames = storyboard(game, review, { ...PLAN, count: 10 }).frames.filter((f) => f.caption.label === 'tricky');
    expect(frames).toHaveLength(2);
    expect(frames[1].shot.arrows).toHaveLength(1);
    expect(frames[1].caption.text).toBe('would walk into it');
  });
  it('can leave the better moves out, and changes its pace', () => {
    const length = (p: Partial<FilmPlan>) => storyboard(game, review, { ...PLAN, ...p }).frames.reduce((a, f) => a + f.ms, 0);
    expect(length({ best: false })).toBeLessThan(length({}));
    expect(length({ speed: 'fast' })).toBeLessThan(length({}));
    expect(length({ speed: 'slow' })).toBeGreaterThan(length({}));
  });
  it('still works for a game without a single key moment', () => {
    const calm: GameReview = { ...review, moves: review.moves.map((m) => ({ ...m, label: 'best' })) };
    const film = storyboard(game, calm, PLAN);
    expect(film.moments).toBe(0);
    expect(film.frames).toHaveLength(2);
    expect(cardPly(calm)).toBe(calm.moves.length);
  });
});

describe('review picture', () => {
  it('chooses the move that mattered most, with the better one as an arrow', () => {
    const ply = cardPly(review);
    expect(review.moves[ply - 1].label).toBe('blunder');
    expect(shotAt(review, ply, 'b')).toMatchObject({ label: 'blunder', orientation: 'b', arrows: [{ from: review.moves[ply - 1].bestUci!.slice(0, 2) }] });
    expect(shotAt(review, 0, 'w')).toMatchObject({ label: null, lastMove: null, arrows: [] });
  });
});

describe('file sizes', () => {
  it('are easy to read', () => {
    expect([10, 2048, 360_000, 1_500_000, 25_000_000].map(fileSize)).toEqual(['1 KB', '2 KB', '352 KB', '1.4 MB', '24 MB']);
  });
});
