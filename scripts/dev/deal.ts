/** Plays whole reviews of a voiced coach over many stored games, greeting and summary included, and counts what comes out: npx tsx scripts/dev/deal.ts <all.json> [level] [games] [id of a game to print] [second personality: off, on or auto] */
import { readdirSync, readFileSync } from 'node:fs';
import { Heard, LineBook, NOTHING_HEARD, type Comment, type HeardData } from '@/core/coach/voiced/deal';
import { reportTruths } from '@/core/coach/voiced/facts';
import type { JokeLevel, Line, OtherMode, Tone } from '@/core/coach/voiced/pack';
import { ReviewTalk, summarySteps, truthsOf, youIn, type Remark } from '@/core/coach/voiced/review';
import type { Situation } from '@/core/coach/voiced/situations';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

const [file, level = 'savage', many = '60', show = '', mode = 'auto'] = process.argv.slice(2);
const raw = JSON.parse(readFileSync(file, 'utf8')) as { id: string; text: string; when: Situation; style: string; other?: boolean }[];
const lines: Line[] = raw.map((l) => ({ ...l, file: l.id, tone: ['talk', 'rude', 'friendly'].includes(l.style) ? (l.style as Tone) : 'savage' }));
const games = readdirSync('.corpus').filter((f) => /^dump-/.test(f)).flatMap((f) => JSON.parse(readFileSync(`.corpus/${f}`, 'utf8')) as { game: GameRecord; review: GameReview }[]).slice(0, Number(many));

let seed = 7;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const book = new LineBook(lines);
let kept: HeardData = NOTHING_HEARD;
let [comments, jokes, runs, silent, again, untrue, unready, early] = [0, 0, 0, 0, 0, 0, 0, 0];
const last = new Map<string, number>();
const gaps: number[] = [];
/** The soonest repeat in each group. */
const soon = new Map<string, number>();
const kinds = new Map<string, number>();
const times = new Map<string, number>();
const groupOf = (l: Line) => `${l.other ? '2|' : ''}${l.when}|${l.tone}`;
const groupOfLine = new Map(lines.map((l) => [l.id, groupOf(l)]));
const styles = new Map<string, number>();
/** Every line of a group comes before any of them comes back. */
const rounds = new Map<string, Set<string>>();
const sizes = new Map<string, number>();
for (const l of lines) sizes.set(groupOf(l), (sizes.get(groupOf(l)) ?? 0) + 1);
/** Moves in all, those with the second personality, its visits, and plain remarks with swearing. */
let [plies, others, visits, rude] = [0, 0, 0, 0];
let took = 0;
let longest = 0;
for (const { game, review } of games) {
  const you = youIn(game, 'w');
  const facts = truthsOf(game, review, you);
  const t0 = performance.now();
  // Each game starts from what was stored after the one before.
  const heard = new Heard(JSON.parse(JSON.stringify(kept)) as HeardData, (d) => (kept = d));
  const talk = new ReviewTalk({ game, review, you, book, heard, jokes: level as JokeLevel, other: mode as OtherMode, random });
  // Like in the app: the clips of the whole game are asked for as soon as it is open.
  facts.forEach((_, ply) => talk.clipsAt(ply));
  let before: Comment | null = null;
  const inGame = new Set<string>();
  const note = (r: Remark | null, truths: readonly Situation[], where: string, ready?: string[]) => {
    if (!r) return void silent++;
    const { comment: c } = r;
    if (ready && !ready.includes(c.line.file)) unready++;
    if (!truths.includes(c.line.when) && !c.line.when.startsWith('enter')) untrue++;
    r.said();
    comments++;
    if (c.line.tone === 'rude') rude++;
    const group = groupOf(c.line);
    const round = rounds.get(group) ?? new Set();
    if (round.has(c.line.id)) early++;
    round.add(c.line.id);
    rounds.set(group, round.size === sizes.get(group) ? new Set() : round);
    if (c.joke) {
      jokes++;
      styles.set(c.line.style, (styles.get(c.line.style) ?? 0) + 1);
      if (before?.joke) runs++;
    }
    if (inGame.has(c.line.id)) again++;
    inGame.add(c.line.id);
    if (last.has(c.line.id)) {
      const gap = comments - last.get(c.line.id)!;
      gaps.push(gap);
      soon.set(group, Math.min(gap, soon.get(group) ?? Infinity));
    }
    last.set(c.line.id, comments);
    times.set(c.line.id, (times.get(c.line.id) ?? 0) + 1);
    kinds.set(c.line.when, (kinds.get(c.line.when) ?? 0) + 1);
    if (show && game.id === show) console.log(`${where.padEnd(24)} ${c.line.other ? '2' : ' '}${c.joke ? '*' : ' '} [${c.line.when}] ${c.line.text}`);
    before = c;
  };
  for (let ply = 0; ply < facts.length; ply++) {
    // The clips of this move were asked for while the one before was shown.
    const ready = [...talk.clipsAt(ply)];
    const m = review.moves[ply - 1];
    if (ply) plies++;
    if (ply && talk.otherAt(ply)) others++;
    if (ply > 1 && talk.otherAt(ply) && !talk.otherAt(ply - 1)) visits++;
    note(talk.at(ply), ply ? facts[ply] : reportTruths(game, review, you), ply ? `${ply} ${m.san} ${m.label}` : 'greeting', ready);
  }
  const steps = summarySteps(game, review, you);
  const told = talk.summary(you);
  told.forEach((s, i) => note(s.remark, steps[i].truths, s.title ?? 'summary'));
  const t = performance.now() - t0;
  took += t;
  longest = Math.max(longest, t);
}
gaps.sort((a, b) => a - b);
console.log(`${games.length} reviews, ${comments} comments, ${jokes} jokes = 1 in ${(comments / Math.max(jokes, 1)).toFixed(2)}, two jokes in a row ${runs}, nothing to say ${silent}, twice in one review ${again}, not ready ${unready}, not true ${untrue}, back before its group was through ${early}`);
console.log(`different lines ${last.size} of ${lines.length}; repeats ${gaps.length}, soonest after ${gaps[0] ?? '-'} comments, middle ${gaps[gaps.length >> 1] ?? '-'}; ${(took / games.length).toFixed(1)} ms a review, longest ${longest.toFixed(1)} ms; memory ${(JSON.stringify(kept).length / 1024).toFixed(0)} kB`);
console.log(`second personality: ${((100 * others) / plies).toFixed(0)} % of the moves, ${(visits / games.length).toFixed(1)} visits a game of ${(others / Math.max(visits, 1)).toFixed(1)} half-moves; plain remarks with swearing: ${((100 * rude) / comments).toFixed(0)} %`);
console.log([...styles].map(([k, n]) => `${k} ${n}`).join(', '));
console.log([...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
console.log(`soonest repeats: ${[...soon].sort((a, b) => a[1] - b[1]).slice(0, 40).map(([k, n]) => `${k} (${sizes.get(k)} lines) ${n}`).join(', ')}`);
/** Groups whose lines are heard most often, in uses of each line in 100 reviews: more lines would help there. */
const worn = [...sizes].map(([k, n]) => ({ k, n, uses: [...times].reduce((s, [id, x]) => s + (groupOfLine.get(id) === k ? x : 0), 0) })).filter((g) => g.uses).sort((a, b) => b.uses / b.n - a.uses / a.n);
console.log(`worn most: ${worn.slice(0, 60).map(({ k, n, uses }) => `${k} ${n} lines ${(uses / n / games.length * 100).toFixed(1)}`).join(', ')}`);
