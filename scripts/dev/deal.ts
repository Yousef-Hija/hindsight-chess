/** Plays the talk of a voiced coach over many stored games and counts what comes out: npx tsx scripts/dev/deal.ts <all.json> [level] [games] */
import { readdirSync, readFileSync } from 'node:fs';
import { truths } from '@/core/coach/voiced/facts';
import { Heard, LineBook, NOTHING_HEARD, Talk, type Comment } from '@/core/coach/voiced/deal';
import type { JokeLevel, Line } from '@/core/coach/voiced/pack';
import type { Situation } from '@/core/coach/voiced/situations';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

const [file, level = 'savage', many = '60', show = ''] = process.argv.slice(2);
const raw = JSON.parse(readFileSync(file, 'utf8')) as { id: string; text: string; when: Situation; style: string }[];
const lines: Line[] = raw.map(({ id, text, when, style }) => ({ id, text, when, style, file: '', tone: style === 'talk' ? 'talk' : style === 'friendly' ? 'friendly' : 'savage' }));
const games = readdirSync('.corpus').filter((f) => /^dump-/.test(f)).flatMap((f) => JSON.parse(readFileSync(`.corpus/${f}`, 'utf8')) as { game: GameRecord; review: GameReview }[]).slice(0, Number(many));

let seed = 7;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const book = new LineBook(lines);
const heard = new Heard(NOTHING_HEARD);
let [comments, jokes, runs, silent, again, wrong] = [0, 0, 0, 0, 0, 0];
const last = new Map<string, number>();
const gaps: number[] = [];
const kinds = new Map<string, number>();
const styles = new Map<string, number>();
let took = 0;
for (const { game, review } of games) {
  const facts = truths(game, review, game.userColor ?? 'w');
  const t0 = performance.now();
  const talk = new Talk({ truths: facts, book, heard, jokes: level as JokeLevel, jokesFrom: 1, random });
  let before: Comment | null = null;
  const inGame = new Set<string>();
  for (let ply = 0; ply < facts.length; ply++) {
    const ready = talk.upcoming(ply);
    const c = talk.enter(ply);
    if (!c) { silent++; continue; }
    if (!ready.some((l) => l.id === c.line.id)) wrong++;
    if (!facts[ply].includes(c.line.when)) wrong++;
    talk.said();
    comments++;
    if (c.joke) { jokes++; styles.set(c.line.style, (styles.get(c.line.style) ?? 0) + 1); if (before?.joke) runs++; }
    if (inGame.has(c.line.id)) again++;
    inGame.add(c.line.id);
    if (last.has(c.line.id)) gaps.push(comments - last.get(c.line.id)!);
    last.set(c.line.id, comments);
    kinds.set(c.line.when, (kinds.get(c.line.when) ?? 0) + 1);
    if (show && game.id === show) console.log(`${String(ply).padStart(3)} ${(review.moves[ply - 1]?.san ?? '').padEnd(7)} ${(review.moves[ply - 1]?.label ?? '').padEnd(10)} ${c.joke ? '*' : ' '} [${c.line.when}] ${c.line.text}`);
    before = c;
  }
  took += performance.now() - t0;
}
gaps.sort((a, b) => a - b);
console.log(`${games.length} games, ${comments} comments, ${jokes} jokes = 1 in ${(comments / Math.max(jokes, 1)).toFixed(2)}, two jokes in a row ${runs}, nothing to say ${silent}, twice in one game ${again}, not preloaded or not true ${wrong}`);
console.log(`different lines ${last.size}; repeats ${gaps.length}, soonest after ${gaps[0] ?? '-'} comments, middle ${gaps[gaps.length >> 1] ?? '-'}; ${(took / games.length).toFixed(1)} ms a game`);
console.log([...styles].map(([k, n]) => `${k} ${n}`).join(', '));
console.log([...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
