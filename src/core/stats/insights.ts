/** Everything the dashboard shows, worked out from games and their digests. */
import { AREA_MIN_MOVES, USUAL, USUAL_BY_MAN, USUAL_BY_STAGE } from '@/config/training';
import type { SkillArea } from '../review/types';
import type { Theme } from '../coach/ideas';
import { TACTICS } from '../coach/themes';
import { outcomeFor } from '../import/online';
import type { OpeningBook } from '../openings/book';
import type { ColorChar, GameRecord, SpeedClass } from '../types';
import { MEN, STAGE_NAMES, type Man, type SideDigest, type TrapNote } from './digest';
import { familyOf, openingOf, type Outcome, type Tally } from './explorer';

export interface InsightFilter {
  speed: SpeedClass | 'any';
  color: ColorChar | 'any';
  /** Only the last so many days. */
  days: number | null;
}

/** A game with a known side, seen from that side. */
export interface MyGame {
  game: GameRecord;
  side: ColorChar;
  outcome: Outcome;
  /** Null until the game is reviewed. */
  mine: SideDigest | null;
  theirs: SideDigest | null;
}

const DAY = 86_400_000;
const flip = (c: ColorChar): ColorChar => (c === 'w' ? 'b' : 'w');

export function myGames(games: readonly GameRecord[], f: InsightFilter, now: number): MyGame[] {
  const out: MyGame[] = [];
  for (const game of games) {
    const side = game.userColor;
    if (!side || (f.color !== 'any' && side !== f.color) || (f.speed !== 'any' && game.timeControl.speed !== f.speed)) continue;
    if (f.days !== null && game.playedAt < now - f.days * DAY) continue;
    const digest = game.review.state === 'done' ? game.review.digest : undefined;
    out.push({ game, side, outcome: outcomeFor(game, side), mine: digest?.sides[side] ?? null, theirs: digest?.sides[flip(side)] ?? null });
  }
  return out.sort((a, b) => a.game.playedAt - b.game.playedAt);
}

type Reviewed = MyGame & { mine: SideDigest; theirs: SideDigest };
export const reviewedOf = (list: readonly MyGame[]): Reviewed[] => list.filter((g): g is Reviewed => g.mine !== null);

