/**
 * Fits k in E = 1 / (1 + exp(-k * cp)) for each rating band, from real results.
 * Positions come from the middle of rated games between players within 100 points of each other.
 */
import { gameFens } from '@/core/chess/replay';
import { nodePool } from '../lib/node-engine';
import { loadCorpus, sample, toGameRecord } from './games';

const BANDS = [[800, 1100], [1100, 1300], [1300, 1500], [1500, 1700], [1700, 1900], [1900, 2100], [2100, 2700]];
const PER_BAND = Number(process.argv[2] ?? 800);
const DEPTH = Number(process.argv[3] ?? 10);

const corpus = await loadCorpus();
const pool = nodePool(4, 16);
let seed = 12345;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const rows = await Promise.all(BANDS.map(async ([lo, hi]) => {
  const games = corpus.filter((g) => {
    const mean = (g.white + g.black) / 2;
    return mean >= lo && mean < hi && Math.abs(g.white - g.black) <= 100 && g.sans.length >= 30;
  });
  const picked = sample(games, Math.ceil(PER_BAND / 2), 3);
  const jobs = picked.flatMap((g) => {
    const fens = gameFens(toGameRecord(g));
    const result = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
    // Two positions per game, away from the opening and from the final moves.
    return [0, 1].map(() => ({ fen: fens[14 + Math.floor(random() * (fens.length - 20))], result, rating: (g.white + g.black) / 2 }));
  });
  const points = (await Promise.all(jobs.map(async (j) => {
    try {
      const e = await pool.run({ fen: j.fen, depth: DEPTH, multipv: 1 });
      return e.score.cp === undefined ? null : { cp: Math.max(-1000, Math.min(1000, e.score.cp)), result: j.result };
    } catch {
      return null;
    }
  }))).filter((p) => p !== null);
  const loss = (k: number) => points.reduce((s, p) => {
    const e = 1 / (1 + Math.exp(-k * p.cp));
    return s - p.result * Math.log(e) - (1 - p.result) * Math.log(1 - e);
  }, 0);
  let best = 0.001;
  for (let k = 0.0005; k < 0.008; k += 0.00002) if (loss(k) < loss(best)) best = k;
  // One-sigma range from the curvature of the likelihood.
  const h = 0.0001;
  const curve = (loss(best + h) - 2 * loss(best) + loss(best - h)) / (h * h);
  return { band: `${lo}-${hi}`, games: picked.length, positions: points.length, mean: Math.round(jobs.reduce((s, j) => s + j.rating, 0) / jobs.length), k: best, sigma: 1 / Math.sqrt(curve) };
}));
pool.dispose();
for (const r of rows) console.log(`${r.band.padEnd(10)} mean ${r.mean}  n=${String(r.positions).padEnd(5)} k=${r.k.toFixed(5)} ±${r.sigma.toFixed(5)}  ×${(r.k / 0.00368208).toFixed(2)}`);
