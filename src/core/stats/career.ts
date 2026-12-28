/** Statistics over all games of the reader, worked out from their short accounts. */
import { performance } from '../puzzles/rating';
import type { ColorChar, SpeedClass } from '../types';
import type { Brief, EndgameKind, Ending, Origin } from './brief';
import { familyOf, type Tally } from './explorer';
import { spanStart } from './insights';

export interface CareerFilter {
  speed: SpeedClass | 'any';
  color: ColorChar | 'any';
  /** Only the last so many days. */
  days: number | null;
  /** `people` leaves out games against the engine. */
  from: Origin | 'people' | 'any';
}

const DAY = 86_400_000;
const MINUTE = 60_000;

export const comesFrom = (origin: Origin, wanted: CareerFilter['from']): boolean => wanted === 'any' || (wanted === 'people' ? origin !== 'here' : origin === wanted);

/** Games that match, oldest first, as they come. */
export const pickGames = (list: readonly Brief[], f: CareerFilter, now: number): Brief[] => list.filter((b) =>
  (f.speed === 'any' || b.speed === f.speed) && (f.color === 'any' || b.side === f.color) && comesFrom(b.from, f.from) && (f.days === null || b.at >= now - f.days * DAY));

export const pointsOf = (b: Pick<Brief, 'outcome'>): number => (b.outcome === 'win' ? 1 : b.outcome === 'draw' ? 0.5 : 0);

/** The share of points that Elo's formula promises. */
export const expectedShare = (own: number, other: number): number => 1 / (1 + 10 ** ((other - own) / 400));

export interface Score extends Tally {
  /** Points per game. */
  share: number;
  /** The same over the games with both ratings, and what the ratings promised there. Null without such games. */
  got: number | null;
  expected: number | null;
}

export function scoreFor(list: readonly Brief[]): Score {
  const s: Score = { games: list.length, win: 0, draw: 0, loss: 0, share: 0, got: null, expected: null };
  let [rated, got, expected] = [0, 0, 0];
  for (const b of list) {
    s[b.outcome]++;
    if (b.mine === null || b.theirs === null) continue;
    rated++;
    got += pointsOf(b);
    expected += expectedShare(b.mine, b.theirs);
  }
  if (list.length) s.share = (s.win + s.draw / 2) / list.length;
  if (rated) Object.assign(s, { got: got / rated, expected: expected / rated });
  return s;
}

/** How much better than the ratings promised, in points per game. Against an even score when nobody has a rating. */
export const edgeOf = (s: Score): number => (s.got !== null && s.expected !== null ? s.got - s.expected : s.share - 0.5);

/** Results of single games spread this much around their average. */
const SPREAD = 0.47;
/** How many times bigger a difference is than what chance does to that many games. From 2 on it is hardly chance. */
export const weightOf = (difference: number, games: number): number => (games ? Math.abs(difference) / (SPREAD / Math.sqrt(games)) : 0);
/** The same for the difference between two groups of games, which both have their share of chance. */
export const weightBetween = (a: Score, b: Score): number => (a.games && b.games ? Math.abs(a.share - b.share) / (SPREAD * Math.sqrt(1 / a.games + 1 / b.games)) : 0);

/** Items that belong together, in the order in which their keys first appear. Items with the key null are left out. */
function groupsOf<T, K>(list: readonly T[], keyOf: (x: T) => K | null): Map<K, T[]> {
  const by = new Map<K, T[]>();
  for (const x of list) {
    const key = keyOf(x);
    if (key === null) continue;
    const have = by.get(key);
    if (have) have.push(x);
    else by.set(key, [x]);
  }
  return by;
}

export interface Row<K extends string = string> extends Score {
  key: K;
}

/** Scores of games that belong together. Games with the key null are left out. */
export function rowsBy<K extends string>(list: readonly Brief[], keyOf: (b: Brief) => K | null, order?: readonly K[]): Row<K>[] {
  const rows = [...groupsOf(list, keyOf)].map(([key, games]) => ({ key, ...scoreFor(games) }));
  return order ? rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : rows.sort((a, b) => b.games - a.games || (a.key < b.key ? -1 : 1));
}

