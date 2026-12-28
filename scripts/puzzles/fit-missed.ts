/**
 * Two measurements for src/config/difficulty.ts: how often players find the move of a rated puzzle during the game (AT_THE_BOARD), and
 * how positions in which players went wrong differ from rated puzzles that look alike (PLAIN_CAPTURE, GOOD_MOVES).
 *
 *   npx tsx scripts/puzzles/fit-missed.ts puzzles.csv games.ndjson a b c
 *
 * puzzles.csv holds some lines of the Lichess puzzle database, and games.ndjson the games they come from, by the addresses in those
 * lines (https://lichess.org/api/games/export/_ids gives 300 at a time). a, b and c are reviews kept by scripts/corpus/run.ts with
 * dump=a and so on. Takes about 2 minutes.
 */
import { readFileSync } from 'node:fs';
import { AT_THE_BOARD, GOOD_MOVES, PLAIN_CAPTURE } from '../../src/config/difficulty';
import { SERIOUS_ERRORS } from '../../src/config/labels';
import { applyMove, moveToUci, parseFen, START_FEN, toFen } from '../../src/core/chess/position';
import { gameFens } from '../../src/core/chess/replay';
import { moveFor } from '../../src/core/chess/san';
import { historyOf } from '../../src/core/maia/encode';
import { expectedPoints } from '../../src/core/review/expected';
import type { GameReview } from '../../src/core/review/types';
import { byLooks, foundAtTheBoard, signsHere } from '../../src/core/training/difficulty';
import { mistakeExercise } from '../../src/core/training/exercise';
import { answersOf } from '../../src/core/training/puzzles';
import { ACCEPT_LOSS, CLOSE_LOSS } from '../../src/core/training/solver';
import type { GameRecord } from '../../src/core/types';
import { CACHE_DIR } from '../corpus/games';
import { NodeMaia } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';

const [puzzles, games, ...dumps] = process.argv.slice(2);
const mean = (all: number[]): number => all.reduce((a, b) => a + b, 0) / all.length;
const percent = (share: number): string => `${(100 * share).toFixed(0)} %`;
const logit = (p: number): number => Math.log(Math.max(0.01, p) / Math.max(0.015, 1 - p));
const maia = new NodeMaia();

