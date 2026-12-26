/** How far game ratings are from real ones, with and without knowing the players' own: npx tsx scripts/corpus/check-rating.ts a b */
import { readFileSync } from 'node:fs';
import { relabel } from '@/core/review/explain';
import { estimateRating, playedOnChesscom } from '@/core/review/scores';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { CACHE_DIR } from './games';

const book = nodeBook();
for (const name of process.argv.slice(2)) {
  const all = JSON.parse(readFileSync(new URL(`dump-${name}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[];
  const rows: { rating: number; alone: number; shown: number }[] = [];
  for (const { game, review: stored } of all) {
    const { sides, moves } = relabel(game, stored, book);
    for (const c of ['w', 'b'] as const) {
      const rating = (c === 'w' ? game.white : game.black).rating;
      const judged = moves.filter((m) => m.color === c && m.label !== 'book' && m.label !== 'forced').length;
      if (rating === null || judged < 12) continue;
      // Judged as if the game were long, so nothing but accuracy counts.
      rows.push({ rating, alone: estimateRating(sides[c].accuracy, 1e6, null, playedOnChesscom(game))!, shown: sides[c].estimatedRating! });
    }
  }
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  console.log(`${name}: ${rows.length} sides, mean rating ${mean(rows.map((r) => r.rating)).toFixed(0)}`);
  console.log(`  from accuracy alone: mean ${mean(rows.map((r) => r.alone)).toFixed(0)}, median error ${median(rows.map((r) => r.alone - r.rating))}, typical miss ${median(rows.map((r) => Math.abs(r.alone - r.rating)))}`);
  console.log(`  as shown:            mean ${mean(rows.map((r) => r.shown)).toFixed(0)}, median error ${median(rows.map((r) => r.shown - r.rating))}, typical miss ${median(rows.map((r) => Math.abs(r.shown - r.rating)))}`);
}
