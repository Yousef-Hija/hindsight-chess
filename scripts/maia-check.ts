/**
 * Checks the Maia forward pass against reality: the share of real moves it predicts should land near the
 * 50-53% its authors report. A wrong plane, kernel or policy index drops this to a few percent.
 * Usage: tsx scripts/maia-check.ts [1100|1500|1900 ...]. Run one level per process to use more cores.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodePolicy, encodePlanes } from '../src/core/maia/encode';
import { MaiaNetwork } from '../src/core/maia/network';
import { gameFens } from '../src/core/chess/replay';
import { loadCorpus, sample, toGameRecord } from './corpus/games';

const corpus = await loadCorpus();
const levels = process.argv.slice(2).map(Number);
for (const level of levels.length ? levels : [1500]) {
  const net = MaiaNetwork.fromBytes(gunzipSync(readFileSync(new URL(`../public/maia/maia-${level}.pb.gz`, import.meta.url))));
  const games = sample(corpus.filter((g) => Math.abs(g.white - level) < 60 && Math.abs(g.black - level) < 60 && g.sans.length > 30), 24, 7);
  let hit = 0;
  let top3 = 0;
  let total = 0;
  let ms = 0;
  let castles = 0;
  let castleProb = 0;
  for (const g of games) {
    const record = toGameRecord(g);
    const fens = gameFens(record);
    // The authors skip each game's first ten plies. So do we.
    for (let ply = 10; ply < record.moves.length; ply += 2) {
      const t = performance.now();
      const list = decodePolicy(net.run(encodePlanes(fens.slice(0, ply + 1))), fens[ply]);
      ms += performance.now() - t;
      const at = list.findIndex((m) => m.uci === record.moves[ply].uci);
      if (record.moves[ply].san.startsWith('O-O')) {
        castles++;
        castleProb += list[at].prob;
      }
      hit += at === 0 ? 1 : 0;
      top3 += at < 3 ? 1 : 0;
      total++;
    }
  }
  console.log(`maia-${level}: top-1 ${((hit / total) * 100).toFixed(1)}%  top-3 ${((top3 / total) * 100).toFixed(1)}%  on ${total} positions, ${(ms / total).toFixed(1)} ms each, castling given ${((castleProb / castles) * 100).toFixed(0)}% on average (${castles} times)`);
}
