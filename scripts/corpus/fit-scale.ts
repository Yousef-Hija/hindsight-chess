/**
 * Which Lichess rating typically reaches the same accuracy as a rating on Chess.com, for RATING.chesscom in the config.
 * Needs PGN files with rated Chess.com games over a wide range of ratings.
 *
 *   npx tsx scripts/corpus/fit-scale.ts games.pgn [more.pgn] [each=25] [depth=10] [engines=4]
 *
 * Lichess ratings and accuracies come from fit-rating.ts, which must have run at the same depth.
 */
import { readFileSync } from 'node:fs';
import { ENGINE } from '@/config/engine';
import { gameFens } from '@/core/chess/replay';
import { EvalCache } from '@/core/engine/cache';
import { readPgn, toRecord } from '@/core/pgn/parse';
import { evaluateAll } from '@/core/review/analyze';
import { moveFacts, staticFacts, type GameFacts } from '@/core/review/classify';
import { moveAccuracy } from '@/core/review/expected';
import { gameAccuracy, volatilityWeights } from '@/core/review/scores';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';
import { DiskDb } from './disk-db';
import { CACHE_DIR, sample } from './games';

const args = process.argv.slice(2);
const option = (name: string, otherwise: number) => Number(args.find((a) => a.startsWith(`${name}=`))?.split('=')[1] ?? otherwise);
const [each, depth, engines] = [option('each', 25), option('depth', 10), option('engines', 4)];
const BANDS = [[100, 400], [400, 700], [700, 1000], [1000, 1300], [1300, 1600], [1600, 1900], [1900, 2200], [2200, 2700], [2700, 3500]] as const;

interface Row { rating: number; accuracy: number }
const middle = (g: GameRecord) => (g.white.rating! + g.black.rating!) / 2;
const all: GameRecord[] = [];
for (const file of args.filter((a) => a.endsWith('.pgn'))) all.push(...(await readPgn(readFileSync(file, 'utf8'))).map((g) => toRecord(g, 'file')));
const usable = all.filter((g) => g.white.rating && g.black.rating && Math.abs(g.white.rating - g.black.rating) < 150 && g.moves.length >= 40 && g.moves.length <= 140);
const games = BANDS.flatMap(([a, b]) => sample(usable.filter((g) => middle(g) >= a && middle(g) < b), each, 5));
console.log(`${all.length} games, ${usable.length} fit, ${games.length} used`);

const pool = nodePool(engines, 32);
const cache = new EvalCache(new DiskDb(new URL(`evals-scale-${depth}.jsonl`, CACHE_DIR)), ENGINE.id);
const book = nodeBook();
const facts: Omit<GameFacts, 'ratings'>[] = [];
let next = 0;
await Promise.all(Array.from({ length: engines }, async () => {
  while (next < games.length) {
    const i = next++;
    const fens = gameFens(games[i]);
    const positions = await evaluateAll(fens.map((fen) => ({ fen, depth, multipv: 3, capMs: 3000 })), { pool, cache });
    facts[i] = { fens, moves: games[i].moves, positions, theory: fens.map((f) => book.lookup(f) !== null), openings: fens.map(() => null) };
  }
}));
pool.dispose();

const rows: Row[] = games.flatMap((game, i) => {
  const ratings = { w: game.white.rating!, b: game.black.rating! };
  const g: GameFacts = { ...facts[i], ratings };
  const moves = game.moves.map((_, n) => moveFacts(g, n, staticFacts(g, n)));
  const weights = volatilityWeights(g.positions);
  return (['w', 'b'] as const).map((color) => {
    const mine = moves.filter((m) => m.color === color);
    return { rating: ratings[color], accuracy: gameAccuracy(mine.map((m) => (m.theory || m.legal === 1 ? 100 : moveAccuracy(m.loss))), mine.map((m) => weights[m.index])) };
  });
});

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
function line(rows: readonly Row[]): { at: number; slope: number } {
  const [mx, my] = [mean(rows.map((r) => r.rating)), mean(rows.map((r) => r.accuracy))];
  const slope = rows.reduce((s, r) => s + (r.rating - mx) * (r.accuracy - my), 0) / rows.reduce((s, r) => s + (r.rating - mx) ** 2, 0);
  return { at: my - slope * mx, slope };
}
/** Equal accuracy: at + slope * lichess = at' + slope' * chesscom. */
const compare = (theirs: readonly Row[], lichess: readonly Row[]) => {
  const [c, l] = [line(theirs), line(lichess)];
  return { at: (c.at - l.at) / l.slope, slope: c.slope / l.slope };
};

const lichess = readFileSync(new URL('rating-fit.jsonl', CACHE_DIR), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row);
const scale = compare(rows, lichess);
console.log(`lichess = ${scale.at.toFixed(0)} + ${scale.slope.toFixed(3)} * chesscom`);
console.log('band            n  mean rating  accuracy mean  median  equals on Lichess: by the line, by the band');
const ll = line(lichess);
for (const [a, b] of BANDS) {
  const band = rows.filter((r) => r.rating >= a && r.rating < b);
  if (band.length < 5) continue;
  const rating = mean(band.map((r) => r.rating));
  const acc = mean(band.map((r) => r.accuracy));
  console.log(`${a}-${b}`.padEnd(11), String(band.length).padStart(5), rating.toFixed(0).padStart(12), acc.toFixed(1).padStart(14), median(band.map((r) => r.accuracy)).toFixed(1).padStart(7), (scale.at + scale.slope * rating).toFixed(0).padStart(26), ((acc - ll.at) / ll.slope).toFixed(0).padStart(13));
}
// How sure is that? The same with players drawn at random, again and again.
let s = 1;
const draw = <T>(v: readonly T[]): T[] => v.map(() => v[Math.floor(((s = (s * 48271) % 2147483647) / 2147483647) * v.length)]);
const again = Array.from({ length: 400 }, () => compare(draw(rows), draw(lichess)));
for (const r of [600, 1000, 1500, 2000, 2500]) {
  const v = again.map((x) => x.at + x.slope * r).sort((x, y) => x - y);
  console.log(`${r} on Chess.com is ${(scale.at + scale.slope * r).toFixed(0)} on Lichess, 90% between ${v[20].toFixed(0)} and ${v[379].toFixed(0)}`);
}
