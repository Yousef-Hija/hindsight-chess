/** Prints the annotated PGN of a fixture. */
import { readFileSync } from 'node:fs';
import { coachScript } from '@/core/coach/comment';
import { FULL_PGN, writePgn } from '@/core/pgn/write';

const { game, review } = JSON.parse(readFileSync(new URL(`../../e2e/fixtures/${process.argv[2] ?? 'trap'}.json`, import.meta.url), 'utf8'));
console.log(writePgn(game, review, FULL_PGN, coachScript(game, review, 'marlow')));