const mean = (v: readonly number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

// ---- ratings ------------------------------------------------------------------------------------------------

export const SPEED_ORDER: readonly SpeedClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'];

export interface RatingPoint { at: number; value: number }

export interface RatingLine {
  id: string;
  from: Origin;
  speed: SpeedClass;
  /** The rating after every game. */
  all: RatingPoint[];
  /** The last rating of a day, or of a week when there are very many days. */
  points: RatingPoint[];
  games: number;
  now: number;
  best: RatingPoint;
  low: RatingPoint;
}

const MANY_POINTS = 240;

/** The last point of each day or week. */
export const thinned = (points: readonly RatingPoint[], span: 'day' | 'week'): RatingPoint[] =>
  points.filter((p, i) => i === points.length - 1 || spanStart(points[i + 1].at, span) !== spanStart(p.at, span));

/** One line for every site and speed: ratings of different sites have nothing to do with each other. */
export function ratingLines(list: readonly Brief[]): RatingLine[] {
  return [...groupsOf(list, (b) => (b.mine === null || !b.rated || b.from === 'here' ? null : `${b.from}-${b.speed}`))].map(([id, games]) => {
    const all = games.map((b) => ({ at: b.at, value: b.mine! }));
    const days = thinned(all, 'day');
    const by = (better: (a: number, b: number) => boolean) => all.reduce((x, p) => (better(p.value, x.value) ? p : x));
    return { id, from: games[0].from, speed: games[0].speed, all, points: days.length > MANY_POINTS ? thinned(all, 'week') : days, games: games.length, now: all.at(-1)!.value, best: by((a, b) => a > b), low: by((a, b) => a < b) };
  }).sort((a, b) => b.games - a.games);
}

/** The rating at some moment in the past, or the first one known after it. */
export const ratingAt = (line: Pick<RatingLine, 'all'>, at: number): number => (line.all.findLast((p) => p.at <= at) ?? line.all[0]).value;

export interface MonthRow extends Score {
  /** Start of the month. */
  from: number;
  /** Rating gained in games of the main site and speed, or null. */
  change: number | null;
}

/** Every month with games, oldest first. The rating change follows one line. */
export function monthRows(list: readonly Brief[], line: RatingLine | null): MonthRow[] {
  let before: number | null = null;
  return [...groupsOf(list, (b) => spanStart(b.at, 'month'))].sort((a, b) => a[0] - b[0]).map(([from, games]) => {
    const mine = line ? games.filter((b) => b.mine !== null && b.rated && `${b.from}-${b.speed}` === line.id) : [];
    const start = before ?? mine[0]?.mine ?? null;
    const end = mine.at(-1)?.mine ?? null;
    before = end ?? before;
    return { from, ...scoreFor(games), change: end !== null && start !== null ? end - start : null };
  });
}

/** The rating at which this score against these opponents would be usual. */
export function performanceIn(list: readonly Brief[]): number | null {
  const rated = list.filter((b) => b.theirs !== null);
  return rated.length ? performance(rated.map((b) => ({ rating: b.theirs!, score: pointsOf(b) })), mean(rated.map((b) => b.theirs!))!) : null;
}

export interface Notable {
  brief: Brief;
  /** The opponent's rating minus one's own. */
  gap: number;
}

/** Wins against the highest ratings, or losses against players rated furthest below. */
export function notable(list: readonly Brief[], outcome: 'win' | 'loss', max = 5): Notable[] {
  const all = list.filter((b) => b.outcome === outcome && b.theirs !== null && b.mine !== null && b.from !== 'here').map((brief) => ({ brief, gap: brief.theirs! - brief.mine! }));
  return (outcome === 'win' ? all.sort((a, b) => b.brief.theirs! - a.brief.theirs! || b.brief.at - a.brief.at) : all.filter((x) => x.gap < 0).sort((a, b) => a.gap - b.gap || b.brief.at - a.brief.at)).slice(0, max);
}

// ---- opponents ------------------------------------------------------------------------------------------------

export const GAPS = ['much weaker', 'weaker', 'equal', 'stronger', 'much stronger'] as const;
export type Gap = (typeof GAPS)[number];
/** Rating differences between the groups. */
const GAP_LIMITS = [-150, -50, 50, 150] as const;

export function gapOf(b: Brief): Gap | null {
  if (b.mine === null || b.theirs === null) return null;
  const gap = b.theirs - b.mine;
  return GAPS[GAP_LIMITS.filter((limit) => gap > limit).length];
}

export interface Rival extends Score {
  name: string;
  last: number;
}

/** The people played most. */
export function rivals(list: readonly Brief[], max = 8, least = 3): Rival[] {
  return [...groupsOf(list, (b) => (b.from === 'here' ? null : `${b.from} ${b.opponent.toLowerCase()}`)).values()].filter((g) => g.length >= least).map((g) => ({ name: g.at(-1)!.opponent, last: g.at(-1)!.at, ...scoreFor(g) }))
    .sort((a, b) => b.games - a.games || b.last - a.last).slice(0, max);
}

// ---- how games go ------------------------------------------------------------------------------------------------

export const LENGTHS = ['1 to 15', '16 to 25', '26 to 35', '36 to 50', '51 and more'] as const;
export const lengthOf = (b: Brief): (typeof LENGTHS)[number] => LENGTHS[[15, 25, 35, 50].filter((n) => b.moves > n).length];

/** How games ended, for one outcome, most often first. */
export function endingRows(list: readonly Brief[], outcome: Brief['outcome']): { end: Ending; n: number }[] {
  const by = new Map<Ending, number>();
  for (const b of list) if (b.outcome === outcome) by.set(b.end, (by.get(b.end) ?? 0) + 1);
  return [...by].map(([end, n]) => ({ end, n })).sort((a, b) => b.n - a.n);
}

/** A lead or a deficit of this many pawns counts as decisive. */
export const DECISIVE = 3;

export const leadRows = (list: readonly Brief[]): { ahead: Score; behind: Score } => ({
  ahead: scoreFor(list.filter((b) => b.lead >= DECISIVE)), behind: scoreFor(list.filter((b) => b.behind >= DECISIVE)),
});

/** Games shorter than this say nothing about castling or queens. */
const SETTLED = 10;
/** Castling up to this move counts as early, and so do queens that leave by the second number. */
export const SOON = 10;
export const EARLY_QUEENS = 20;

export const CASTLES = ['soon', 'later', 'never'] as const;
export const castleOf = (b: Brief): (typeof CASTLES)[number] | null => (b.moves < SETTLED ? null : !b.castled ? 'never' : b.castledAt <= SOON ? 'soon' : 'later');
export const WINGS = ['k', 'q'] as const;
export const wingOf = (b: Brief): 'k' | 'q' | null => (b.moves < SETTLED || !b.castled ? null : b.castled);
export const QUEENS = ['early', 'later', 'stayed'] as const;
export const queensOf = (b: Brief): (typeof QUEENS)[number] | null => (b.moves < SETTLED ? null : !b.queensOff ? 'stayed' : b.queensOff <= EARLY_QUEENS ? 'early' : 'later');

export const ENDGAMES: readonly EndgameKind[] = ['pawn', 'rook', 'minor', 'queen', 'mixed'];
export const endgameRows = (list: readonly Brief[]): Row<EndgameKind>[] => rowsBy(list, (b) => b.endgame || null, ENDGAMES);

// ---- openings ------------------------------------------------------------------------------------------------------

export const NO_NAME = 'Other starts';
export const familyIn = (b: Pick<Brief, 'opening'>): string => (b.opening ? familyOf(b.opening) : NO_NAME);

/** Opening families with one colour. */
export const openingLines = (list: readonly Brief[], side: ColorChar): Row[] => rowsBy(list, (b) => (b.side === side ? familyIn(b) : null));

/** White's first moves, or Black's answers to them: "e4", "e4 c5". */
export const firstMoves = (list: readonly Brief[], side: ColorChar): Row[] => rowsBy(list, (b) => (b.side !== side || !b.start ? null : side === 'w' ? b.start.split(' ')[0] : b.start.includes(' ') ? b.start : null));

// ---- when --------------------------------------------------------------------------------------------------------------

export interface HourCell {
  /** 0 is Monday. */
  day: number;
  hour: number;
  games: number;
  points: number;
}

/** Games for every hour of the week. Games by correspondence take days, so they don't count. */
export function hourCells(list: readonly Brief[]): HourCell[] {
  const cells = Array.from({ length: 7 * 24 }, (_, i): HourCell => ({ day: Math.floor(i / 24), hour: i % 24, games: 0, points: 0 }));
  for (const b of list) {
    if (b.speed === 'correspondence') continue;
    const d = new Date(b.at);
    const cell = cells[((d.getDay() + 6) % 7) * 24 + d.getHours()];
    cell.games++;
    cell.points += pointsOf(b);
  }
  return cells;
}

export const DAYTIMES = ['night', 'morning', 'afternoon', 'evening'] as const;
export const daytimeOf = (b: Brief): (typeof DAYTIMES)[number] | null => (b.speed === 'correspondence' ? null : DAYTIMES[Math.floor(new Date(b.at).getHours() / 6)]);
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const weekdayOf = (b: Brief): (typeof WEEKDAYS)[number] | null => (b.speed === 'correspondence' ? null : WEEKDAYS[(new Date(b.at).getDay() + 6) % 7]);

export interface PlayDay {
  /** Midnight at the start of the day. */
  from: number;
  games: number;
  points: number;
}

/** Every day of the last weeks, from a Monday on, up to today. */
export function playDays(list: readonly Brief[], now: number, weeks: number): PlayDay[] {
  const today = new Date(now);
  const monday = new Date(spanStart(now, 'week'));
  const days: PlayDay[] = [];
  const first = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * (weeks - 1));
  for (let i = 0; ; i++) {
    const at = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    if (at > today) break;
    days.push({ from: at.getTime(), games: 0, points: 0 });
  }
  const by = new Map(days.map((d) => [d.from, d]));
  for (const b of list) {
    const day = by.get(spanStart(b.at, 'day'));
    if (!day) continue;
    day.games++;
    day.points += pointsOf(b);
  }
  return days;
}

