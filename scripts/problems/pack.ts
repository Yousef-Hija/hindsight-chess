/**
 * Chooses the best of the composed problems, estimates how hard they are, and writes the files that the app reads:
 *
 *   npx tsx scripts/problems/pack.ts <folder with .jsonl files> public/problems [list.jsonl for check.py]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PROBLEM_TYPES, writeProblem, type Problem, type ProblemIndex, type ProblemType } from '../../src/core/problems/catalog';
import { CLASSICS } from './classics';
import { RECIPES, type Recipe } from './recipes';

const [from, to, list] = process.argv.slice(2);

/** For each recipe: its type, how many to keep, and the middle and the width of its estimated ratings. */
const PLAN: Record<string, [ProblemType, number, number, number]> = {
  direct2: ['mate2', 1200, 1500, 220], direct3: ['mate3', 700, 1850, 200], direct4: ['mate4', 220, 2150, 170],
  self1: ['self', 120, 1250, 170], self2: ['self', 180, 1800, 190], self3: ['self', 90, 2200, 170],
  reflex1: ['reflex', 100, 1200, 160], reflex2: ['reflex', 140, 1850, 190],
  help1: ['help', 160, 850, 150], help15: ['help', 160, 1150, 160], help2: ['help', 360, 1500, 190], help25: ['help', 160, 1750, 180], help3: ['help', 160, 2000, 180],
  series3: ['series', 110, 1200, 170], series4: ['series', 90, 1500, 170], series5: ['series', 80, 1750, 170], series6: ['series', 60, 1950, 170],
  serieshelp2: ['series', 90, 1200, 170], serieshelp3: ['series', 80, 1550, 170], serieshelp4: ['series', 60, 1850, 170], serieshelp5: ['series', 40, 2050, 170],
  seriesstale3: ['series', 45, 1250, 160], seriesstale4: ['series', 45, 1500, 160], seriesstale5: ['series', 45, 1750, 160],
  seriesself2: ['series', 60, 1550, 170], seriesself3: ['series', 60, 1850, 170], seriesself4: ['series', 40, 2100, 170],
  proof4: ['proof', 110, 950, 130], proof5: ['proof', 100, 1150, 130], proof6: ['proof', 130, 1400, 140], proof7: ['proof', 120, 1650, 140], proof8: ['proof', 120, 1850, 140], proof9: ['proof', 70, 2050, 130], proof10: ['proof', 50, 2250, 130],
  grasshopper2: ['pieces', 60, 1700, 200], grasshopperhelp2: ['pieces', 50, 1700, 190], nightrider2: ['pieces', 60, 1700, 200], nightriderhelp2: ['pieces', 50, 1700, 190],
  leaper2: ['pieces', 60, 1650, 200], leaperhelp2: ['pieces', 40, 1700, 190], compound2: ['pieces', 60, 1600, 200], compoundhelp2: ['pieces', 50, 1650, 190],
  small2: ['boards', 70, 1150, 180], small3: ['boards', 70, 1500, 180], six2: ['boards', 70, 1250, 190], six3: ['boards', 70, 1650, 190], cylinder2: ['boards', 70, 1650, 200], cylinderhelp2: ['boards', 50, 1650, 190],
  circe2: ['rules', 70, 1700, 200], circehelp2: ['rules', 60, 1750, 190], andernach2: ['rules', 60, 1700, 200], andernachhelp2: ['rules', 50, 1750, 190],
  madrasi2: ['rules', 50, 1700, 200], madrasihelp2: ['rules', 50, 1750, 190], grid2: ['rules', 60, 1650, 200], gridhelp2: ['rules', 50, 1700, 190],
};

interface Raw {
  recipe: string;
  fen: string;
  line: string[];
  score: number;
  extra: number;
  notes?: string[];
}

const raw = new Map<string, Raw[]>();
for (const file of readdirSync(from).filter((f) => f.endsWith('.jsonl')).sort()) {
  for (const text of readFileSync(`${from}/${file}`, 'utf8').split('\n').filter(Boolean)) {
    const x = JSON.parse(text) as Raw & { hidden: number; taken: number; special: number };
    // Proof games: moves that can't be seen are the point, captures give them away, castling and promotion are a bonus.
    if (x.recipe.startsWith('proof')) Object.assign(x, { score: 2 * x.hidden - 0.8 * x.taken + 1.5 * x.special, extra: 30 * x.hidden - 14 * x.taken + 30 * x.special });
    raw.set(x.recipe, [...(raw.get(x.recipe) ?? []), x]);
  }
}

