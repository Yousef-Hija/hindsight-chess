/**
 * Which pieces and which parts of a game bring more errors than others for everybody. The dashboard compares the reader
 * with these numbers, which stand in src/config/training.ts. Reads the same files as areas.ts:
 *
 *   npx tsx scripts/corpus/errors.ts dump-a dump-b
 */
import { readFileSync } from 'node:fs';
import { relabel } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import { digestOf, MEN, STAGE_NAMES } from '@/core/stats/digest';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { CACHE_DIR } from './games';

const book = nodeBook();
const seen = new Set<string>();
const sides = process.argv.slice(2).flatMap((n) => JSON.parse(readFileSync(new URL(`${n}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[])
  .filter(({ game }) => !seen.has(game.id) && seen.add(game.id)).flatMap(({ game, review }) => Object.values(digestOf(relabel(game, review, book)).sides));

type Cell = readonly [moves: number, errors: number];
const sum = (cells: readonly (Cell | undefined)[]): Cell => cells.reduce<Cell>(([a, b], c) => [a + (c?.[0] ?? 0), b + (c?.[1] ?? 0)], [0, 0]);
const show = (name: string, list: typeof sides): void => {
  const all = sum(list.flatMap((s) => s.stages));
  const rate = all[1] / all[0];
  const line = (label: string, c: Cell): string => `${label.padEnd(14)} ${String(c[0]).padStart(6)} moves ${String(c[1]).padStart(5)} errors  ${((100 * c[1]) / c[0]).toFixed(1).padStart(5)} in 100, ${(c[1] / c[0] / rate).toFixed(2)} times the average`;
  console.log(`\n${name}: ${list.length} sides, ${(100 * rate).toFixed(1)} errors in 100 moves`);
  for (const man of MEN) console.log(line(man, sum(list.map((s) => s.men[man]))));
  STAGE_NAMES.forEach((stage, i) => console.log(line(stage, sum(list.map((s) => s.stages[i])))));
};
show('all', sides);
show('accuracy below 75', sides.filter((s) => s.accuracy < 75));
show('75 and more', sides.filter((s) => s.accuracy >= 75));