/** Games that follow each other within this time belong to one session. */
const SESSION_GAP = 60 * MINUTE;

/** Games played in one go. The list has to be sorted by time. */
export function sessionsOf(list: readonly Brief[]): Brief[][] {
  const out: Brief[][] = [];
  for (const b of list) {
    if (b.speed === 'correspondence' || b.from === 'here') continue;
    const last = out.at(-1);
    // Longer games keep a session going for longer.
    if (last && b.at - last.at(-1)!.at <= SESSION_GAP + 2 * (b.base ?? 0) * 1000) last.push(b);
    else out.push([b]);
  }
  return out;
}

export const PLACES = ['1st', '2nd and 3rd', '4th to 6th', '7th and later'] as const;
export const MOODS = ['first', 'win', 'loss', 'losses'] as const;
export type Mood = (typeof MOODS)[number];
export interface SessionStats {
  sessions: number;
  /** Games in a usual session, and in the longest. */
  usual: number;
  longest: number;
  /** By the place of a game in its session. */
  places: Row<(typeof PLACES)[number]>[];
  /** By what happened right before: a new session, a win, one loss, two losses or more in a row. */
  moods: Row<Mood>[];
}

/** What happened right before each game. Games after a draw are left out. */
export function moodsOf(sessions: readonly Brief[][]): Map<Brief, Mood> {
  const out = new Map<Brief, Mood>();
  for (const s of sessions) {
    let lost = 0;
    s.forEach((b, i) => {
      const before = s[i - 1];
      if (!before) out.set(b, 'first');
      else if (lost >= 2) out.set(b, 'losses');
      else if (before.outcome !== 'draw') out.set(b, before.outcome);
      lost = b.outcome === 'loss' ? lost + 1 : 0;
    });
  }
  return out;
}

