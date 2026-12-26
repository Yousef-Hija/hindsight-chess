/**
 * Compiles the lichess chess-openings dataset (CC0, data/openings/*.tsv) into public/data/openings.json:
 * every position on a named line, with the name of the most specific opening reached there.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { positionKey } from '../src/core/chess/position';

const names: string[] = [];
const index = new Map<string, number>();
/** position key -> index into names, or -1 for a position that is only passed through */
const positions = new Map<string, number>();
const skipped: string[] = [];

for (const letter of 'abcde') {
  const rows = readFileSync(new URL(`../data/openings/${letter}.tsv`, import.meta.url), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    // Lines that end in mate are famous blunders (Fool's Mate and friends), not theory.
    if (chess.isCheckmate()) {
      skipped.push(`${eco} ${name}: ${pgn}`);
      continue;
    }
    const label = `${eco}|${name}`;
    let id = index.get(label);
    if (id === undefined) {
      id = names.push(label) - 1;
      index.set(label, id);
    }
    const replay = new Chess();
    const sans = chess.history();
    sans.forEach((san, i) => {
      replay.move(san);
      const key = positionKey(replay.fen());
      if (i === sans.length - 1) positions.set(key, id);
      else if (!positions.has(key)) positions.set(key, -1);
    });
  }
}

const out = { names, positions: Object.fromEntries([...positions].sort(([a], [b]) => (a < b ? -1 : 1))) };
writeFileSync(new URL('../public/data/openings.json', import.meta.url), JSON.stringify(out));
console.log(`${names.length} names, ${positions.size} positions, skipped ${skipped.length} mating lines:`);
for (const s of skipped) console.log('  ', s);
