/** Writes finished reviews for the browser tests, so they don't have to wait for the engine. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { ENGINE } from '@/config/engine';
import { SAMPLES } from '@/core/samples';
import { EvalCache } from '@/core/engine/cache';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { fillTimeSpent, parseTimeControl } from '@/core/pgn/time';
import { reviewGame } from '@/core/review/run';
import type { GameRecord } from '@/core/types';
import { DiskDb } from './corpus/disk-db';
import { CACHE_DIR, loadCorpus, toGameRecord } from './corpus/games';
import { NodeMaia, nodeBook } from './lib/node-data';
import { nodePool } from './lib/node-engine';

const OUT = new URL('../e2e/fixtures/', import.meta.url);
mkdirSync(OUT, { recursive: true });

/** Invented clock times, as the corpus has none: thoughtful at first, then short of time. */
function withClocks(game: GameRecord, control: string): GameRecord {
  const timeControl = parseTimeControl(control);
  const { base, increment } = timeControl as { base: number; increment: number };
  const left = [base, base];
  const moves = game.moves.map((m, i) => {
    const wave = 2 + ((i * 7919) % 13) * (i > 10 && i < 44 ? 1.6 : 0.4);
    const side = i % 2;
    left[side] = Math.max(3, left[side] - Math.min(wave * (side ? 1.35 : 1), left[side] * 0.3)) + increment;
    return { ...m, clock: Math.round(left[side] * 10) / 10 };
  });
  fillTimeSpent(moves, timeControl);
  return { ...game, timeControl, moves };
}

const pool = nodePool(Number(process.argv[2] ?? 2), 32);
const caches = Object.fromEntries(['timing', 'main'].map((n) => [n, new EvalCache(new DiskDb(new URL(n === 'main' ? 'evals-fast.jsonl' : `evals-fast-${n}.jsonl`, CACHE_DIR)), ENGINE.id)]));
const deps = { pool, book: nodeBook(), maia: new NodeMaia() };
const corpus = await loadCorpus();
const real = (id: string, userColor: 'w' | 'b', control = '300+0'): GameRecord => ({ ...withClocks(toGameRecord(corpus.find((g) => g.id === id)!), control), userColor });
const fixtures: [string, GameRecord, string][] = [
  ['club', real('rxqktfCJ', 'b'), 'timing'],
  ['opera', toRecord(parsePgn(SAMPLES[0].pgn)[0], 'sample'), 'timing'],
  // A trap that worked, and a brilliant move with a great one right after it.
  ['trap', real('HVG3gobh', 'b', '300+3'), 'timing'],
  ['brilliant', real('4umyaMxl', 'b'), 'main'],
];
const only = process.argv.slice(3);
for (const [name, game, from] of fixtures) {
  if (only.length && !only.includes(name)) continue;
  const review = await reviewGame(game, { ...deps, cache: caches[from] }, { preset: 'fast' });
  const done: GameRecord = {
    ...game, opening: review.opening?.name ?? game.opening,
    review: { state: 'done', preset: 'fast', at: review.at, white: review.sides.w.accuracy, black: review.sides.b.accuracy },
  };
  writeFileSync(new URL(`${name}.json`, OUT), JSON.stringify({ game: done, review }));
  console.log(name, game.id, review.moves.length, 'moves', Object.entries(review.sides.w.counts).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(' '));
}
pool.dispose();
