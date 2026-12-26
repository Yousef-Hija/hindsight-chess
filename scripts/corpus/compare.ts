/** Compares the labels of two dumps of the same games, both under the current rules: npx tsx scripts/corpus/compare.ts a std */
import { readFileSync } from 'node:fs';
import { relabel } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';
import { CACHE_DIR } from './games';

type Dump = { game: GameRecord; review: GameReview }[];
const book = nodeBook();
const read = (n: string): Dump =>
  (JSON.parse(readFileSync(new URL(`dump-${n}.json`, CACHE_DIR), 'utf8')) as Dump).map(({ game, review }) => ({ game, review: relabel(game, review, book) }));
const [one, two] = [read(process.argv[2]), read(process.argv[3])];
const RANK = ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
let same = 0, near = 0, all = 0, acc = 0, sides = 0;
const changed = new Map<string, number>();
for (const { game, review: a } of one) {
  const b = two.find((x) => x.game.id === game.id)?.review;
  if (!b) continue;
  for (const c of ['w', 'b'] as const) { acc += Math.abs(a.sides[c].accuracy - b.sides[c].accuracy); sides++; }
  a.moves.forEach((m, i) => {
    const n = b.moves[i];
    all++;
    if (m.label === n.label) { same++; return; }
    const [x, y] = [RANK.indexOf(m.label), RANK.indexOf(n.label)];
    if (x >= 0 && y >= 0 && Math.abs(x - y) === 1) near++;
    changed.set(`${m.label} > ${n.label}`, (changed.get(`${m.label} > ${n.label}`) ?? 0) + 1);
    const special = ['brilliant', 'great', 'tricky'];
    if (special.includes(m.label) || special.includes(n.label))
      console.log(`${game.id} ${moveName(a, i)}: ${m.label} > ${n.label}  L ${m.loss.toFixed(3)} > ${n.loss.toFixed(3)}  second ${(m.second ?? 0).toFixed(2)} > ${(n.second ?? 0).toFixed(2)}  traps ${m.trap?.replies.map((r) => `${r.san} ${r.loss.toFixed(2)}`).join(' ') ?? '-'} > ${n.trap?.replies.map((r) => `${r.san} ${r.loss.toFixed(2)}`).join(' ') ?? '-'}`);
  });
}
console.log(`${all} moves: ${((100 * same) / all).toFixed(0)}% same label, ${((100 * near) / all).toFixed(0)}% one step apart, accuracy differs by ${(acc / sides).toFixed(1)} on average`);
console.log([...changed].sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', '));
