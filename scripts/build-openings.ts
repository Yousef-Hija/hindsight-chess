/**
 * Compiles the lichess chess-openings dataset (CC0, data/openings/*.tsv) into public/data/openings.json: every position on a named
 * line, with the name of the most specific opening reached there. Positions that only an unsound move leads to keep their name but
 * are not theory. Which moves are unsound:
 *
 *   data/openings/theory.tsv   what Chess.com counts as book, where that could be found out (scripts/corpus/fit-book.ts)
 *   data/openings/unsound.tsv  what every doubtful move loses (scripts/judge-openings.ts); above BOOK.maxLoss it is not book
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { BOOK } from '../src/config/classification';
import { moveKey, openingLines } from './lib/opening-lines';

const table = (name: string): string[][] => {
  const file = new URL(`../data/openings/${name}.tsv`, import.meta.url);
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').slice(1).map((row) => row.split('\t')) : [];
};
/** Moves without their numbers. */
const bare = (moves: string): string => moves.replaceAll(/\d+\.+ ?/g, '');
const { lines, mating } = openingLines();
const told = table('theory').map(([book, , moves]) => [bare(moves), book === 'yes'] as const);
/** Move sequences whose last move is, or is not, book. */
const verdicts = new Map([...table('unsound').map(([loss, moves]) => [bare(moves), Number(loss) <= BOOK.maxLoss] as const), ...told]);

const names: string[] = [];
const index = new Map<string, number>();
/** Position key to index into names, or -1 for a position that is only passed through. */
const positions = new Map<string, number>();
const unsound = new Set<string>();
const next = new Map<string, Set<string>>();
for (const { eco, name, sans, keys } of lines) {
  const label = `${eco}|${name}`;
  let id = index.get(label);
  if (id === undefined) index.set(label, (id = names.push(label) - 1));
  sans.forEach((_, i) => {
    const key = keys[i + 1];
    if (i === sans.length - 1) positions.set(key, id);
    else if (!positions.has(key)) positions.set(key, -1);
    if (verdicts.get(sans.slice(0, i + 1).join(' ')) === false) unsound.add(moveKey(keys[i], key));
    next.set(keys[i], (next.get(keys[i]) ?? new Set()).add(key));
  });
}

// Theory is what sound moves lead to from the start.
const theory = new Set<string>();
const reach = [lines[0].keys[0]];
while (reach.length) {
  const from = reach.pop()!;
  for (const to of next.get(from) ?? []) {
    if (theory.has(to) || unsound.has(moveKey(from, to))) continue;
    theory.add(to);
    reach.push(to);
  }
}

const entries = [...positions].flatMap(([key, id]): [string, number][] => (theory.has(key) ? [[key, id]] : id < 0 ? [] : [[key, -2 - id]]));
const out = { names, positions: Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1))) };
writeFileSync(new URL('../public/data/openings.json', import.meta.url), JSON.stringify(out));
console.log(`${names.length} names, ${entries.length} positions, ${theory.size} of them theory. ${unsound.size} unsound moves. Skipped ${mating.length} mating lines:`);
for (const s of mating) console.log('  ', s);
