/**
 * Reviews many real games and reports how often each label appears, with every Brilliant, Great and Tricky
 * move listed for checking by hand.
 *
 *   npm run corpus -- [games=40] [preset=fast] [seed=11] [engines=3] [list=brilliant,tricky] [near=brilliant] [famous]
 *
 * near=<label> also lists moves that failed exactly one check of that label. dump=<name> keeps the whole reviews.
 */
import { writeFileSync } from 'node:fs';
import { LABEL_ORDER, LABELS, type LabelId } from '@/config/labels';
import { moveNumber, lineText, playUcis, gameFens } from '@/core/chess/replay';
import { EvalCache } from '@/core/engine/cache';
import { formatScore } from '@/core/engine/uci';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { explainMove } from '@/core/review/explain';
import { reviewGame } from '@/core/review/run';
import type { GameReview, MoveReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { ENGINE } from '@/config/engine';
import type { DepthPreset } from '@/store/settings';
import { NodeMaia, nodeBook } from '../lib/node-data';
import { nodePool } from '../lib/node-engine';
import { DiskDb } from './disk-db';
import { FAMOUS } from './famous';
import { CACHE_DIR, loadCorpus, sample, toGameRecord } from './games';

const args = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? a.split('=') : [a, 'yes'])));
const count = Number(args.games ?? 40);
const preset = (args.preset ?? 'fast') as DepthPreset;
const engines = Number(args.engines ?? 3);
const list = new Set((args.list ?? '').split(',').filter(Boolean) as LabelId[]);
const part = (args.part ?? '1/1').split('/').map(Number);

const pool = nodePool(engines, 32);
const db = new DiskDb(new URL(`evals-${preset}${args.cache ? `-${args.cache}` : ''}.jsonl`, CACHE_DIR));
const cache = new EvalCache(db, ENGINE.id);
const book = nodeBook();
const maia = args.maia === 'no' ? null : new NodeMaia();

let games: { record: GameRecord; name: string; want?: string[] }[];
if (args.famous) games = FAMOUS.map((f) => ({ record: toRecord(parsePgn(f.pgn)[0], 'sample'), name: f.name, want: f.brilliant }));
else {
  const corpus = (await loadCorpus()).filter((g) => g.sans.length >= 30 && g.sans.length <= 140 && Math.abs(g.white - g.black) < 300);
  games = sample(corpus, count, Number(args.seed ?? 11)).filter((_, i) => i % part[1] === part[0] - 1).map((g) => ({ record: toGameRecord(g), name: `lichess.org/${g.id} (${g.white} v ${g.black})` }));
}

