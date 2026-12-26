/**
 * Works out how Chess.com counts accuracy, for ACCURACY in the config. The formula is not public, but its API gives the accuracy
 * of every game that was reviewed there. So: evaluate those games, then look for the curve that explains the numbers best.
 *
 *   curl -o games.json https://api.chess.com/pub/player/<name>/games/<year>/<month>
 *   npx tsx scripts/corpus/fit-accuracy.ts games.json [more.json] [depth=14] [engines=4] [minutes=30] [from=40]
 *
 * Evaluations are kept, so it can be stopped and run again. Use games of many players with many ratings, of 40 half-moves or more.
 */
import { ACCURACY } from '@/config/classification';
import { legalMoves, parseFen } from '@/core/chess/position';
import { moveAccuracy, type AccuracyCurve } from '@/core/review/expected';
import { gameAccuracy } from '@/core/review/scores';
import type { Score } from '@/core/review/types';
import type { ColorChar } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { judgedGames, options } from './api-games';

/** One player in one game: every move with a choice, as the best score and the score after it. Null for moves that count as perfect. */
interface Player {
  rating: number;
  accuracy: number;
  color: ColorChar;
  moves: ({ best: Score; after: Score } | null)[];
}

const args = process.argv.slice(2);
const games = await judgedGames(args.filter((a) => a.endsWith('.json')), options(args, { from: 40 }));
const book = nodeBook();
const players: Player[] = games.flatMap(({ record, positions, accuracy }) => (['w', 'b'] as const).filter((c) => accuracy[c] > 0).map((color) => ({
  rating: (color === 'w' ? record.white : record.black).rating ?? 0, accuracy: accuracy[color], color,
  moves: record.moves.flatMap((m, i) => {
    if ((i % 2 === 0) !== (color === 'w') || legalMoves(parseFen(positions[i].fen)).length < 2) return [];
    const perfect = positions[i].lines[0]?.pv[0] === m.uci || book.lookup(positions[i + 1].fen)?.theory;
    return [perfect ? null : { best: positions[i].score, after: positions[i + 1].score }];
  }),
})));
console.log(`${games.length} games, ${players.length} players`);

const predict = (p: Player, curve: AccuracyCurve) => gameAccuracy(p.moves.map((m) => (m ? moveAccuracy(m.best, m.after, p.color, curve) : 100)));
const errors = (list: readonly Player[], curve: AccuracyCurve) => list.map((p) => predict(p, curve) - p.accuracy);
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** Mean of the squared error, with games that are far off counted less. */
const cost = (list: readonly Player[], curve: AccuracyCurve) => mean(errors(list, curve).map((e) => 72 * (Math.sqrt(1 + (e / 6) ** 2) - 1)));

/** Walks downhill with steps that shrink, each parameter by a factor of its own. */
function fit(list: readonly Player[]): AccuracyCurve {
  let at: AccuracyCurve = { half: 3, power: 1.5, decay: 5 };
  let now = cost(list, at);
  for (let step = 0.2; step > 0.004;) {
    let better = false;
    for (const key of ['half', 'power', 'decay'] as const) for (const by of [1 + step, 1 / (1 + step)]) {
      const tried = { ...at, [key]: at[key] * by };
      const c = cost(list, tried);
      if (c < now) [at, now, better] = [tried, c, true];
    }
    if (!better) step /= 2;
  }
  return at;
}

const show = (name: string, e: readonly number[]) => {
  const abs = e.map(Math.abs).sort((a, b) => a - b);
  const within = (n: number) => `${((100 * abs.filter((x) => x <= n).length) / abs.length).toFixed(0)}% within ${n}`;
  console.log(`${name.padEnd(30)} off by ${mean(e).toFixed(2).padStart(5)} on average, typically by ${abs[abs.length >> 1].toFixed(2)}, ${within(3)}, ${within(5)}`);
};
const text = (c: AccuracyCurve) => `half ${c.half.toFixed(2)}, power ${c.power.toFixed(2)}, decay ${c.decay.toFixed(2)}`;
show('the config', errors(players, ACCURACY));
for (const [from, to] of [[0, 400], [400, 700], [700, 1000], [1000, 1400], [1400, 1800], [1800, 2200], [2200, 4000]]) {
  const some = players.filter((p) => p.rating >= from && p.rating < to);
  if (some.length) show(`  ${from} to ${to}, ${some.length} players`, errors(some, ACCURACY));
}
const best = fit(players);
show('best fit', errors(players, best));
// Both players of a game stay together, and every game is judged by a curve that never saw it.
const fold = (p: number, n: number) => Math.floor(p / 2) % 4 === n;
show('best fit, unseen games', [0, 1, 2, 3].flatMap((n) => errors(players.filter((_, i) => fold(i, n)), fit(players.filter((_, i) => !fold(i, n))))));
console.log(`the config: ${text(ACCURACY)}; best fit: ${text(best)}`);
