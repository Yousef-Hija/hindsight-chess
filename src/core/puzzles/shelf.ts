/** Finds puzzles by theme, opening and rating in the files that scripts/puzzles made. */
import { unpackPuzzles, type RatedPuzzle } from './pack';
import { THEME_IDS } from './themes';

/** Ratings are counted in bands of 100 points, from 400 up. */
export const BAND = 100;
export const LOWEST = 400;
export const BANDS = 28;
export const HIGHEST = LOWEST + BAND * BANDS;
export const bandOf = (rating: number): number => Math.max(0, Math.min(BANDS - 1, Math.floor((rating - LOWEST) / BAND)));

export interface PuzzleFile {
  name: string;
  n: number;
  /** Lowest and highest rating in it. */
  from: number;
  to: number;
  /** Pairs of theme number and share in percent, for every theme with a share worth knowing. */
  themes: number[];
  /** The same for openings. */
  openings: number[];
}

export interface PuzzleIndex {
  version: number;
  total: number;
  openings: string[];
  /** Number of puzzles per theme and band. */
  themes: Record<string, number[]>;
  /** Number of puzzles per opening, in bands four times as wide. */
  byOpening: number[][];
  files: PuzzleFile[];
  /** How many packs there are with puzzles from easy to hard. */
  ladders: number;
  /** Ids of the puzzles of the day, one after the other. */
  days?: string[];
  /** A picture for every theme: pieces, last move, and the side at the bottom. */
  pictures?: Record<string, string>;
}

export interface PuzzleQuery {
  /** Any of these will do. Empty for everything. */
  themes?: readonly string[];
  opening?: string;
  from: number;
  to: number;
}

export const fits = (q: PuzzleQuery, p: RatedPuzzle): boolean =>
  p.rating >= q.from && p.rating <= q.to && (!q.opening || p.opening === q.opening) && (!q.themes?.length || q.themes.some((t) => p.themes.includes(t)));

/** How many puzzles a rating range holds, from counts per band. A band that is partly inside counts in part. */
export function countIn(perBand: readonly number[], from: number, to: number, width = BAND): number {
  let sum = 0;
  perBand.forEach((n, b) => {
    const low = LOWEST + b * width;
    sum += n * Math.max(0, Math.min(to + 1, low + width) - Math.max(from, low)) / width;
  });
  return Math.round(sum);
}

const shareIn = (pairs: readonly number[], wanted: readonly number[]): number => {
  let sum = 0;
  for (let i = 0; i < pairs.length; i += 2) if (wanted.includes(pairs[i])) sum += pairs[i + 1];
  return Math.min(1, sum / 100);
};

/** The files worth opening for a query, with the number of puzzles to expect in each. */
export function candidates(index: PuzzleIndex, q: PuzzleQuery): { file: PuzzleFile; expect: number; share: number }[] {
  const themes = (q.themes ?? []).map((t) => THEME_IDS.indexOf(t));
  const opening = q.opening ? index.openings.indexOf(q.opening) : -1;
  return index.files.flatMap((file) => {
    const overlap = Math.min(q.to, file.to) - Math.max(q.from, file.from) + 1;
    if (overlap <= 0) return [];
    const share = (themes.length ? shareIn(file.themes, themes) : 1) * (opening >= 0 ? shareIn(file.openings, [opening]) : 1);
    const expect = (file.n * share * overlap) / (file.to - file.from + 1);
    return share > 0 ? [{ file, expect, share }] : [];
  });
}

export function shuffle<T>(list: T[], random: () => number = Math.random): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Reads a file of the puzzle folder: unpacked bytes, or the text of the index. */
export interface PuzzleSource {
  bytes(name: string): Promise<Uint8Array>;
  index(): Promise<PuzzleIndex>;
}

/** Files read for one request. More would only help queries that hardly anything fits. */
const MOST_FILES = 6;
/** Unpacked files that stay in memory. */
const KEPT = 10;

export class PuzzleShelf {
  private contents: Promise<PuzzleIndex> | null = null;
  private readonly open = new Map<string, Promise<RatedPuzzle[]>>();

  constructor(private readonly source: PuzzleSource) {}

  index(): Promise<PuzzleIndex> {
    this.contents ??= this.source.index();
    this.contents.catch(() => (this.contents = null));
    return this.contents;
  }

  async read(name: string): Promise<RatedPuzzle[]> {
    const { openings } = await this.index();
    let file = this.open.get(name);
    if (file) this.open.delete(name);
    else {
      file = this.source.bytes(name).then((b) => unpackPuzzles(b, openings));
      file.catch(() => this.open.delete(name));
    }
    // Last used, last to go.
    this.open.set(name, file);
    if (this.open.size > KEPT) this.open.delete(this.open.keys().next().value!);
    return file;
  }

  /**
   * Puzzles that fit, in random order. `skip` holds the ones that were solved before: they only come back when nothing else
   * is left. Fewer than asked for means there are no more. `spread` takes them from several files, for more variety.
   */
  async draw(q: PuzzleQuery, count: number, skip: ReadonlySet<string> = new Set(), { spread = 1, random = Math.random }: { spread?: number; random?: () => number } = {}): Promise<RatedPuzzle[]> {
    const index = await this.index();
    const from = candidates(index, q);
    const fresh: RatedPuzzle[] = [];
    const known: RatedPuzzle[] = [];
    const have = new Set<string>();
    for (let opened = 0; from.length && (fresh.length < count || opened < spread) && opened < Math.max(MOST_FILES, spread); opened++) {
      // Files full of the theme come first, but not always the same ones.
      const weight = from.map((c) => c.expect * c.share);
      let at = random() * weight.reduce((a, b) => a + b, 0);
      let pick = weight.findIndex((w) => (at -= w) <= 0);
      if (pick < 0) pick = weight.length - 1;
      const [{ file }] = from.splice(pick, 1);
      const found = shuffle((await this.read(file.name)).filter((p) => fits(q, p) && !have.has(p.id)), random);
      const share = Math.max(1, Math.ceil(count / spread));
      for (const p of found) {
        (skip.has(p.id) ? known : fresh).push(p);
        have.add(p.id);
        if (spread > 1 && fresh.length % share === 0 && !skip.has(p.id) && from.length) break;
      }
    }
    return shuffle(fresh.length >= count ? fresh.slice(0, count) : [...fresh, ...known].slice(0, count), random);
  }
}
