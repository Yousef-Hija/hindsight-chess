/** How the quick depth-10 accuracy of fit-rating.ts relates to the accuracy of a real review, on the same games. */
import { readFileSync } from 'node:fs';
import { ENGINE } from '@/config/engine';
import { EvalCache } from '@/core/engine/cache';
import { evaluateAll } from '@/core/review/analyze';
import { relabel } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';
import { CACHE_DIR } from './games';
import { quickSides } from './quick';

const all = JSON.parse(readFileSync(new URL(`dump-${process.argv[2] ?? 'a'}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[];
const engines = Number(process.argv[3] ?? 1);
const pool = nodePool(engines, 32);
const cache = new EvalCache(null, ENGINE.id);
const book = nodeBook();
const pairs: [number, number][] = [];
let next = 0;
await Promise.all(Array.from({ length: engines }, async () => {
  while (next < all.length) {
    const { game, review } = all[next++];
    const fens = review.positions.map((p) => p.fen);
    const positions = await evaluateAll(fens.map((fen) => ({ fen, depth: 10, multipv: 3, capMs: 3000 })), { pool, cache });
    const quick = quickSides(game, positions);
    // Under today's rules, whatever they were when the game was reviewed.
    const { sides } = relabel(game, review, book);
    for (const color of ['w', 'b'] as const) pairs.push([quick[color].accuracy, sides[color].accuracy]);
  }
}));
pool.dispose();
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const [mx, my] = [mean(pairs.map((p) => p[0])), mean(pairs.map((p) => p[1]))];
const sxy = pairs.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0);
const sxx = pairs.reduce((s, [x]) => s + (x - mx) ** 2, 0);
const syy = pairs.reduce((s, [, y]) => s + (y - my) ** 2, 0);
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
console.log(`${pairs.length} sides: depth 10 mean ${mx.toFixed(1)} median ${median(pairs.map((p) => p[0])).toFixed(1)}, review mean ${my.toFixed(1)} median ${median(pairs.map((p) => p[1])).toFixed(1)}`);
console.log(`review = ${(my - (sxy / sxx) * mx).toFixed(2)} + ${(sxy / sxx).toFixed(3)} * depth10, r = ${(sxy / Math.sqrt(sxx * syy)).toFixed(3)}, mean difference ${(my - mx).toFixed(2)}`);