export function sessionStats(list: readonly Brief[]): SessionStats {
  const sessions = sessionsOf(list);
  const place = new Map(sessions.flatMap((s) => s.map((b, i) => [b, PLACES[[0, 2, 5].filter((n) => i > n).length]] as const)));
  const mood = moodsOf(sessions);
  const sizes = sessions.map((s) => s.length).sort((a, b) => a - b);
  return {
    sessions: sessions.length, usual: sizes[sizes.length >> 1] ?? 0, longest: sizes.at(-1) ?? 0,
    places: rowsBy(list, (b) => place.get(b) ?? null, PLACES), moods: rowsBy(list, (b) => mood.get(b) ?? null, MOODS),
  };
}

export interface Streak {
  n: number;
  from: number;
  to: number;
}

export interface Streaks {
  wins: Streak;
  losses: Streak;
  /** Games in a row without a loss. */
  unbeaten: Streak;
  /** The latest results that are alike. */
  now: { outcome: Brief['outcome']; n: number } | null;
}

export function streaksIn(list: readonly Brief[]): Streaks {
  const longest = (ok: (b: Brief) => boolean): Streak => {
    let best: Streak = { n: 0, from: 0, to: 0 };
    let run: Streak = { n: 0, from: 0, to: 0 };
    for (const b of list) {
      run = ok(b) ? { n: run.n + 1, from: run.n ? run.from : b.at, to: b.at } : { n: 0, from: 0, to: 0 };
      if (run.n > best.n) best = run;
    }
    return best;
  };
  const last = list.at(-1);
  let n = 0;
  while (last && n < list.length && list[list.length - 1 - n].outcome === last.outcome) n++;
  return { wins: longest((b) => b.outcome === 'win'), losses: longest((b) => b.outcome === 'loss'), unbeaten: longest((b) => b.outcome !== 'loss'), now: last ? { outcome: last.outcome, n } : null };
}