const started = Date.now();
/** Searches asked for and wall time spent in each stage. Times are only meaningful with engines=1. */
const stages: Record<string, { searches: number; ms: number }> = {};
const reviews: { name: string; record: GameRecord; review: GameReview }[] = [];
let next = 0;
// A few games at once keep every engine busy at the end of each game.
await Promise.all(Array.from({ length: Math.min(engines, 3, games.length) }, async () => {
  while (next < games.length) {
    const g = games[next++];
    let last = performance.now();
    let before = { stage: 'evaluate', done: 0 };
    const review = await reviewGame(g.record, { pool, cache, book, maia }, {
      preset,
      onProgress: (p) => {
        const now = performance.now();
        const s = (stages[p.stage] ??= { searches: 0, ms: 0 });
        s.ms += now - last;
        if (p.done > before.done || p.stage !== before.stage) s.searches += p.stage === before.stage ? p.done - before.done : p.done;
        last = now;
        before = { stage: p.stage, done: p.done };
      },
    });
    reviews.push({ name: g.name, record: g.record, review });
    if (args.verbose) console.error(`${reviews.length}/${games.length} ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
}));
pool.dispose();

const place = (r: GameReview, m: MoveReview) => `${moveNumber(r.positions[m.index].fen)} ${m.san}`;
const text = (fen: string, pv: string[], n = 7) => lineText(fen, playUcis(fen, pv.slice(0, n)).map((x) => x.san));
const totals = Object.fromEntries(LABEL_ORDER.map((l) => [l, 0])) as Record<LabelId, number>;
let moves = 0;
let prompt = 0;
for (const { review } of reviews) {
  for (const m of review.moves) {
    totals[m.label]++;
    moves++;
    if (m.label === 'tricky' && m.trap?.sprung) prompt++;
  }
}
const sides = reviews.length * 2;
console.log(`${reviews.length} games, ${moves} moves, ${preset}, ${((Date.now() - started) / 1000).toFixed(0)}s, cache hits ${cache.hits}`);
console.log(Object.entries(stages).map(([k, v]) => `${k} ${v.searches} searches ${(v.ms / 1000).toFixed(1)}s`).join(', '));
for (const l of LABEL_ORDER) console.log(`${LABELS[l].name.padEnd(11)} ${String(totals[l]).padStart(5)}  ${((totals[l] / moves) * 100).toFixed(2).padStart(6)}% of moves  ${(totals[l] / sides).toFixed(2)} per player`);
if (totals.tricky) console.log(`Traps sprung: ${prompt} of ${totals.tricky}`);
const acc = reviews.flatMap(({ review }) => [review.sides.w.accuracy, review.sides.b.accuracy]).sort((a, b) => a - b);
console.log(`Accuracy median ${acc[Math.floor(acc.length / 2)].toFixed(1)}, 10% ${acc[Math.floor(acc.length * 0.1)].toFixed(1)}, 90% ${acc[Math.floor(acc.length * 0.9)].toFixed(1)}`);

for (const { name, record, review } of reviews) {
  const fens = gameFens(record);
  const hits = review.moves.filter((m) => list.has(m.label));
  if (hits.length) console.log(`\n${name}`);
  for (const m of hits) {
    console.log(`  ${LABELS[m.label].name.toUpperCase()} ${place(review, m)}  E ${m.before.toFixed(2)}>${m.after.toFixed(2)} second ${m.second?.toFixed(2)} L ${m.loss.toFixed(3)} score ${formatScore(m.score)} find ${m.likelihood === null ? '-' : `${Math.round(m.likelihood * 100)}%`}`);
    console.log(`    ${fens[m.index]}`);
    console.log(`    best ${text(fens[m.index], m.bestLine)}  | reply ${text(fens[m.index + 1], m.reply)}`);
    if (m.sacrifice && m.label === 'brilliant') console.log(`    offers ${m.sacrifice.piece} ${m.sacrifice.square} ${m.sacrifice.offered}-${m.sacrifice.regained}, accept ${text(fens[m.index + 1], m.sacrifice.line ?? [], 9)}`);
    if (m.trap && m.label === 'tricky') console.log(`    holds ${m.trap.holds.join(', ')}; ${m.trap.replies.map((t) => `${t.san} ${t.prob === null ? '' : `${Math.round(t.prob * 100)}%`} -${t.loss.toFixed(2)} ${t.why}`).join('; ')}; fall ${m.trap.fallFor?.toFixed(2)} sprung ${m.trap.sprung}`);
  }
}
if (args.near) {
  console.log(`\nNear misses for ${args.near}`);
  for (const { name, record, review } of reviews) {
    for (const m of review.moves) {
      if (m.label === args.near || m.label === 'book' || m.label === 'forced') continue;
      const rule = explainMove(record, review, m.index, book).trace.find((t) => t.label === args.near)!;
      const failed = rule.parts.filter((p) => !p.any && !p.ok);
      if (rule.passed || failed.length !== 1 || rule.parts.length < 3) continue;
      console.log(`  ${name} ${place(review, m)} is ${m.label}: ${failed[0].text}`);
      console.log(`    ${review.positions[m.index].fen}  E ${m.before.toFixed(2)}>${m.after.toFixed(2)} second ${m.second?.toFixed(2)} find ${m.likelihood === null ? '-' : `${Math.round(m.likelihood * 100)}%`}`);
      if (m.sacrifice) console.log(`    offers ${m.sacrifice.piece} ${m.sacrifice.square} ${m.sacrifice.offered}-${m.sacrifice.regained}, reply ${text(review.positions[m.index + 1].fen, m.reply, 9)}`);
    }
  }
}
if (args.famous) {
  console.log('');
  for (const g of games) {
    const { review } = reviews.find((r) => r.name === g.name)!;
    const found = review.moves.filter((m) => m.label === 'brilliant').map((m) => place(review, m));
    const missing = g.want!.filter((w) => !found.includes(w));
    console.log(`${missing.length ? 'MISSING' : 'ok     '} ${g.name}: brilliant ${found.join(', ') || 'none'}${missing.length ? `  | expected ${missing.join(', ')}` : ''}`);
    for (const w of missing) {
      const m = review.moves.find((x) => place(review, x) === w)!;
      console.log(`        ${w} is ${m.label}, L ${m.loss.toFixed(3)}, E ${m.before.toFixed(2)}>${m.after.toFixed(2)}, second ${m.second?.toFixed(2)}, sacrifice ${JSON.stringify(m.sacrifice)}`);
    }
  }
}
// Whole games with their reviews, for working on the coach and the dashboard without an engine.
if (args.dump) writeFileSync(new URL(`dump-${args.dump}.json`, CACHE_DIR), JSON.stringify(reviews.map(({ record, review }) => ({ game: record, review }))));
if (args.save) writeFileSync(new URL(`reviews-${args.save}.json`, CACHE_DIR), JSON.stringify(reviews.map(({ name, record, review }) => ({ name, white: record.white.rating, black: record.black.rating, time: record.timeControl, sides: review.sides, moves: review.moves.length, labels: review.moves.map((m) => m.label) }))));
