/**
 * Judges every move of the opening dataset once with a strong engine. The dataset names traps, jokes and plain errors too, and
 * a review should not call those book moves: 1. e4 e5 2. Nf3 Bc5 has a name, but it just loses a pawn.
 *
 *   npx tsx scripts/judge-openings.ts [engine=/path/to/stockfish] [depth=18] [workers=4]
 *
 * Writes what each doubtful move loses to data/openings/unsound.tsv, for build-openings.ts. The committed file was made with
 * Stockfish 17.1. It takes ten minutes with a native engine and an hour with the bundled one, and can be stopped and run again.
 */
import { writeFileSync } from 'node:fs';
import { positionKey } from '@/core/chess/position';
import { lineText } from '@/core/chess/replay';
import { EvalCache } from '@/core/engine/cache';
import { evaluateAll } from '@/core/review/analyze';
import { expectedPoints } from '@/core/review/expected';
import type { ColorChar } from '@/core/types';
import { CACHE_DIR } from './corpus/games';
import { DiskDb } from './corpus/disk-db';
import { nodePool } from './lib/node-engine';
import { moveKey, openingLines } from './lib/opening-lines';

/** Moves that lose less than this are not worth listing. The limit itself is BOOK.maxLoss in the config. */
const LIST_FROM = 0.05;

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const depth = Number(args.depth ?? 18);
const { lines } = openingLines();
const fens = [...new Map(lines.flatMap((l) => l.fens.map((f, i) => [l.keys[i], f] as const))).values()];

const pool = nodePool(Number(args.workers ?? 4), 64, args.engine);
const cache = new EvalCache(new DiskDb(new URL(`evals-openings-${depth}.jsonl`, CACHE_DIR)), 'openings');
let done = 0;
const positions = await evaluateAll(fens.map((fen) => ({ fen, depth, multipv: 1 })), { pool, cache }, {
  onDone: () => { if (++done % 500 === 0) console.error(`${done} of ${fens.length}`); },
});
pool.dispose();
const judged = new Map(positions.map((p) => [positionKey(p.fen), p]));

const seen = new Set<string>();
const rows: { loss: number; text: string }[] = [];
for (const { eco, name, sans, fens: at, keys } of lines) {
  sans.forEach((_, i) => {
    const key = moveKey(keys[i], keys[i + 1]);
    if (seen.has(key)) return;
    seen.add(key);
    const [before, after] = [judged.get(keys[i])!, judged.get(keys[i + 1])!];
    const side = at[i].split(' ')[1] as ColorChar;
    const loss = expectedPoints(before.score, side) - expectedPoints(after.score, side);
    if (loss >= LIST_FROM) rows.push({ loss, text: [loss.toFixed(3), lineText(at[0], sans.slice(0, i + 1)), `${eco} ${name}`].join('\t') });
  });
}
rows.sort((a, b) => b.loss - a.loss || (a.text < b.text ? -1 : 1));
writeFileSync(new URL('../data/openings/unsound.tsv', import.meta.url), `loss\tmoves\tfirst line with it\n${rows.map((r) => r.text).join('\n')}\n`);
console.log(`${fens.length} positions, ${seen.size} moves, ${rows.length} lose ${LIST_FROM} or more`);