// ---- the clock ----------------------------------------------------------------------------------------------------------

export interface ClockStats {
  /** Games with clocks. */
  games: number;
  /** Share of the starting time used in moves 1 to 10, 11 to 25 and from 26 on, over games that got that far. */
  spent: (number | null)[];
  /** Share of the starting time left at the end, by outcome: own and the opponent's. */
  left: Record<Brief['outcome'], [mine: number, theirs: number] | null>;
  /** Games in which the own clock ran low, and all others. */
  low: Score;
  calm: Score;
  /** Losses on time, and how many of them were not lost on the board. */
  flagged: number;
  thrown: number;
  /** Wins because the opponent's time ran out. */
  flagWins: number;
}

const STAGE_FROM = [10, 25, 35] as const;

export function clockStats(list: readonly Brief[]): ClockStats {
  const timed = list.filter((b) => b.clock && b.base);
  const share = (b: Brief, seconds: number): number => seconds / b.base!;
  const left = (outcome: Brief['outcome']): [number, number] | null => {
    const games = timed.filter((b) => b.outcome === outcome);
    return games.length ? [mean(games.map((b) => share(b, b.clock!.left)))!, mean(games.map((b) => share(b, b.clock!.theirs)))!] : null;
  };
  const flagged = list.filter((b) => b.outcome === 'loss' && b.end === 'time');
  return {
    games: timed.length,
    spent: STAGE_FROM.map((from, i) => mean(timed.filter((b) => b.moves >= from).map((b) => share(b, b.clock!.spent[i])))),
    left: { win: left('win'), draw: left('draw'), loss: left('loss') },
    low: scoreFor(timed.filter((b) => b.clock!.lowAt > 0)), calm: scoreFor(timed.filter((b) => !b.clock!.lowAt)),
    flagged: flagged.length, thrown: flagged.filter((b) => b.final > -DECISIVE).length,
    flagWins: list.filter((b) => b.outcome === 'win' && b.end === 'time').length,
  };
}
