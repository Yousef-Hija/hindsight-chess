/** How often each situation comes up in the reviews that "npm run corpus -- dump=<name>" kept, with every example to check by eye: tsx scripts/dev/truths.ts <folder for the examples> */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { truths, reportTruths, course } from '@/core/coach/voiced/facts';
import { SITUATIONS } from '@/core/coach/voiced/situations';
import { lineText, moveNumber, playUcis } from '@/core/chess/replay';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('Name a folder for the examples.');
mkdirSync(folder, { recursive: true });
const DIRS = [new URL('../../.corpus/', import.meta.url), new URL('../../e2e/fixtures/', import.meta.url)];
const kept: { game: GameRecord; review: GameReview }[] = DIRS.flatMap((dir) => readdirSync(dir).filter((f) => (dir.href.includes('fixtures') ? f.endsWith('.json') : /^dump-.*\.json$/.test(f))).flatMap((f) => {
  const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  return Array.isArray(d) ? d : [d];
}));
const count = new Map<string, number>();
const shown = new Map<string, string[]>();
const seen = new Set<string>();
let plies = 0;
for (const { game, review } of kept) {
  if (seen.has(game.id)) continue;
  seen.add(game.id);
  for (const you of ['w', 'b'] as const) {
    const t = truths(game, review, you);
    const e = course(review, you);
    plies += t.length;
    t.forEach((names, ply) => names.forEach((n) => {
      count.set(n, (count.get(n) ?? 0) + 1);
      const m = review.moves[ply - 1];
      if (!m) return;
      const fen = review.positions[ply - 1].fen;
      const line = (f: string, pv: string[]) => lineText(f, playUcis(f, pv.slice(0, 6)).map((x) => x.san));
      const list = shown.get(n) ?? [];
      list.push(`${game.id} ${you === 'w' ? 'White' : 'Black'} is you | ${fen}\n    last ${review.moves[ply - 2]?.san ?? '-'} (${review.moves[ply - 2]?.label ?? '-'}), played ${moveNumber(fen)} ${m.san} (${m.label}, E ${e[ply - 1].toFixed(2)} to ${e[ply].toFixed(2)}), best ${m.bestSan}: ${line(fen, m.bestLine)}\n    then ${line(review.positions[ply].fen, m.reply)} | next played ${review.moves[ply]?.san ?? game.result + ' ' + (game.termination ?? game.headers?.Termination ?? '')}\n    also ${names.filter((x) => x !== n).join(' ')}`);
      shown.set(n, list);
    }));
    for (const n of reportTruths({ ...game, userColor: you }, review, you)) if (n !== 'intro') count.set(n, (count.get(n) ?? 0) + 1);
  }
}
for (const [n, list] of shown) writeFileSync(join(folder, `${n}.txt`), list.join('\n\n') + '\n');
console.log(`${seen.size} games, ${plies} positions`);
for (const n of Object.keys(SITUATIONS)) if (!/^(sum|tip)\./.test(n)) console.log(`${n} ${count.get(n) ?? 0}`);
