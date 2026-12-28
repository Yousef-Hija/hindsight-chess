/**
 * What the look of a position and of its best move says about the rating of a puzzle: START and LOOKS in src/config/difficulty.ts.
 * Least squares over a sample of the Lichess puzzle database, tested on other puzzles.
 *
 *   zstd -dc lichess_db_puzzle.csv.zst | npx tsx scripts/puzzles/fit-difficulty.ts [one line in=25]
 */
import { createInterface } from 'node:readline';
import { applyMove, isCheckmate, parseFen, toFen, uciToMove } from '../../src/core/chess/position';
import { SIGNS } from '../../src/config/difficulty';
import { signsOf } from '../../src/core/training/difficulty';

const EVERY = Number(process.argv[2] ?? 25);
/** Keeps signs that hardly ever occur from running wild. */
const RIDGE = 5;

/** Solves a x = b for a symmetric matrix. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    [m[c], m[best]] = [m[best], m[c]];
    for (let r = c + 1; r < n; r++) {
      const f = m[r][c] / m[c][c];
      if (f) for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (m[r][n] - m[r].slice(r + 1, n).reduce((s, v, k) => s + v * x[r + 1 + k], 0)) / m[r][r];
  return x;
}

async function main(): Promise<void> {
  const size = SIGNS.length + 1;
  const a = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const b = new Array<number>(size).fill(0);
  const count = new Array<number>(size).fill(0);
  const test: { x: number[]; y: number }[] = [];
  let [n, line] = [0, 0];
  for await (const text of createInterface({ input: process.stdin })) {
    if (line++ === 0 || line % EVERY) continue;
    const [, fen, moves, rating, spread, , plays] = text.split(',');
    if (Number(spread) > 90 || Number(plays) < 100) continue;
    const ucis = moves.split(' ');
    const start = applyMove(parseFen(fen), uciToMove(ucis[0]));
    let end = start;
    for (const u of ucis.slice(1)) end = applyMove(end, uciToMove(u));
    const signs = signsOf(toFen(start), ucis[1], { moves: ucis.length / 2, mate: isCheckmate(end), last: uciToMove(ucis[0]).to });
    const x = [1, ...SIGNS.map((k) => signs[k])];
    const y = Number(rating);
    if (n++ % 5 === 0) { test.push({ x, y }); continue; }
    for (let i = 0; i < size; i++) {
      if (!x[i]) continue;
      count[i]++;
      b[i] += x[i] * y;
      for (let j = 0; j < size; j++) a[i][j] += x[i] * x[j];
    }
  }
  for (let i = 1; i < size; i++) a[i][i] += RIDGE;
  const w = solve(a, b);
  const guess = (x: number[]): number => x.reduce((s, v, i) => s + v * w[i], 0);
  const mean = test.reduce((s, t) => s + t.y, 0) / test.length;
  const [total, left] = [test.reduce((s, t) => s + (t.y - mean) ** 2, 0), test.reduce((s, t) => s + (t.y - guess(t.x)) ** 2, 0)];
  console.log(`${n} puzzles, tested on ${test.length}`);
  console.log(`ratings differ by ${Math.sqrt(total / test.length).toFixed(0)}, guesses miss by ${Math.sqrt(left / test.length).toFixed(0)}, explained ${(100 * (1 - left / total)).toFixed(1)} %`);
  for (const [from, to] of [[0, 900], [900, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 4000]]) {
    const inside = test.filter((t) => guess(t.x) >= from && guess(t.x) < to);
    if (inside.length > 30) console.log(`  guessed ${from}-${to}: ${inside.length}, guess ${(inside.reduce((s, t) => s + guess(t.x), 0) / inside.length).toFixed(0)}, true ${(inside.reduce((s, t) => s + t.y, 0) / inside.length).toFixed(0)}, within 150: ${(100 * inside.filter((t) => Math.abs(t.y - guess(t.x)) <= 150).length / inside.length).toFixed(0)} %, within 250: ${(100 * inside.filter((t) => Math.abs(t.y - guess(t.x)) <= 250).length / inside.length).toFixed(0)} %`);
  }
  console.log(`START ${w[0].toFixed(0)}`);
  SIGNS.forEach((k, i) => console.log(`  '${k}': ${w[i + 1].toFixed(0)},  // ${count[i + 1]} puzzles`));
}

void main();