/** Men with their squares, seen in all the ways that make no difference: mirrored, and turned if there are no pawns. */
function views(fen: string): string[][] {
  const rows = fen.split(' ')[0].split('/');
  const n = rows.length;
  const men: [string, number, number][] = [];
  rows.forEach((row, i) => {
    let x = 0;
    for (const c of row) {
      if (Number(c)) x += Number(c);
      else men.push([c, x++, n - 1 - i]);
    }
  });
  const turns: ((x: number, y: number) => [number, number])[] = [(x, y) => [x, y], (x, y) => [n - 1 - x, y]];
  if (!men.some(([c]) => c.toLowerCase() === 'p')) turns.push((x, y) => [x, n - 1 - y], (x, y) => [n - 1 - x, n - 1 - y], (x, y) => [y, x], (x, y) => [n - 1 - y, x], (x, y) => [y, n - 1 - x], (x, y) => [n - 1 - y, n - 1 - x]);
  return turns.map((turn) => men.map(([c, x, y]) => c + turn(x, y).join('')).sort());
}

const name = (text: string): string => {
  let [a, b] = [0x811c9dc5, 0x1b873593];
  for (const c of text) {
    a = Math.imul(a ^ c.charCodeAt(0), 0x01000193);
    b = Math.imul(b ^ c.charCodeAt(0), 0x5bd1e995) ^ (b >>> 13);
  }
  return ((a >>> 0) * 32 + ((b >>> 0) % 32)).toString(36).slice(-6).padStart(6, '0');
};

const sets = new Map<ProblemType, Problem[]>(PROBLEM_TYPES.map((t) => [t.id, []]));
for (const [recipe, [type, most, middle, width]] of Object.entries(PLAN)) {
  const found = (raw.get(recipe) ?? []).sort((a, b) => b.score - a.score || (a.fen < b.fen ? -1 : 1));
  // The best ones first, without those that differ from a better one by a single man.
  const kept: Raw[] = [];
  const known: Set<string>[] = [];
  const proof = recipe.startsWith('proof');
  for (const x of found) {
    if (kept.length >= most) break;
    if (proof) {
      if (known.some((k) => k.has(x.line.join(' ')) || k.has(x.fen))) continue;
      known.push(new Set([x.line.join(' '), x.fen]));
    } else {
      const all = views(x.fen);
      const near = (men: string[]): boolean => known.some((k) => { let same = 0; for (const m of men) if (k.has(m)) same++; return same >= Math.max(men.length, k.size) - 1; });
      if (all.some(near)) continue;
      known.push(new Set(all[0]));
    }
    kept.push(x);
  }
  if (!kept.length) { console.error(`${recipe}: nothing`); continue; }
  const mean = kept.reduce((s, x) => s + x.extra, 0) / kept.length;
  const sd = Math.sqrt(kept.reduce((s, x) => s + (x.extra - mean) ** 2, 0) / kept.length) || 1;
  const r: Recipe | null = proof ? null : RECIPES[recipe];
  for (const x of kept) {
    const rating = Math.round((middle + width * Math.max(-2.2, Math.min(2.2, (x.extra - mean) / sd))) / 10) * 10;
    const kind = r?.kind ?? 'proof';
    const n = r?.n ?? Number(recipe.slice(5)) / 2;
    sets.get(type)!.push({ id: `${type}-${name(`${recipe} ${x.fen}`)}`, type, kind, n, goal: r?.goal ?? 'mate', twist: r?.twist ?? {}, fen: x.fen, line: x.line, rating });
  }
  console.log(`${recipe}: ${kept.length} of ${found.length}${kept.length < most ? `, wanted ${most}` : ''}`);
}
for (const c of CLASSICS) {
  const type: ProblemType = c.n === 2 ? 'mate2' : c.n === 3 ? 'mate3' : 'mate4';
  sets.get(type)!.push({ id: `${type}-${name(c.fen)}`, type, kind: 'direct', n: c.n, goal: 'mate', twist: {}, fen: `${c.fen} - - 0 1`, line: [c.key], rating: c.rating, source: c.source });
}

mkdirSync(to, { recursive: true });
const index: ProblemIndex = { version: 1, total: 0, types: {} as ProblemIndex['types'] };
const everything: string[] = [];
for (const [type, problems] of sets) {
  problems.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
  if (new Set(problems.map((p) => p.id)).size !== problems.length) throw new Error(`Two problems with one name in ${type}`);
  writeFileSync(`${to}/${type}.json`, `[\n${problems.map((p) => JSON.stringify(writeProblem(p))).join(',\n')}\n]\n`);
  const [picture] = [...problems].sort((a, b) => Number(Boolean(b.source)) - Number(Boolean(a.source)) || Math.abs(a.rating - 1500) - Math.abs(b.rating - 1500));
  index.types[type] = { n: problems.length, picture: picture?.fen.split(' ')[0] ?? '8/8/8/8/8/8/8/8' };
  index.total += problems.length;
  for (const p of problems) everything.push(JSON.stringify({ id: p.id, kind: p.kind, n: p.n, goal: p.goal, twist: p.twist, fen: p.fen, line: p.line }));
}
writeFileSync(`${to}/index.json`, `${JSON.stringify(index)}\n`);
if (list) writeFileSync(list, `${everything.join('\n')}\n`);
console.log(`${index.total} problems`);