const mean = (v: readonly number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function tally(list: readonly MyGame[]): Tally {
  const t: Tally = { games: 0, win: 0, draw: 0, loss: 0 };
  for (const g of list) {
    t.games++;
    if (g.outcome !== 'unknown') t[g.outcome]++;
  }
  return t;
}

// ---- headline numbers -------------------------------------------------------------------------------

export interface Headline {
  results: Tally;
  reviewed: number;
  accuracy: number | null;
  /** Change against the games before, comparing the newer half with the older one. */
  trend: number | null;
  blundersPer100: number | null;
}

/** Fewer reviewed games than this say nothing about a trend. */
const TREND_MIN = 10;

export function headline(list: readonly MyGame[]): Headline {
  const reviewed = reviewedOf(list);
  const acc = reviewed.map((g) => g.mine.accuracy);
  const half = Math.floor(acc.length / 2);
  const moves = reviewed.reduce((s, g) => s + g.mine.moves, 0);
  return {
    results: tally(list), reviewed: reviewed.length, accuracy: mean(acc),
    trend: acc.length >= TREND_MIN ? mean(acc.slice(-half))! - mean(acc.slice(0, half))! : null,
    blundersPer100: moves ? (reviewed.reduce((s, g) => s + (g.mine.counts.blunder ?? 0), 0) / moves) * 100 : null,
  };
}

// ---- accuracy over time -------------------------------------------------------------------------------

export type Span = 'day' | 'week' | 'month' | 'year';

export interface TrendPoint {
  /** Start of the period, and the middle of its games, in milliseconds. */
  from: number;
  at: number;
  accuracy: number;
  games: number;
  low: number;
  high: number;
}

export interface Trend {
  span: Span;
  points: TrendPoint[];
  dots: { at: number; accuracy: number; game: GameRecord }[];
  mean: number | null;
}

export function spanStart(at: number, span: Span): number {
  const d = new Date(at);
  if (span === 'year') return new Date(d.getFullYear(), 0, 1).getTime();
  if (span === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  // Weeks start on Monday.
  const back = span === 'week' ? (d.getDay() + 6) % 7 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
}

/** The line switches to longer periods when it has more points than this, or when they would crowd together. */
const MAX_POINTS = 26;
const MAX_PERIODS = 60;
const SPAN_DAYS: Record<Span, number> = { day: 1, week: 7, month: 30.4, year: 365 };

export function accuracyTrend(list: readonly MyGame[]): Trend {
  const dots = reviewedOf(list).map((g) => ({ at: g.game.playedAt, accuracy: g.mine.accuracy, game: g.game }));
  if (!dots.length) return { span: 'day', points: [], dots, mean: null };
  const group = (span: Span) => {
    const by = new Map<number, typeof dots>();
    for (const d of dots) {
      const from = spanStart(d.at, span);
      const g = by.get(from);
      if (g) g.push(d);
      else by.set(from, [d]);
    }
    return by;
  };
  const days = (dots.at(-1)!.at - dots[0].at) / 86_400_000;
  let span: Span = 'day';
  let groups = group(span);
  for (const next of ['week', 'month', 'year'] as const) {
    if (groups.size <= MAX_POINTS && days / SPAN_DAYS[span] <= MAX_PERIODS) break;
    span = next;
    groups = group(span);
  }
  const points = [...groups].map(([from, g]) => {
    const values = g.map((d) => d.accuracy);
    return { from, at: mean(g.map((d) => d.at))!, accuracy: mean(values)!, games: g.length, low: Math.min(...values), high: Math.max(...values) };
  });
  return { span, points, dots, mean: mean(dots.map((d) => d.accuracy)) };
}

// ---- openings -------------------------------------------------------------------------------------------

export interface OpeningRow extends Tally {
  name: string;
  accuracy: number | null;
  reviewed: number;
  /** A recent game, to open the explorer on. */
  example: GameRecord;
}

export function openingRows(list: readonly MyGame[], book: OpeningBook): OpeningRow[] {
  const by = new Map<string, MyGame[]>();
  for (const g of list) {
    const name = openingOf(g.game, book)?.name;
    const family = name ? familyOf(name) : 'Other starts';
    const have = by.get(family);
    if (have) have.push(g);
    else by.set(family, [g]);
  }
  return [...by].map(([name, games]) => {
    const reviewed = reviewedOf(games);
    return { name, ...tally(games), accuracy: mean(reviewed.map((g) => g.mine.accuracy)), reviewed: reviewed.length, example: games.at(-1)!.game };
  }).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}

// ---- phases ---------------------------------------------------------------------------------------------

export interface AreaRow {
  area: SkillArea;
  accuracy: number;
  /** What players with this overall accuracy usually reach here. */
  usual: number;
  moves: number;
  /** False while there are too few moves to say anything. */
  enough: boolean;
}

export function areaRows(list: readonly MyGame[]): AreaRow[] {
  const reviewed = reviewedOf(list);
  const overall = mean(reviewed.map((g) => g.mine.accuracy));
  if (overall === null) return [];
  return (Object.keys(USUAL) as SkillArea[]).flatMap((area) => {
    let sum = 0;
    let moves = 0;
    for (const g of reviewed) {
      const a = g.mine.areas[area];
      if (!a) continue;
      sum += a[0] * a[1];
      moves += a[1];
    }
    const u = USUAL[area];
    return moves ? [{ area, accuracy: sum / moves, usual: Math.min(100, Math.max(0, u.at + u.slope * (overall - u.from))), moves, enough: moves >= AREA_MIN_MOVES }] : [];
  });
}

const PHASES: readonly SkillArea[] = ['opening', 'middlegame', 'endgame'];

/** The phase furthest below what is usual, or the one with the smallest lead when all are above. */
export function weakestPhase(rows: readonly AreaRow[]): AreaRow | null {
  const phases = rows.filter((r) => PHASES.includes(r.area) && r.enough);
  return phases.length < 2 ? null : phases.reduce((a, b) => (b.accuracy - b.usual < a.accuracy - a.usual ? b : a));
}

// ---- errors by piece and by part of the game -----------------------------------------------------------------

export interface ErrorRow<K> {
  key: K;
  moves: number;
  errors: number;
  /** Serious errors in 100 moves, and how many there would be if the reader's errors were spread like everybody's. */
  per100: number;
  usual: number;
  enough: boolean;
}

/** Where the reader's serious errors happen. Only what they played is listed. */
export function errorRows(list: readonly MyGame[]): { all: number | null; men: ErrorRow<Man>[]; stages: ErrorRow<(typeof STAGE_NAMES)[number]>[] } {
  const reviewed = reviewedOf(list);
  type Cell = readonly [moves: number, errors: number];
  const sum = (cells: readonly (Cell | undefined)[]): Cell => cells.reduce<Cell>(([a, b], c) => [a + (c?.[0] ?? 0), b + (c?.[1] ?? 0)], [0, 0]);
  const men = MEN.map((man) => sum(reviewed.map((g) => g.mine.men[man])));
  const stages = STAGE_NAMES.map((_, i) => sum(reviewed.map((g) => g.mine.stages[i])));
  const [moves, errors] = sum(stages);
  if (!moves) return { all: null, men: [], stages: [] };
  const rows = <K>(keys: readonly K[], cells: readonly Cell[], factors: readonly number[]): ErrorRow<K>[] => {
    // Scaled so that the usual numbers add up to the reader's own errors: a game full of queen moves has more of them for everybody.
    const spread = cells.reduce((s, [n], i) => s + n * factors[i], 0);
    return keys.map((key, i) => ({ key, moves: cells[i][0], errors: cells[i][1], per100: (100 * cells[i][1]) / Math.max(1, cells[i][0]), usual: (100 * errors * factors[i]) / spread, enough: cells[i][0] >= AREA_MIN_MOVES }))
      .filter((r) => r.moves > 0);
  };
  return { all: (100 * errors) / moves, men: rows(MEN, men, MEN.map((m) => USUAL_BY_MAN[m])), stages: rows(STAGE_NAMES, stages, USUAL_BY_STAGE) };
}

// ---- blunders ---------------------------------------------------------------------------------------------

export interface BlunderRow {
  speed: SpeedClass;
  games: number;
  moves: number;
  blunders: number;
  per100: number;
  /** Share of all errors that were made short of time. */
  rushed: number | null;
}

const SPEED_ORDER: readonly SpeedClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'];

export function blunderRows(list: readonly MyGame[]): BlunderRow[] {
  const reviewed = reviewedOf(list);
  return SPEED_ORDER.flatMap((speed) => {
    const games = reviewed.filter((g) => g.game.timeControl.speed === speed);
    const moves = games.reduce((s, g) => s + g.mine.moves, 0);
    if (!moves) return [];
    const blunders = games.reduce((s, g) => s + (g.mine.counts.blunder ?? 0), 0);
    const errors = games.reduce((s, g) => s + (['inaccuracy', 'miss', 'mistake', 'blunder'] as const).reduce((n, l) => n + (g.mine.counts[l] ?? 0), 0), 0);
    const rushed = games.reduce((s, g) => s + g.mine.rushed, 0);
    const timed = games.some((g) => g.game.moves.some((m) => m.clock !== undefined));
    return [{ speed, games: games.length, moves, blunders, per100: (blunders / moves) * 100, rushed: timed && errors ? rushed / errors : null }];
  });
}

// ---- tactics ----------------------------------------------------------------------------------------------

export interface TacticRow {
  theme: Theme;
  /** Your own chance that you overlooked. */
  missed: number;
  /** The opponent's chance that you allowed. */
  allowed: number;
}

export function tacticRows(list: readonly MyGame[]): TacticRow[] {
  const reviewed = reviewedOf(list);
  const sum = (pick: (d: SideDigest) => number | undefined) => reviewed.reduce((s, g) => s + (pick(g.mine) ?? 0), 0);
  return TACTICS.map((theme) => ({
    theme, missed: sum((d) => d.missed[theme]),
    // A mate you walk into is filed under its own name.
    allowed: sum((d) => (theme === 'missedMate' ? d.allowed.allowedMate : d.allowed[theme])),
  })).filter((r) => r.missed + r.allowed > 0).sort((a, b) => b.missed + b.allowed - (a.missed + a.allowed) || b.missed - a.missed);
}

// ---- traps --------------------------------------------------------------------------------------------------

export interface TrapSide {
  set: number;
  sprung: number;
  /** The game ended before an answer. */
  open: number;
}

export interface TrapStats {
  mine: TrapSide;
  theirs: TrapSide;
  latest: { game: GameRecord; trap: TrapNote; by: 'me' | 'them' }[];
}

export function trapStats(list: readonly MyGame[]): TrapStats {
  const reviewed = reviewedOf(list);
  const side = (traps: readonly TrapNote[]): TrapSide => ({ set: traps.length, sprung: traps.filter((t) => t.sprung).length, open: traps.filter((t) => t.sprung === null).length });
  return {
    mine: side(reviewed.flatMap((g) => g.mine.traps)),
    theirs: side(reviewed.flatMap((g) => g.theirs.traps)),
    latest: reviewed.toReversed().flatMap((g) => [
      ...g.mine.traps.map((trap) => ({ game: g.game, trap, by: 'me' as const })),
      ...g.theirs.traps.map((trap) => ({ game: g.game, trap, by: 'them' as const })),
    ]),
  };
}

// ---- who is the reader? -----------------------------------------------------------------------------------

/** Names that turn up most in games without a known side, for "which one is you?". */
export function likelyNames(games: readonly GameRecord[], max = 4): { name: string; games: number }[] {
  const by = new Map<string, number>();
  for (const g of games) if (!g.userColor && g.source !== 'sample') for (const p of [g.white, g.black]) if (p.name && p.name !== '?') by.set(p.name, (by.get(p.name) ?? 0) + 1);
  const names = [...by].map(([name, n]) => ({ name, games: n })).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
  // Once somebody turns up again and again, players seen a single time are opponents.
  return names.filter((n) => names[0].games < 3 || n.games > 1).slice(0, max);
}
