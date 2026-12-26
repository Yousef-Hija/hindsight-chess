/**
 * What accuracy is usual in each area for a player with a given overall accuracy. The dashboard needs this to
 * name a weakness: the raw numbers differ between phases for everybody.
 *
 *   npx tsx scripts/corpus/areas.ts dump-a dump-b
 */
import { readFileSync } from 'node:fs';
import { relabel } from '@/core/review/explain';
import type { GameReview, SkillArea } from '@/core/review/types';
import { digestOf } from '@/core/stats/digest';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { CACHE_DIR } from './games';

const names = process.argv.slice(2);
const reviews = names.flatMap((n) => JSON.parse(readFileSync(new URL(`${n}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[]);
const AREAS: SkillArea[] = ['opening', 'middlegame', 'endgame', 'tactics', 'defense'];
// Under today's rules, whatever they were when the games were reviewed.
const book = nodeBook();
const sides = reviews.flatMap(({ game, review }) => Object.values(digestOf(relabel(game, review, book)).sides));
console.log(`${reviews.length} games, ${sides.length} sides`);
for (const area of AREAS) {
  // Weighted by moves: a phase of two moves says little.
  const pts = sides.flatMap((s) => { const a = s.areas[area]; return a ? [{ x: s.accuracy, y: a[0], n: a[1] }] : []; });
  const sum = (f: (p: (typeof pts)[number]) => number) => pts.reduce((a, p) => a + p.n * f(p), 0);
  const W = sum(() => 1), mx = sum((p) => p.x) / W, my = sum((p) => p.y) / W;
  const slope = sum((p) => (p.x - mx) * (p.y - my)) / sum((p) => (p.x - mx) ** 2);
  const rest = Math.sqrt(sum((p) => (p.y - my - slope * (p.x - mx)) ** 2) / W);
  const half = [pts.filter((p) => p.x < 75), pts.filter((p) => p.x >= 75)].map((h) => { const w = h.reduce((a, p) => a + p.n, 0); return h.reduce((a, p) => a + p.n * (p.y - p.x), 0) / w; });
  console.log(`${area.padEnd(11)} sides ${String(pts.length).padStart(3)} moves ${String(W).padStart(4)}  mean ${my.toFixed(1)} at overall ${mx.toFixed(1)}, offset ${(my - mx).toFixed(1)}, slope ${slope.toFixed(2)}, spread ${rest.toFixed(1)}  offset below 75: ${half[0].toFixed(1)}, above: ${half[1].toFixed(1)}`);
}
