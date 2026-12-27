/**
 * Second step of the puzzle files: picks the best puzzles for every theme, opening and level, and writes them to public/puzzles.
 *
 *   npx tsx scripts/puzzles/pack.ts part-*.tsv
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { moveToUci, toFen } from '../../src/core/chess/position';
import { lineOf } from '../../src/core/puzzles/detect';
import { familyOf } from '../../src/core/stats/explorer';
import type { PuzzleIndex } from '../../src/core/puzzles/shelf';
import { BAND, bandOf, BANDS } from '../../src/core/puzzles/shelf';
import { packPuzzles, unpackPuzzles, type RatedPuzzle } from '../../src/core/puzzles/pack';
import { THEME_IDS, themeInfo } from '../../src/core/puzzles/themes';

const OUT = new URL('../../public/puzzles/', import.meta.url);
/** Puzzles wanted for every theme in every band of 100 points, and for every opening in every band of 400. */
const WANTED = { goal: 2600, motif: 1700, mate: 1500, phase: 1700, endgame: 1700, special: 1500, source: 1200, opening: 500 } as const;
/** Puzzles in one file. */
const SIZE = 1600;
/** Packs for sprints: this many, each with so many puzzles from every band. */
const LADDERS = 12;
const RUNGS = 60;
/** Puzzles of the day: enough for some years. */
const DAILY = 1500;
/** Openings with fewer puzzles than this are left out. */
const OPENING_MIN = 400;

// ---- openings ---------------------------------------------------------------------------------------------

const plain = (name: string): string => name.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
const book = JSON.parse(readFileSync(new URL('../../public/data/openings.json', import.meta.url), 'utf8')) as { names: string[] };
const FAMILIES = new Map(book.names.map((n) => familyOf(n.slice(n.indexOf('|') + 1))).map((n) => [plain(n), n]));
/** Names that Lichess uses in its puzzles only. */
const ALIASES: Record<string, string> = { russiangame: 'petrovsdefense', englundgambitcomplex: 'englundgambit', kingspawn: 'kingspawngame' };
const familyName = (tag: string): string | null => {
  const key = plain(tag);
  return FAMILIES.get(ALIASES[key] ?? key) ?? null;
};

// ---- reading ----------------------------------------------------------------------------------------------

const lines: string[] = [];
for (const file of process.argv.slice(2)) for (const line of readFileSync(file, 'utf8').split('\n')) if (line) lines.push(line);
const n = lines.length;
const rating = new Uint16Array(n);
const score = new Float32Array(n);
const tags: Uint8Array[] = [];
const family: (string | null)[] = [];
const names = new Map<string, string | null>();
const unknown = new Map<string, number>();
lines.forEach((line, i) => {
  const f = line.split('\t');
  rating[i] = Number(f[3]);
  score[i] = Number(f[5]);
  tags.push(Uint8Array.from(f[6].split(','), Number));
  if (f[7] && !names.has(f[7])) names.set(f[7], familyName(f[7]));
  const name = f[7] ? names.get(f[7])! : null;
  if (f[7] && !name) unknown.set(f[7], (unknown.get(f[7]) ?? 0) + 1);
  family.push(name);
});
const perFamily = new Map<string, number>();
for (const name of family) if (name) perFamily.set(name, (perFamily.get(name) ?? 0) + 1);
const openings = [...perFamily].filter(([, count]) => count >= OPENING_MIN).sort((a, b) => b[1] - a[1]).map(([name]) => name);
if (openings.length > 255) throw new Error('Too many openings for one byte');
console.log(`${n} candidates, ${openings.length} openings. Not in the opening book: ${[...unknown].map(([name, c]) => `${name} ${c}`).join(', ') || 'none'}`);

// ---- choosing ---------------------------------------------------------------------------------------------

const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => score[b] - score[a]);
const have = THEME_IDS.map(() => new Uint32Array(BANDS));
const haveOpening = new Map(openings.map((name) => [name, new Uint32Array(BANDS)]));
const wanted = THEME_IDS.map((id) => WANTED[themeInfo(id).group]);
const chosen: number[] = [];
for (const i of order) {
  const band = bandOf(rating[i]);
  const wide = Math.floor(band / 4);
  const ofFamily = family[i] ? haveOpening.get(family[i]!) : undefined;
  let useful = ofFamily !== undefined && ofFamily[wide] < WANTED.opening;
  for (const t of tags[i]) if (have[t][band] < wanted[t]) useful = true;
  if (!useful) continue;
  chosen.push(i);
  for (const t of tags[i]) have[t][band]++;
  if (ofFamily) ofFamily[wide]++;
}
console.log(`${chosen.length} chosen`);

