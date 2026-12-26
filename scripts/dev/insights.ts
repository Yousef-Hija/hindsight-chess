/** Prints the dashboard numbers for reviewed corpus games, taking the lower-rated player as the reader. */
import { readFileSync } from 'node:fs';
import type { GameReview } from '@/core/review/types';
import { digestOf } from '@/core/stats/digest';
import { areaRows, blunderRows, headline, myGames, openingRows, tacticRows, trapStats, weakestPhase } from '@/core/stats/insights';
import { puzzlesFrom } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import { CACHE_DIR } from '../corpus/games';
import { nodeBook } from '../lib/node-data';

const items = ['dump-a', 'dump-b'].flatMap((n) => JSON.parse(readFileSync(new URL(`${n}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[]);
let t = performance.now();
const games = items.map(({ game, review }, i): GameRecord => ({
  ...game, playedAt: i * 86_400_000 * 3, userColor: (game.white.rating ?? 0) <= (game.black.rating ?? 0) ? 'w' : 'b',
  review: { state: 'done', preset: 'fast', at: 0, white: review.sides.w.accuracy, black: review.sides.b.accuracy, digest: digestOf(review) },
}));
console.log(`${games.length} digests in ${(performance.now() - t).toFixed(0)} ms, ${Math.round(JSON.stringify(games.map((g) => g.review)).length / games.length)} bytes each`);
const list = myGames(games, { speed: 'any', color: 'any', days: null }, 1e13);
console.log(headline(list));
const areas = areaRows(list);
for (const a of areas) console.log(a.area.padEnd(11), a.accuracy.toFixed(1), 'usual', a.usual.toFixed(1), a.moves);
console.log('weakest', weakestPhase(areas)?.area);
console.log(blunderRows(list).map((b) => `${b.speed} ${b.per100.toFixed(1)}/100 (${b.games} games)`).join(', '));
console.log(tacticRows(list).map((r) => `${r.theme} ${r.missed}+${r.allowed}`).join(', '));
console.log(openingRows(list, nodeBook()).slice(0, 8).map((r) => `${r.name} ${r.win}/${r.draw}/${r.loss} ${r.accuracy?.toFixed(0)}`).join(', '));
const traps = trapStats(list);
console.log(traps.mine, traps.theirs);
t = performance.now();
const puzzles = items.flatMap(({ review }, i) => puzzlesFrom(games[i], review, 0));
console.log(`${puzzles.length} puzzles in ${(performance.now() - t).toFixed(0)} ms, ${Math.round(JSON.stringify(puzzles).length / puzzles.length)} bytes each, answers ${[0, 1, 2, 3].map((n) => puzzles.filter((p) => p.answers === n).length).join('/')}`);
for (const p of puzzles.filter((_, i) => i % 9 === 0).slice(0, 16)) console.log(`${p.kind} ${p.label} ${p.move} ${p.theme} L ${p.loss.toFixed(2)} answers ${p.answers}: ${p.why}`);
console.log('no answer:', puzzles.filter((p) => !p.answers).map((p) => `${p.gameId} ${p.move} ${p.kind} ${p.label} ${p.loss.toFixed(2)}`));
