/**
 * Records how long the searches of a review take, to fit the time estimate of the progress bar.
 *
 *   npx tsx scripts/dev/pace.ts fast 12 0 > .corpus/pace-fast-0.jsonl     preset, games, first game
 */
import { readFileSync } from 'node:fs';
import type { DepthPreset } from '@/store/settings';
import { EvalCache } from '@/core/engine/cache';
import { ProgressTracker } from '@/core/review/progress';
import { reviewGame } from '@/core/review/run';
import type { GameRecord } from '@/core/types';
import { CACHE_DIR } from '../corpus/games';
import { nodeBook, NodeMaia } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';

const [preset = 'fast', count = '12', first = '0', workers = '3'] = process.argv.slice(2);
const all = ['dump-a', 'dump-b'].flatMap((n) => JSON.parse(readFileSync(new URL(`${n}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord }[]);
// Spread over the collection, so both sources and all ratings take part.
const step = Math.floor(all.length / Number(count));
const games = Array.from({ length: Number(count) }, (_, i) => all[(i * step + Number(first)) % all.length].game);

let events: unknown[] = [];
let t0 = 0;
const at = () => Math.round(performance.now() - t0);
const { begin, tick, expect } = ProgressTracker.prototype;
ProgressTracker.prototype.begin = function (stage, costs, later) { events.push(['begin', at(), stage, costs.length, costs.reduce((a, b) => a + b, 0), later]); return begin.call(this, stage, costs, later); };
ProgressTracker.prototype.expect = function (stage, cost) { events.push(['expect', at(), stage, cost]); return expect.call(this, stage, cost); };
ProgressTracker.prototype.tick = function (cost, cached) { events.push(['tick', at(), cost, cached]); return tick.call(this, cost, cached); };

const pool = nodePool(Number(workers));
const book = nodeBook();
const maia = new NodeMaia();
for (const game of games) {
  events = [];
  const searches: unknown[] = [];
  t0 = performance.now();
  const promises: unknown[] = [];
  const timed = { size: pool.size, run: async (r: Parameters<typeof pool.run>[0]) => {
    const asked = at();
    const e = await pool.run(r);
    searches.push([asked, at(), r.depth, r.multipv, e.depth, r.fen]);
    return e;
  } };
  const plan: unknown[] = [];
  await reviewGame(game, { pool: timed, cache: new EvalCache(null, 'pace'), book, maia }, { preset: preset as DepthPreset, onPosition: (i, e) => plan.push([i, at(), e.depth]), onProgress: (p) => promises.push([at(), p.etaMs === null ? null : Math.round(p.etaMs), p.fraction]) });
  console.log(JSON.stringify({ id: game.id, preset, workers: Number(workers), n: game.moves.length + 1, total: at(), events, searches, plan, promises }));
}
pool.dispose();