// ---- filing: every puzzle goes under its rarest theme or opening --------------------------------------------

const totals = new Map<string, number>();
const count = (key: string) => totals.set(key, (totals.get(key) ?? 0) + 1);
for (const i of chosen) {
  for (const t of tags[i]) count(THEME_IDS[t]);
  if (family[i] && haveOpening.has(family[i]!)) count(`opening:${family[i]}`);
}
const homes = new Map<string, number[]>();
for (const i of chosen) {
  const keys = [...tags[i]].map((t) => THEME_IDS[t]);
  if (family[i] && haveOpening.has(family[i]!)) keys.push(`opening:${family[i]}`);
  const home = keys.reduce((a, b) => (totals.get(b)! < totals.get(a)! ? b : a));
  const list = homes.get(home);
  if (list) list.push(i);
  else homes.set(home, [i]);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const index: PuzzleIndex = {
  version: 1, total: chosen.length, openings, themes: Object.fromEntries(THEME_IDS.map((id, t) => [id, [...have[t]]])),
  byOpening: openings.map((name) => [...haveOpening.get(name)!.subarray(0, Math.ceil(BANDS / 4))]), files: [], ladders: LADDERS,
};
let bytes = 0;

const toPuzzle = (i: number): RatedPuzzle => {
  const f = lines[i].split('\t');
  return { id: f[0], fen: f[1], moves: f[2].split(' '), rating: rating[i], spread: Number(f[4]), themes: [...tags[i]].map((t) => THEME_IDS[t]), opening: family[i] && haveOpening.has(family[i]!) ? family[i] : null };
};
/** Writes one file and reads it back: what comes out has to be what went in. */
function write(name: string, share: readonly number[]): void {
  const puzzles = share.map(toPuzzle);
  const packed = packPuzzles(puzzles, openings);
  const back = new Map(unpackPuzzles(packed, openings).map((p) => [p.id, p]));
  for (const p of puzzles) {
    const q = back.get(p.id);
    const same = q && q.fen.split(' ').slice(0, 4).join(' ') === p.fen.split(' ').slice(0, 4).join(' ') && q.moves.join() === p.moves.join() && q.rating === p.rating && q.themes.join() === p.themes.join() && q.opening === p.opening;
    if (!same) throw new Error(`Puzzle ${p.id} does not survive packing: ${JSON.stringify(q)}`);
  }
  const file = gzipSync(packed, { level: 9 });
  bytes += file.length;
  writeFileSync(new URL(`${name}.bin`, OUT), file);
}
for (const [home, list] of [...homes].sort((a, b) => b[1].length - a[1].length)) {
  list.sort((a, b) => rating[a] - rating[b]);
  const parts = Math.max(1, Math.round(list.length / SIZE));
  for (let k = 0; k < parts; k++) {
    const share = list.slice(Math.floor((k * list.length) / parts), Math.floor(((k + 1) * list.length) / parts));
    const name = `${home.startsWith('opening:') ? `o${openings.indexOf(home.slice(8))}` : home}-${k}`;
    write(name, share);
    const share100 = new Uint32Array(THEME_IDS.length);
    const byOpening = new Uint32Array(openings.length);
    for (const i of share) {
      for (const t of tags[i]) share100[t]++;
      if (family[i] && haveOpening.has(family[i]!)) byOpening[openings.indexOf(family[i]!)]++;
    }
    const dense = (list100: Uint32Array) => [...list100].flatMap((c, t) => (c / share.length >= 0.02 ? [t, Math.round((100 * c) / share.length)] : []));
    index.files.push({ name, n: share.length, from: rating[share[0]], to: rating[share[share.length - 1]], themes: dense(share100), openings: dense(byOpening) });
  }
}

// ---- sprints and the puzzle of the day ----------------------------------------------------------------------

/** Best first, one band at a time. Sprints leave out long solutions, which take too much of the clock. */
const short = (i: number) => lines[i].split('\t')[2].split(' ').length <= 6;
const rungs = Array.from({ length: BANDS }, (_, band) => chosen.filter((i) => bandOf(rating[i]) === band && short(i)).slice(0, LADDERS * RUNGS));
for (let k = 0; k < LADDERS; k++) write(`ladder-${k}`, rungs.flatMap((list) => list.filter((_, at) => at % LADDERS === k)));

/** From an easy Monday to a hard Sunday. */
const LEVELS: [from: number, to: number][] = [[1000, 1200], [1150, 1350], [1300, 1500], [1450, 1650], [1600, 1800], [1750, 1950], [1900, 2200]];
const PRETTY = new Set(['sacrifice', 'queenSacrifice', 'exchangeSacrifice', 'quietMove', 'interference', 'clearance', 'doubleCheck', 'smotheredMate', 'underPromotion', 'windmill', 'greekGift', 'overloading', 'attraction', 'intermezzo', 'xRayAttack', 'desperado', 'matingNet', 'zugzwang'].map((t) => THEME_IDS.indexOf(t)));
const taken = new Set<number>();
const days: number[] = [];
const byLevel = LEVELS.map(([from, to]) => {
  const fit = chosen.filter((i) => rating[i] >= from && rating[i] < to && [...tags[i]].some((t) => PRETTY.has(t)) && lines[i].split('\t')[2].split(' ').length >= 4).slice(0, 6000);
  // The motifs take turns, so that no week is full of decoys.
  const piles = new Map<number, number[]>();
  for (const i of fit) {
    const motif = [...tags[i]].filter((t) => PRETTY.has(t)).reduce((a, b) => (totals.get(THEME_IDS[b])! < totals.get(THEME_IDS[a])! ? b : a));
    piles.set(motif, [...(piles.get(motif) ?? []), i]);
  }
  const out: number[] = [];
  for (let at = 0; out.length < fit.length; at++) for (const pile of piles.values()) if (pile[at] !== undefined) out.push(pile[at]);
  return out;
});
for (let d = 0; days.length < DAILY; d++) {
  const list = byLevel[d % 7];
  // Another start for every weekday, or the same motif would run through the week.
  let at = Math.floor(d / 7) + (d % 7) * 5;
  while (taken.has(list[at])) at++;
  taken.add(list[at]);
  days.push(list[at]);
}
// Files are sorted by rating, so the order of the days is kept beside them.
write('daily', days);
index.days = days.map((i) => lines[i].slice(0, lines[i].indexOf('\t')));

// ---- a picture for every theme ------------------------------------------------------------------------------

/** Easy positions with few pieces say most. Mates show the mate, everything else the key move. */
const pieces = (i: number) => lines[i].split('\t')[1].split(' ')[0].replace(/[^a-z]/gi, '').length;
index.pictures = Object.fromEntries(THEME_IDS.map((id, t) => {
  let best = -1;
  let least = Infinity;
  let seen = 0;
  for (const i of chosen) {
    if (!tags[i].includes(t) || (rating[i] > 1700 && totals.get(id)! > 3000)) continue;
    if (++seen > 1500) break;
    const cost = Math.abs(pieces(i) - (themeInfo(id).group === 'endgame' ? 6 : 13)) + 2 * lines[i].split('\t')[2].split(' ').length + seen / 150 + Math.max(0, rating[i] - 1200) / 100;
    if (cost < least) [best, least] = [i, cost];
  }
  const f = lines[best].split('\t');
  const l = lineOf(f[1], f[2].split(' '));
  const at = /^mateIn|Mate$|^matingNet$/.test(id) ? l.moves.length : 2;
  return [id, `${toFen(l.positions[at]).split(' ')[0]} ${moveToUci(l.moves[at - 1])} ${l.solver === 0 ? 'w' : 'b'}`];
}));
const text = JSON.stringify(index);
writeFileSync(new URL('index.json', OUT), text);
console.log(`${index.files.length} files and ${LADDERS + 1} packs, ${(bytes / 1e6).toFixed(1)} MB, ${(bytes / chosen.length).toFixed(1)} bytes a puzzle. Index ${(text.length / 1000).toFixed(0)} kB, ${(gzipSync(text).length / 1000).toFixed(0)} kB packed. ${readdirSync(OUT).length} entries in the folder.`);
console.log(`Band width ${BAND}. Fewest: ${[...totals].sort((a, b) => a[1] - b[1]).slice(0, 14).map(([k, c]) => `${k} ${c}`).join(', ')}`);
