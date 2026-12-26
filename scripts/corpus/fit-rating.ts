/**
 * Measures typical game accuracy by rating on real rated games, for RATING.curve in the config.
 *
 *   npx tsx scripts/corpus/fit-rating.ts [games per band=30] [depth=10] [part=1/1]
 *   npx tsx scripts/corpus/fit-rating.ts report
 *
 * Moves are judged by the same code as a review, without the deeper second look.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { ENGINE } from '@/config/engine';
import { gameFens } from '@/core/chess/replay';
import { EvalCache } from '@/core/engine/cache';
import { evaluateAll } from '@/core/review/analyze';
import { moveFacts, staticFacts, type GameFacts, type MoveFacts } from '@/core/review/classify';
import { moveAccuracy } from '@/core/review/expected';
import { gameAccuracy, volatilityWeights } from '@/core/review/scores';
import { nodeBook } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';
import { CACHE_DIR, loadCorpus, sample, toGameRecord } from './games';

const OUT = new URL('rating-fit.jsonl', CACHE_DIR);
const BANDS = [[800, 1100], [1100, 1300], [1300, 1500], [1500, 1700], [1700, 1900], [1900, 2100], [2100, 2700]] as const;
interface Row { id: string; rating: number; accuracy: number; judged: number }

if (process.argv[2] !== 'report') {
  const perBand = Number(process.argv[2] ?? 30);
  const depth = Number(process.argv[3] ?? 10);
  const done = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Row).id) : []);
  const corpus = (await loadCorpus()).filter((g) => g.sans.length >= 40 && g.sans.length <= 140 && Math.abs(g.white - g.black) < 150);
  const games = BANDS.flatMap(([a, b]) => sample(corpus.filter((g) => (g.white + g.black) / 2 >= a && (g.white + g.black) / 2 < b), perBand, 5)).filter((g) => !done.has(g.id));
  const pool = nodePool(4, 32);
  const book = nodeBook();
  const started = Date.now();
  let next = 0;
  let n = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < games.length) {
      const g = games[next++];
      const game = toGameRecord(g);
      const fens = gameFens(game);
      const theory = fens.map((f) => book.lookup(f) !== null);
      const cache = new EvalCache(null, ENGINE.id);
      const positions = await evaluateAll(fens.map((fen) => ({ fen, depth, multipv: 3, capMs: 3000 })), { pool, cache });
      const facts: GameFacts = { fens, moves: game.moves, positions, theory, openings: fens.map(() => null), ratings: { w: g.white, b: g.black } };
      const moves: MoveFacts[] = game.moves.map((_, i) => moveFacts(facts, i, staticFacts(facts, i)));
      const weights = volatilityWeights(positions);
      for (const color of ['w', 'b'] as const) {
        const mine = moves.filter((m) => m.color === color);
        const quiet = (m: MoveFacts) => m.theory || m.legal === 1;
        const row: Row = {
          id: g.id, rating: color === 'w' ? g.white : g.black, judged: mine.filter((m) => !quiet(m)).length,
          accuracy: gameAccuracy(mine.map((m) => (quiet(m) ? 100 : moveAccuracy(m.loss))), mine.map((m) => weights[m.index])),
        };
        appendFileSync(OUT, `${JSON.stringify(row)}\n`);
      }
      if (++n % 20 === 0) console.error(`${n}/${games.length} ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
  }));
  pool.dispose();
}

const rows = readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row);
const quantile = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))];
console.log('band        n   mean rating   accuracy 10%  median  90%');
const points: [number, number][] = [];
for (const [a, b] of BANDS) {
  const band = rows.filter((r) => r.rating >= a && r.rating < b);
  if (band.length < 5) continue;
  const rating = band.reduce((s, r) => s + r.rating, 0) / band.length;
  const acc = band.map((r) => r.accuracy);
  points.push([quantile(acc, 0.5), rating]);
  console.log(`${a}-${b}`.padEnd(10), String(band.length).padStart(4), rating.toFixed(0).padStart(10), quantile(acc, 0.1).toFixed(1).padStart(14), quantile(acc, 0.5).toFixed(1).padStart(8), quantile(acc, 0.9).toFixed(1).padStart(6));
}
// Straight line of accuracy on rating over single games, as a check on the medians.
const mx = rows.reduce((s, r) => s + r.rating, 0) / rows.length;
const my = rows.reduce((s, r) => s + r.accuracy, 0) / rows.length;
const sxy = rows.reduce((s, r) => s + (r.rating - mx) * (r.accuracy - my), 0);
const sxx = rows.reduce((s, r) => s + (r.rating - mx) ** 2, 0);
const syy = rows.reduce((s, r) => s + (r.accuracy - my) ** 2, 0);
console.log(`accuracy = ${(my - (sxy / sxx) * mx).toFixed(2)} + ${((sxy / sxx) * 1000).toFixed(2)} * rating / 1000, r = ${(sxy / Math.sqrt(sxx * syy)).toFixed(2)}, n = ${rows.length}`);
