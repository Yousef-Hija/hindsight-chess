/**
 * Finds out which openings Chess.com counts as book. Book moves are perfect there, so the accuracy of a short game shows whether
 * one doubtful move in it was judged like any other. Where enough games agree, the answer goes to data/openings/theory.tsv, and
 * build-openings.ts follows it. BOOK.maxLoss in the config decides about the rest.
 *
 *   npx tsx scripts/corpus/fit-book.ts games.json [more.json] [depth=14] [engine=/path/to/stockfish] [engines=4] [to=24]
 *
 * The games come from the same place as for fit-accuracy.ts. The committed file was made with Stockfish 17.1 at depth 18.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { legalMoves, parseFen, positionKey } from '@/core/chess/position';
import { lineText } from '@/core/chess/replay';
import { moveAccuracy } from '@/core/review/expected';
import { moveKey, openingLines } from '../lib/opening-lines';
import { judgedGames, options } from './api-games';

/** A move that the formula gives more than this looks the same either way. */
const DOUBTFUL = 92;
/** How far the sum over a player's moves is off by chance, as a variance: for each move, and for each point the formula takes off. */
const NOISE = { perMove: 45, perPoint: 0.8 };
/** Difference in log-likelihood that settles a move, and the fewest games. The limit alone is a poor guide, so this need not be much. */
const CLEAR = 1.5;
const MIN_GAMES = 2;

/** Every move of the dataset, with the first line that has it. */
const known = new Map<string, { moves: string; name: string }>();
for (const { eco, name, sans, fens, keys } of openingLines().lines)
  sans.forEach((_, i) => {
    const key = moveKey(keys[i], keys[i + 1]);
    if (!known.has(key)) known.set(key, { moves: lineText(fens[0], sans.slice(0, i + 1)), name: `${eco} ${name}` });
  });

interface Side {
  /** What the moves have to add up to for the accuracy Chess.com gives. */
  sum: number;
  moves: { score: number; key: string | null }[];
}
const args = process.argv.slice(2);
const games = await judgedGames(args.filter((a) => a.endsWith('.json')), options(args, { from: 6, to: 24 }));
const sides: Side[] = games.flatMap(({ record, positions, accuracy }) => {
  const keys = positions.map((p) => positionKey(p.fen));
  const named = record.moves.findIndex((_, i) => !known.has(moveKey(keys[i], keys[i + 1])));
  return (['w', 'b'] as const).filter((c) => accuracy[c] > 0).map((color): Side => {
    const moves = record.moves.flatMap((m, i) => {
      if ((i % 2 === 0) !== (color === 'w') || legalMoves(parseFen(positions[i].fen)).length < 2) return [];
      const score = positions[i].lines[0]?.pv[0] === m.uci ? 100 : moveAccuracy(positions[i].score, positions[i + 1].score, color);
      return [{ score, key: score < DOUBTFUL && (named < 0 || i < named) ? moveKey(keys[i], keys[i + 1]) : null }];
    });
    return { sum: (moves.length * (accuracy[color] + 100)) / 2, moves };
  });
}).filter((s) => s.moves.length >= 3);

interface Verdict { games: number; score: number; formula: number; evidence: number }
/** Log-likelihood with tails that forgive a game that went another way for some other reason. */
const likelihood = (miss: number, variance: number) => -2 * Math.log1p(miss ** 2 / variance / 3);
function judge(book: ReadonlySet<string>): Map<string, Verdict> {
  const found = new Map<string, { weight: number; score: number; formula: number; evidence: number; games: number }>();
  for (const { sum, moves } of sides)
    for (const m of moves) {
      if (!m.key) continue;
      const rest = moves.filter((x) => x !== m).map((x) => (x.key && book.has(x.key) ? 100 : x.score));
      const total = rest.reduce((a, b) => a + b, 0);
      const variance = NOISE.perMove * moves.length + NOISE.perPoint * (100 * rest.length - total) + 9;
      const at = found.get(m.key) ?? { weight: 0, score: 0, formula: 0, evidence: 0, games: 0 };
      at.weight += 1 / variance;
      at.score += (sum - total) / variance;
      at.formula += m.score / variance;
      at.evidence += likelihood(sum - total - 100, variance) - likelihood(sum - total - m.score, variance);
      at.games++;
      found.set(m.key, at);
    }
  return new Map([...found].map(([key, v]) => [key, { games: v.games, score: v.score / v.weight, formula: v.formula / v.weight, evidence: v.evidence }]));
}

// Twice, because one doubtful move is judged by what the others are taken for.
const isBook = (verdicts: Map<string, Verdict>) => new Set([...verdicts].filter(([, v]) => v.evidence > CLEAR && v.games >= MIN_GAMES).map(([key]) => key));
const verdicts = judge(isBook(judge(new Set())));
const clear = [...verdicts].filter(([, v]) => v.games >= MIN_GAMES && Math.abs(v.evidence) > CLEAR).sort(([, a], [, b]) => b.games - a.games || b.evidence - a.evidence);

console.log(`${games.length} games, ${sides.length} players, ${verdicts.size} doubtful moves`);
console.log('games  score  formula  evidence');
for (const [key, v] of [...verdicts].filter(([, x]) => x.games >= MIN_GAMES).sort(([, a], [, b]) => b.games - a.games)) {
  const { moves, name } = known.get(key)!;
  console.log(`${String(v.games).padStart(5)} ${v.score.toFixed(0).padStart(6)} ${v.formula.toFixed(0).padStart(8)} ${v.evidence.toFixed(1).padStart(9)}  ${(v.evidence > CLEAR ? 'book' : v.evidence < -CLEAR ? 'no book' : '?').padEnd(8)} ${moves}  ${name}`);
}
const rows = clear.map(([key, v]) => [v.evidence > 0 ? 'yes' : 'no', v.games, known.get(key)!.moves, known.get(key)!.name].join('\t'));
writeFileSync(new URL('../../data/openings/theory.tsv', import.meta.url), `book\tgames\tmoves\tfirst line with it\n${rows.join('\n')}\n`);

/** How well the limit alone would do. */
const unsound = readFileSync(new URL('../../data/openings/unsound.tsv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t'));
const loss = new Map(unsound.map(([l, moves]) => [moves, Number(l)]));
for (const limit of [0.05, 0.06, 0.07, 0.08, 0.09, 0.1, 0.11, 0.12, 0.14]) {
  const right = clear.filter(([key, v]) => (v.evidence > 0) === ((loss.get(known.get(key)!.moves) ?? 0) <= limit)).length;
  console.log(`the limit alone, at ${limit.toFixed(2)}: ${right} of ${clear.length} right`);
}
