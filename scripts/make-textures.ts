/**
 * Draws the surfaces of the boards from noise and saves them as public/boards/*.webp.
 * Each picture holds 8 x 8 squares in neutral grey, where mid-grey changes nothing. The app lays it over two plain
 * colours with a blend mode, so every surface goes with every pair of colours.
 *
 *   npm run textures            all of them
 *   npm run textures wood       only some
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const CELL = 160;
const QUALITY = 0.6;

/** Runs in the page, which can encode WebP. */
function paint([name, cell, quality]: [string, number, number]): Promise<string> {
  // ---- noise ----
  let seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7);
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const table = Array.from({ length: 512 }, () => random() * 2 - 1);
  const order = Array.from({ length: 512 }, (_, i) => i);
  for (let i = 511; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const lattice = (x: number, y: number) => table[order[(order[x & 511] + y) & 511]];
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  /** Smooth noise from -1 to 1. */
  const noise = (x: number, y: number) => {
    const [xi, yi] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [fade(x - xi), fade(y - yi)];
    const top = lattice(xi, yi) * (1 - u) + lattice(xi + 1, yi) * u;
    return top * (1 - v) + (lattice(xi, yi + 1) * (1 - u) + lattice(xi + 1, yi + 1) * u) * v;
  };
  const cloud = (x: number, y: number, octaves = 4) => {
    let [sum, size, scale] = [0, 0.5, 1];
    for (let i = 0; i < octaves; i++) { sum += noise(x * scale + i * 37.7, y * scale + i * 11.3) * size; size /= 2; scale *= 2.03; }
    return sum;
  };

  // ---- surfaces: u and v run from 0 to 1 inside a square, (a, b) is a place of its own in the noise ----
  type Surface = (u: number, v: number, a: number, b: number, dark: boolean) => number;
  const edge = (u: number, v: number, width: number) => Math.max(0, 1 - Math.min(u, v) / width) - Math.max(0, 1 - Math.min(1 - u, 1 - v) / width);
  const SURFACES: Record<string, Surface> = {
    wood(u, v, a, b) {
      // Nearly straight grain: wide soft bands, a few thin lines, and fine pores.
      const x = u + cloud(u * 0.9 + a, v * 0.45 + b, 3) * 0.07;
      const band = noise(x * 2.6 + a * 3, v * 0.3 + b);
      const stripe = noise(x * 9.5 + a * 5, v * 0.45 + b * 2);
      const line = noise(x * 30 + a * 7, v * 1.3 + b);
      const pore = noise(x * 88 + a, v * 13 + b) * 0.6 + noise(x * 150 + a * 2, v * 40 + b) * 0.6;
      return 0.507 + band * 0.045 + stripe * 0.06 + line * 0.035 + pore * 0.055;
    },
    burl(u, v, a, b) {
      const [wx, wy] = [cloud(u * 1.7 + a, v * 1.7 + b), cloud(u * 1.7 + a + 9, v * 1.7 + b + 4)];
      const rings = Math.sin((u * 1.3 + wx * 2.6 + wy * 1.1) * 21);
      const eye = cloud(u * 5 + wx * 3 + a, v * 5 + wy * 3 + b);
      return 0.5 + rings * 0.055 + eye * 0.17 + noise(u * 60 + wx * 20 + a, v * 9 + b) * 0.035;
    },
    marble(u, v, a, b) {
      const [wx, wy] = [cloud(u * 1.5 + a, v * 1.5 + b, 5), cloud(u * 1.5 + a + 17, v * 1.5 + b + 5, 5)];
      const vein = (turn: number, thin: number) => (1 - Math.abs(Math.sin((u * Math.cos(turn) + v * Math.sin(turn) + wx * 1.35 + wy * 0.5) * 3.6 + a))) ** thin;
      return 0.53 + cloud(u * 2.4 + a, v * 2.4 + b, 5) * 0.16 - vein(0.7, 16) * 0.24 - vein(2.1, 30) * 0.16;
    },
    stone(u, v, a, b) {
      const speck = noise(u * 74 + a, v * 74 + b);
      const pit = Math.max(0, noise(u * 21 + a * 3, v * 21 + b) - 0.62);
      return 0.5 + cloud(u * 3 + a, v * 3 + b, 5) * 0.2 + speck * 0.07 - pit * 0.6 + edge(u, v, 0.03) * 0.05;
    },
    paper(u, v, a, b) {
      const fibre = noise(u * 9 + cloud(u * 6 + a, v * 6 + b) * 5 + a, v * 70 + b) * 0.5 + noise(u * 70 + b, v * 9 + cloud(u * 6 + b, v * 6 + a) * 5 + a) * 0.5;
      return 0.5 + cloud(u * 1.2 + a, v * 1.2 + b, 5) * 0.17 + fibre * 0.05;
    },
    metal(u, v, a, b, dark) {
      const brush = noise(u * 1.4 + a, v * 96 + b) * 0.6 + noise(u * 3 + a, v * 44 + b) * 0.4;
      const across = dark ? u - v : u + v - 1;
      return 0.5 + brush * 0.075 + Math.cos(across * 3.4) * 0.075 - 0.045 + edge(u, v, 0.035) * 0.12;
    },
    glass(u, v, a, b) {
      const shine = Math.max(0, 1 - Math.abs(u + v * 0.55 - 0.42) / 0.16) * 0.09 + Math.max(0, 1 - Math.abs(u + v * 0.55 - 0.72) / 0.05) * 0.07;
      return 0.5 + (0.5 - v) * 0.16 + (0.5 - u) * 0.05 + shine + edge(u, v, 0.045) * 0.16 + cloud(u + a, v + b, 3) * 0.035;
    },
    cloth(u, v, a, b) {
      const weave = Math.sin(u * 201) * Math.sin(v * 201);
      return 0.5 + weave * 0.05 + noise(u * 100 + a, v * 100 + b) * 0.05 + cloud(u * 1.6 + a, v * 1.6 + b) * 0.07;
    },
  };

  const size = cell * 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const surface = SURFACES[name];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const [a, b] = [random() * 400, random() * 400];
      const tone = (random() - 0.5) * 0.05;
      const dark = (row + col) % 2 === 1;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const grey = Math.round(Math.min(1, Math.max(0, surface((x + 0.5) / cell, (y + 0.5) / cell, a, b, dark) + tone)) * 255);
          const at = ((row * cell + y) * size + col * cell + x) * 4;
          image.data[at] = image.data[at + 1] = image.data[at + 2] = grey;
          image.data[at + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return new Promise((done) => canvas.toBlob((blob) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(',')[1]);
    reader.readAsDataURL(blob!);
  }, 'image/webp', quality));
}

const ALL = ['wood', 'burl', 'marble', 'stone', 'paper', 'metal', 'glass', 'cloth'];
const wanted = process.argv.slice(2);
const out = new URL('../public/boards/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  await Promise.all((wanted.length ? wanted : ALL).map(async (name) => {
    const page = await browser.newPage();
    // tsx names the functions it compiles with a helper that the page lacks.
    await page.evaluate('globalThis.__name = (f) => f');
    const bytes = Buffer.from(await page.evaluate(paint, [name, CELL, QUALITY] as [string, number, number]), 'base64');
    writeFileSync(new URL(`${name}.webp`, out), bytes);
    console.log(name, `${Math.round(bytes.length / 1024)} KB`);
  }));
} finally {
  await browser.close();
}
