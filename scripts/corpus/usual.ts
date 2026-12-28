/**
 * What is usual at each rating: how often a lead is won, how many games are lost on time, how early people castle.
 * The numbers go into src/config/usual.ts. Reads games as PGN from standard input:
 *   zstd -dc lichess_db_standard_rated_2026-10.pgn.zst | npx tsx scripts/corpus/usual.ts 40000 [part parts]
 */
import { createInterface } from 'node:readline';
import { parseGame, toRecord } from '../../src/core/pgn/parse';
import { briefOf, type Brief } from '../../src/core/stats/brief';

const max = Number(process.argv[2] ?? 1e9);
const [part, parts] = [Number(process.argv[3] ?? 0), Number(process.argv[4] ?? 1)];
const BANDS = [0, 900, 1100, 1300, 1500, 1700, 1900, 2100, 2300];
const bandOf = (r: number): number => BANDS.findLastIndex((b) => r >= b);

/** Sum and count of every number, by band. */
const sums = new Map<string, [sum: number, n: number][]>();
function add(name: string, rating: number, value: number): void {
  const row = sums.get(name) ?? BANDS.map((): [number, number] => [0, 0]);
  const cell = row[bandOf(rating)];
  cell[0] += value;
  cell[1]++;
  sums.set(name, row);
}
const points = (b: Brief): number => (b.outcome === 'win' ? 1 : b.outcome === 'draw' ? 0.5 : 0);
const before = new Map<string, Brief>();

function take(b: Brief): void {
  const r = b.mine!;
  const s = points(b);
  add('games', r, 1);
  if (b.lead >= 3) add('ahead', r, s);
  if (b.lead >= 5) add('ahead5', r, s);
  if (b.behind >= 3) add('behind', r, s);
  add('share ahead', r, Number(b.lead >= 3));
  if (b.moves >= 10) {
    add('castled by 10', r, Number(b.castledAt > 0 && b.castledAt <= 10));
    add('castled', r, Number(b.castledAt > 0));
  }
  add('endgame', r, Number(b.endgame !== ''));
  add('lost in 20', r, Number(b.outcome === 'loss' && b.moves <= 20 && b.end !== 'left'));
  add('white', r, b.side === 'w' ? s : 1 - s);
  if (b.outcome === 'loss') add('losses by mate', r, Number(b.end === 'mate'));
  if (['bullet', 'blitz', 'rapid'].includes(b.speed)) {
    add(`${b.speed} lost on time`, r, Number(b.outcome === 'loss' && b.end === 'time'));
    // Lost on the clock without being lost on the board.
    add(`${b.speed} thrown on time`, r, Number(b.outcome === 'loss' && b.end === 'time' && b.final > -3));
    if (b.clock && b.base) {
      add(`${b.speed} low`, r, Number(b.clock.lowAt > 0));
      if (b.moves >= 25) add(`${b.speed} first ten`, r, b.clock.spent[0] / b.base);
      if (b.outcome === 'loss') add(`${b.speed} left at a loss`, r, b.clock.left / b.base);
    }
  }
  for (const kind of ['pawn', 'minor', 'rook', 'queen', 'mixed'] as const) if (b.endgame === kind) add(`${kind} endgames`, r, 1);
}

/** Games of one player right after another. */
function follow(name: string, b: Brief): void {
  const last = before.get(name);
  before.set(name, b);
  // The time is the start of the game here, so a pause includes the game itself.
  if (!last || b.at - last.at > 45 * 60_000 || b.at === last.at) return;
  add(last.outcome === 'win' ? 'after a win' : last.outcome === 'loss' ? 'after a loss' : 'after a draw', b.mine!, points(b));
}

let [chunk, n, seen] = ['', 0, 0];
function flush(): void {
  const text = chunk;
  chunk = '';
  if (!text || n >= max || seen++ % parts !== part || !/^1\. /m.test(text)) return;
  const g = parseGame(text);
  if (g.moves.length < 10) return;
  n++;
  for (const color of ['w', 'b'] as const) {
    const b = briefOf(toRecord(g, 'lichess', { userColor: color }), null);
    if (!b || b.mine === null) continue;
    take(b);
    follow(color === 'w' ? g.headers.White : g.headers.Black, b);
  }
}
for await (const line of createInterface({ input: process.stdin })) {
  if (line.startsWith('[Event ')) flush();
  chunk += `${line}\n`;
  if (n >= max) break;
}
if (process.argv[5] === 'json') console.log(JSON.stringify([...sums]));
else {
  console.log(`${n} games`);
  console.log(['', ...BANDS.map(String)].map((t, i) => (i ? t.padStart(12) : t.padEnd(24))).join(''));
  for (const [name, row] of [...sums].sort()) console.log(name.padEnd(24) + row.map(([s, c]) => (name === 'games' || name.endsWith('endgames') ? String(c) : c >= 30 ? `${(s / c).toFixed(3)} ${c}` : '-').padStart(12)).join(''));
}
process.exit(0);