// 1. Rated puzzles in their games.
interface Game { id: string; variant: string; moves: string; players: Record<'white' | 'black', { rating?: number }> }
const byId = new Map(readFileSync(games, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Game).map((g) => [g.id, g]));
const board = (fen: string): string => fen.split(' ').slice(0, 3).join(' ');
const rated: { puzzle: number; player: number; found: boolean; maia: number }[] = [];
for (const line of readFileSync(puzzles, 'utf8').split('\n').filter(Boolean)) {
  const [, fen, solution, rating, , , , , address] = line.split(',');
  const game = byId.get(address.replace(/^https:\/\/lichess\.org\/(game\/)?/, '').slice(0, 8));
  if (!game || game.variant !== 'standard') continue;
  const [before, answer] = solution.split(' ');
  const sans = game.moves.split(' ').map((san) => san.replace(/[+#]$/, ''));
  let pos = parseFen(START_FEN);
  const fens = [toFen(pos)];
  for (let i = 0; i + 1 < sans.length; i++) {
    const m = moveFor(pos, sans[i]);
    if (!m) break;
    const here = board(fens[i]) === board(fen) && moveToUci(m) === before;
    pos = applyMove(pos, m);
    fens.push(toFen(pos));
    if (!here) continue;
    const played = moveFor(pos, sans[i + 1]);
    const player = game.players[pos.turn === 0 ? 'white' : 'black'].rating;
    if (played && player) {
      const share = (await maia.predict(fens.slice(-8), player)).find((x) => x.uci === answer)?.prob ?? 0;
      rated.push({ puzzle: Number(rating), player, found: moveToUci(played) === answer, maia: logit(share) });
    }
    break;
  }
}
/** The most likely values: every combination is tried. */
function likeliest(ranges: [from: number, to: number, step: number][], chance: (x: (typeof rated)[number], v: number[]) => number): number[] {
  const all = ranges.reduce<number[][]>((list, [from, to, step]) => list.flatMap((v) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => [...v, from + i * step])), [[]]);
  let best = { ll: -Infinity, v: all[0] };
  for (const v of all) {
    const ll = rated.reduce((sum, x) => sum + Math.log(x.found ? chance(x, v) : 1 - chance(x, v)), 0);
    if (ll > best.ll) best = { ll, v };
  }
  return best.v;
}
const [slips, lead, scale] = likeliest([[0, 0.2, 0.01], [-200, 1200, 50], [100, 1000, 50]], (x, v) => (1 - v[0]) / (1 + Math.exp((x.puzzle - x.player - v[1]) / v[2])));
console.log(`${rated.length} rated puzzles, found in the game ${percent(mean(rated.map((r) => Number(r.found))))}`);
console.log(`AT_THE_BOARD { slips: ${slips.toFixed(2)}, lead: ${lead}, scale: ${scale} }, in use ${JSON.stringify(AT_THE_BOARD)}`);
for (const [low, high] of [[-4000, -800], [-800, -400], [-400, 0], [0, 400], [400, 4000]]) {
  const some = rated.filter((r) => r.puzzle - r.player >= low && r.puzzle - r.player < high);
  console.log(`  puzzle ${low} to ${high} above the player: found ${percent(mean(some.map((r) => Number(r.found))))}, expected ${percent(mean(some.map((r) => foundAtTheBoard(r.player, r.puzzle))))}`);
}

// 2. Serious errors. How likely people are to find a good move there follows from Maia, once it is known what Maia's share means.
const [a, b] = likeliest([[-1, 3, 0.05], [0, 1.5, 0.05]], (x, v) => (1 - slips) / (1 + Math.exp(-(v[0] + v[1] * x.maia))));
const errors: { game: GameRecord; review: GameReview; index: number; player: number }[] = [];
const seen = new Set<string>();
for (const name of dumps) for (const { game, review } of JSON.parse(readFileSync(new URL(`dump-${name}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[]) {
  if (seen.has(game.id)) continue;
  seen.add(game.id);
  review.moves.forEach((m, index) => {
    const player = (m.color === 'w' ? game.white : game.black).rating;
    if (SERIOUS_ERRORS.has(m.label) && player) errors.push({ game, review, index, player });
  });
}
const pool = nodePool(4, 16);
const rows = await Promise.all(errors.map(async ({ game, review, index, player }) => {
  const e = mistakeExercise(game, review, index);
  const lossOf = (lines: typeof e.lines) => {
    const top = Math.max(...lines.map((l) => expectedPoints(l.score, e.side, e.k)));
    return lines.map((l) => [l.pv[0], top - expectedPoints(l.score, e.side, e.k)] as const);
  };
  // A quick look at every move. What the review knows about its three counts more.
  const loss = new Map([...lossOf((await pool.run({ fen: e.fen, depth: 9, multipv: 60, capMs: 2500 })).lines), ...lossOf(e.lines), [e.avoid!, 1]]);
  const people = await maia.predict(historyOf(gameFens(game), index), player);
  const share = (ok: (l: number) => boolean): number => people.reduce((sum, x) => sum + (ok(loss.get(x.uci) ?? 1) ? x.prob : 0), 0);
  const [good, bad] = [share((l) => l <= ACCEPT_LOSS), share((l) => l > CLOSE_LOSS)];
  const signs = signsHere(e);
  const answers = answersOf(e);
  return {
    signs: [1, Number(signs['taking back'] || signs['winning capture'] ? 1 : 0), Number(answers === 2), Number(answers >= 3)],
    more: player + lead - scale * (a + b * logit(good / (good + bad))) - byLooks(signs),
  };
}));
/** Least squares, by going round: each number is the mean of what the others leave. */
const w = [0, 0, 0, 0];
for (let round = 0; round < 200; round++) w.forEach((_, i) => { const some = rows.filter((r) => r.signs[i]); w[i] += mean(some.map((r) => r.more - r.signs.reduce((sum, s, j) => sum + s * w[j], 0))); });
console.log(`\n${rows.length} serious errors in ${seen.size} games, compared with other errors that look alike`);
console.log(`PLAIN_CAPTURE ${w[1].toFixed(0)}, in use ${PLAIN_CAPTURE}  // ${rows.filter((r) => r.signs[1]).length} positions`);
console.log(`GOOD_MOVES 0, ${w[2].toFixed(0)}, ${w[3].toFixed(0)}, in use ${GOOD_MOVES.join(', ')}  // ${[2, 3].map((i) => rows.filter((r) => r.signs[i]).length).join(' and ')} positions`);
process.exit(0);
