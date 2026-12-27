/**
 * Plays every ending out with the code the site uses, the engine or the tables on both sides, and checks that no right move
 * is ever called wrong. Then judges each first move at the site's depth and with a much deeper search.
 * npx tsx scripts/endgames/check.ts [ids...]
 */
import { ENDINGS, type Ending } from '@/core/endgames/catalog';
import { bestMove, fromLine, isKnown, look, randomStart, reachedGoal, ruleEnd, toughest, type Look } from '@/core/endgames/play';
import { keepsBy, refereeAnswer, refereeBest, type Search } from '@/core/endgames/referee';
import { applyMove, legalMoves, moveToUci, parseFen, toFen, uciToMove } from '@/core/chess/position';
import { lineText, playUcis } from '@/core/chess/replay';
import { nodePool } from '../lib/node-engine';

const LIMIT = 70;
const DEEP = 24;
const wanted = process.argv.slice(2);
const pool = nodePool(2, 64);
let spent: number[] = [];
const search: Search = async (r) => {
  const t = performance.now();
  const e = await pool.run(r);
  spent.push(performance.now() - t);
  return e;
};
const after = (fen: string, uci: string): string => toFen(applyMove(parseFen(fen), uciToMove(uci)));

async function judge(e: Ending, fens: string[]): Promise<Look & { reply: string }> {
  const fen = fens.at(-1)!;
  if (isKnown(e, fen)) return { ...look(e, fen), reply: toughest(e, fens, Math.random) };
  return refereeAnswer(e, fen, search);
}
const best = async (e: Ending, fen: string) => (isKnown(e, fen) ? bestMove(e, fen) : refereeBest(fen, search));

async function play(e: Ending, start: string): Promise<{ ok: boolean; how: string; ucis: string[] }> {
  const fens = [start];
  const ucis: string[] = [];
  const add = (uci: string) => { ucis.push(uci); fens.push(after(fens.at(-1)!, uci)); };
  for (let own = 1; own <= LIMIT; own++) {
    const known = fromLine(e, ucis);
    const move = known ? { uci: known } : await best(e, fens.at(-1)!);
    if (!move) return { ok: false, how: 'no move keeps it', ucis };
    add(move.uci);
    let end = ruleEnd(fens, e.side);
    if (end) return { ok: end === 'mate' || (e.goal === 'draw' && end !== 'mated'), how: end, ucis };
    const v = await judge(e, fens);
    if (!v.keeps) return { ok: false, how: 'called wrong', ucis };
    add(fromLine(e, ucis) ?? v.reply);
    end = ruleEnd(fens, e.side);
    if (end) return { ok: e.goal === 'draw' && end !== 'mated', how: end, ucis };
    if (reachedGoal(e, start, fens.at(-1)!)) return { ok: true, how: 'reached', ucis };
    if (e.goal === 'draw' && own >= e.hold!) return { ok: true, how: 'held', ucis };
  }
  return { ok: false, how: 'took too long', ucis };
}

let bad = 0;
for (const e of ENDINGS.filter((x) => !wanted.length || wanted.includes(x.id))) {
  spent = [];
  const starts = e.random ? e.random.stages.flatMap((s) => [0, 1].map(() => randomStart(e, s, Math.random).fen)) : [e.fen];
  const games = await Promise.all(starts.map((s) => play(e, s)));
  const slowest = Math.round(Math.max(0, ...spent));
  const wrong = games.filter((g) => !g.ok);
  bad += wrong.length;
  console.log(`${wrong.length ? 'BAD ' : 'ok  '}${e.id.padEnd(18)} ${games.map((g) => `${g.how} in ${Math.ceil(g.ucis.length / 2)}`).join(', ')}  (${spent.length} searches, slowest ${slowest} ms)`);
  games.forEach((g, i) => (!g.ok || !e.random) && console.log(`      ${starts[i]}  ${lineText(starts[i], playUcis(starts[i], g.ucis).map((x) => x.san))}`));
  if (e.random || isKnown(e, e.fen)) continue;
  // Every first move, judged as on the site and by a deep search.
  const pos = parseFen(e.fen);
  const moves = legalMoves(pos);
  const deep = await pool.run({ fen: e.fen, depth: DEEP, multipv: moves.length });
  const verdicts = await Promise.all(moves.map(async (m) => {
    const uci = moveToUci(m);
    const next = after(e.fen, uci);
    const end = ruleEnd([e.fen, next], e.side);
    const quick = end ? (end === 'mate' || (e.goal === 'draw' && end !== 'mated')) : (await judge(e, [e.fen, next])).keeps;
    const line = deep.lines.find((l) => l.pv[0] === uci);
    return { uci, quick, sure: line ? keepsBy(e, line.score) : null };
  }));
  const differ = verdicts.filter((v) => v.sure !== null && v.sure !== v.quick);
  bad += differ.length;
  console.log(`      right: ${verdicts.filter((v) => v.quick).map((v) => v.uci).join(' ')} (of ${moves.length})${differ.length ? `  DIFFERENT: ${differ.map((v) => `${v.uci} ${v.quick ? 'kept' : 'lost'}`).join(', ')}` : ''}`);
}
pool.dispose();
console.log(bad ? `${bad} problems` : 'Everything holds');
process.exitCode = bad ? 1 : 0;
