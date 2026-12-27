/**
 * First step of the puzzle files: reads the Lichess puzzle database as CSV, drops the weak ones and adds our own tags.
 * It takes a share of the lines, so that several can run side by side:
 *
 *   zstd -dc lichess_db_puzzle.csv.zst | npx tsx scripts/puzzles/tag.ts 0/4 > part-0.tsv
 */
import { createInterface } from 'node:readline';
import { findTags, lineOf } from '../../src/core/puzzles/detect';
import { THEME_IDS } from '../../src/core/puzzles/themes';

const [part, parts] = (process.argv[2] ?? '0/1').split('/').map(Number);
const known = new Map(THEME_IDS.map((id, i) => [id, i]));
/** Themes with few puzzles. There the bar is lower, and new puzzles with few attempts count as well. */
const RARE = new Set([
  'equality', 'underPromotion', 'castling', 'enPassant', 'balestraMate', 'vukovicMate', 'superGM', 'doubleBishopMate', 'bodenMate', 'dovetailMate', 'killBoxMate',
  'blindSwineMate', 'morphysMate', 'anastasiaMate', 'arabianMate', 'triangleMate', 'swallowstailMate', 'hookMate', 'cornerMate', 'collinearMove', 'mateIn5',
]);

/** Level at the end, but not by perpetual check: Stockfish at depth 18 sees more in these. */
const NOT_PERPETUAL = new Set(['SpaDg', 'updOC', 'frLvD', 'o6OeT', 'V4oe3', 'BCTRk', 'fBXzs', 'Ms72R', 'gpZm3', '31ohX', '52Opv', 'KbQZv', 'OUrrK', 'epLBk', 'Kzv8C', 'VsbgV']);

async function main(): Promise<void> {
  let n = 0;
  let out: string[] = [];
  const flush = async () => {
    if (!process.stdout.write(out.join(''))) await new Promise((ok) => process.stdout.once('drain', ok));
    out = [];
  };
  for await (const line of createInterface({ input: process.stdin })) {
    if (n++ === 0 || n % parts !== part) continue;
    const [id, fen, moves, rating, spread, popularity, plays, themes, , openings] = line.split(',');
    const [liked, played, unsure] = [Number(popularity), Number(plays), Number(spread)];
    const given = new Set(themes.split(' '));
    const rare = [...given].some((t) => RARE.has(t));
    if (rare ? liked < 50 || played < 20 || unsure > 130 : liked < 85 || played < 300 || unsure > 95) continue;
    const solution = moves.split(' ');
    if (solution.length > 31) continue;
    const found = findTags(lineOf(fen, solution), given).filter((t) => t !== 'perpetual' || !NOT_PERPETUAL.has(id));
    const tags = [...given, ...found].flatMap((t) => known.get(t) ?? []);
    if (!tags.length) continue;
    // Well liked, often tried, and rated with certainty.
    const score = liked + 6 * Math.log10(played) - unsure / 5;
    out.push(`${id}\t${fen}\t${moves}\t${rating}\t${Math.round(unsure / 5) * 5}\t${score.toFixed(1)}\t${tags.sort((a, b) => a - b).join(',')}\t${(openings ?? '').split(' ')[0]}\n`);
    if (out.length > 5000) await flush();
  }
  await flush();
}

void main();
