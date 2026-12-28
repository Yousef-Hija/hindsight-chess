/**
 * What each kind of document says, where a device keeps it, and what becomes of it when two devices have changed it. Nothing
 * here knows about the network, or about what is on the screen.
 */
import { detail } from '@/core/pgn/shelf';
import type { Solve } from '@/core/puzzles/log';
import type { GameReview } from '@/core/review/types';
import type { Answer } from '@/core/training/activity';
import type { Puzzle } from '@/core/training/puzzles';
import type { GameRecord, ReviewStatus } from '@/core/types';
import type { Step, StoreName, Touch } from '@/db/db';
import { awayKey, docOf, VALUES } from '@/db/marks';
import { mergeFeats, type Feat } from '@/store/feats';
import { isAnswer, isFeat, isGame, isMix, isPlan, isPuzzle, isRating, isReviewOf, isRun, isSolve, linkOf, only } from '@/store/known';
import type { StoredPlan } from '@/store/plan';
import type { DrillRun, Mix, StoredRating } from '@/store/practice';
import { newLink, type Link } from '@/store/profile';
import type { SettingsData } from '@/store/settings';
import { canonical, rounded, toColumns, toRows, type Columns } from './pack';

// The kinds hold different things, and a table of them can't say which.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Kind<T = any> {
  read: (step: Step, id: string) => Promise<T | undefined>;
  /** Puts something in the place of what is here, or takes it away. Returns the entries that this has changed. */
  write: (step: Step, id: string, next: T | undefined, now: T | undefined) => Promise<Touch[]>;
  /** What travels. Undefined for something that isn't ready to go. */
  out: (content: T) => unknown;
  /** What has arrived. Null when it is damaged. */
  into: (raw: unknown, id: string) => T | null;
  /** What a merge has to know about the last common state. */
  base?: (content: T) => unknown;
  /** Both sides have changed it. */
  merge: (here: T, there: T, base: unknown) => T;
  /** It isn't in the storage, so nothing marks it. Every round looks whether it has changed. */
  watched?: true;
  /** It belongs to the game with the same id, and is of no use without it. */
  part?: true;
  /** Whether this was deleted and added again since the last common state. Then it is something new, and what became of the old one doesn't matter. */
  anew?: (content: T, base: unknown) => boolean;
}

const DAY = 86_400_000;
const same = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);
const byKey = <T>(keyOf: (x: T) => string) => (a: T, b: T): number => (keyOf(a) < keyOf(b) ? -1 : 1);

// ---- games and their reviews ----

const RANK: Record<ReviewStatus['state'], number> = { none: 0, partial: 0, done: 1 };

/** The later of two finished reviews, and any finished one before none. */
function laterStatus(here: ReviewStatus, there: ReviewStatus): ReviewStatus {
  if (here.state === 'done' && there.state === 'done') return here.at > there.at ? here : there;
  return RANK[here.state] > RANK[there.state] ? here : there;
}

interface GameBase {
  side: GameRecord['userColor'];
  added: number;
}

export function mergeGames(here: GameRecord, there: GameRecord, base: unknown): GameRecord {
  const status = laterStatus(here.review, there.review);
  const seen = [here.review, there.review].flatMap((r) => (r.state === 'done' && r.seen ? [r.seen] : []));
  // The review has looked the opening up.
  const { eco, opening } = status === here.review ? here : there;
  const before = base as GameBase | undefined;
  return {
    ...(detail(here) > detail(there) ? here : there), eco, opening, importedAt: Math.max(here.importedAt, there.importedAt),
    userColor: before ? (here.userColor !== before.side ? here.userColor : there.userColor) : (there.userColor ?? here.userColor),
    review: status.state === 'done' && seen.length ? { ...status, seen: Math.min(...seen) } : status,
  };
}

const game: Kind<GameRecord> = {
  read: (step, id) => step.get('games', id),
  write: async (step, id, next, now) => {
    if (next) {
      // A review that is half done here can still be finished here.
      const half = now?.review.state === 'partial' && next.review.state === 'none';
      step.put('games', id, half ? { ...next, review: now.review } : next);
      return [{ store: 'games', keys: [id] }];
    }
    // Whatever belongs to a game goes with it.
    const puzzles = await PUZZLES.read(step, id);
    step.delete('games', id);
    step.delete('reviews', id);
    for (const p of puzzles ?? []) step.delete('puzzles', p.id);
    for (const doc of [`review/${id}`, `puzzles/${id}`]) {
      step.delete('marks', doc);
      step.delete('sync', doc);
    }
    step.delete('sync', awayKey(id));
    return [{ store: 'games', keys: [id] }, ...(puzzles ? [{ store: 'puzzles' as const, keys: puzzles.map((p) => p.id) }] : [])];
  },
  // Half a review is of no use anywhere else.
  out: (g) => rounded({ ...g, review: g.review.state === 'partial' ? { state: 'none' } : g.review, moves: toColumns(g.moves) }),
  into: (raw, id) => {
    const g = { ...(raw as object), moves: toRows((raw as { moves: Columns }).moves) };
    return isGame(g) && g.id === id ? g : null;
  },
  base: (g) => ({ side: g.userColor, added: g.importedAt }) satisfies GameBase,
  merge: mergeGames,
  anew: (g, base) => g.importedAt > ((base as GameBase | undefined)?.added ?? Infinity),
};

const review: Kind<GameReview> = {
  part: true,
  read: (step, id) => step.get('reviews', id),
  write: async (step, id, next) => {
    if (next) step.put('reviews', id, next);
    else step.delete('reviews', id);
    return [{ store: 'reviews', keys: [id] }];
  },
  out: (r) => rounded({ ...r, positions: toColumns(r.positions), moves: toColumns(r.moves) }),
  into: (raw, id) => {
    const { positions, moves } = raw as { positions: Columns; moves: Columns };
    const r = { ...(raw as object), positions: toRows(positions), moves: toRows(moves) };
    return isReviewOf(moves.n)(r) && r.gameId === id ? r : null;
  },
  merge: (here, there) => (here.at > there.at || (here.at === there.at && here.rules > there.rules) ? here : there),
};

/** Where something is noted that came without its game. The game may still come. */
export const strayKey = (doc: string): string => `stray/${doc}`;

// ---- lists: the entries of a store whose keys belong together ----

interface ListOf<T> {
  kind: string;
  store: StoreName;
  /** The first and the last key that can belong to it. */
  range: (id: string) => [from: string, to: string];
  keyOf: (x: T) => string;
  ok: (x: unknown) => x is T;
  /** The same entry on both sides. Without this the other side counts. */
  both?: (here: T, there: T) => T;
}

function list<T extends object>({ kind, store, range, keyOf, ok, both = (_, there) => there }: ListOf<T>): Kind<T[]> {
  const belongs = (x: T, id: string): boolean => docOf(store, keyOf(x)) === `${kind}/${id}`;
  return {
    read: async (step, id) => {
      const found = (await step.range<T>(store, ...range(id))).filter((x) => belongs(x, id));
      return found.length ? found.sort(byKey(keyOf)) : undefined;
    },
    write: async (step, _id, next, now) => {
      const before = new Map((now ?? []).map((x) => [keyOf(x), x]));
      const keys: string[] = [];
      for (const x of next ?? []) {
        const key = keyOf(x);
        if (!same(before.get(key), x)) {
          step.put(store, key, x);
          keys.push(key);
        }
        before.delete(key);
      }
      for (const key of before.keys()) {
        step.delete(store, key);
        keys.push(key);
      }
      return keys.length ? [{ store, keys }] : [];
    },
    out: (entries) => rounded(toColumns(entries)),
    into: (raw, id) => {
      const entries = only(toRows(raw as Columns), ok).filter((x) => belongs(x, id));
      return entries.length ? entries.sort(byKey(keyOf)) : null;
    },
    merge: (here, there) => {
      const all = new Map(here.map((x) => [keyOf(x), x]));
      for (const x of there) {
        const mine = all.get(keyOf(x));
        all.set(keyOf(x), mine ? both(mine, x) : x);
      }
      return [...all.values()].sort(byKey(keyOf));
    },
  };
}

const byId = (x: { id: string }): string => x.id;
const starting = (sign: string) => (id: string): [string, string] => [`${id}${sign}`, `${id}${sign}\uffff`];
/** Keys that begin with a time between two moments. */
const during = (from: number, to: number): [string, string] => [`${from}-`, `${to - 1}-\uffff`];
const day = (id: string): [string, string] => during(Date.parse(id), Date.parse(id) + DAY);
const month = (id: string): [string, string] => { const [y, m] = id.split('-').map(Number); return during(Date.UTC(y, m - 1), Date.UTC(y, m)); };

const PUZZLES: Kind<Puzzle[]> = {
  part: true,
  ...list<Puzzle>({
    kind: 'puzzles', store: 'puzzles', range: starting(':'), keyOf: byId, ok: isPuzzle,
    // Whoever has answered it more often knows better when it is due.
    both: (here, there) => ({ ...there, schedule: here.schedule.seen > there.schedule.seen ? here.schedule : there.schedule }),
  }),
};

// ---- single values ----

function value<T>(name: string, rest: Omit<Kind<T>, 'read' | 'write'>): Kind<T> {
  const key = Object.keys(VALUES).find((k) => VALUES[k] === `${name}/${name}`)!;
  return {
    read: (step) => step.get('meta', key),
    write: async (step, _id, next) => {
      if (next) step.put('meta', key, next);
      else step.delete('meta', key);
      return [{ store: 'meta', keys: [key] }];
    },
    ...rest,
  };
}

/** What has changed here since the last common state, and otherwise what the other side says. */
const pick = <T, K extends keyof T>(key: K, here: T, there: T, base: T | undefined): T[K] => (base && !same(here[key], base[key]) ? here[key] : there[key]);

function weekOf(here: StoredPlan, there: StoredPlan, base: StoredPlan | undefined): StoredPlan['week'] {
  const [a, b] = [here.week, there.week];
  if (!a || !b) return a ?? b;
  if (a.from === b.from) return pick('week', here, there, base);
  const [early, late] = a.from < b.from ? [a, b] : [b, a];
  // Every device begins a new week by itself. If two did on one day, the first one counts.
  return late.from - early.from < DAY ? early : late;
}

export function mergePlans(here: StoredPlan, there: StoredPlan, raw: unknown): StoredPlan {
  const base = raw as StoredPlan | undefined;
  const past = new Map([...here.past, ...there.past].map((w) => [w.from, w]));
  return {
    minutes: pick('minutes', here, there, base), week: weekOf(here, there, base), past: [...past.values()].sort((x, y) => x.from - y.from),
    goal: base ? pick('goal', here, there, base) : (there.goal ?? here.goal),
  };
}

const link: Kind<Link> = {
  ...value<Link>('link', {
    // The ratings and the list of months can be read on any device. Until that has worked once, the others can wait.
    out: (l) => (l.at || l.since ? { name: l.name, add: l.add, review: l.review, at: Math.floor(Math.max(l.at, l.since ?? 0) / DAY) * DAY } : undefined),
    into: (raw) => {
      const choice = linkOf(raw);
      const { at } = raw as { at?: unknown };
      return choice && { ...newLink(choice), since: typeof at === 'number' && at > 0 ? at : 1 };
    },
    base: ({ name, add, review: r }) => ({ name, add, review: r }),
    merge: (here, there, raw) => {
      const base = raw as Link | undefined;
      // Another name is another account on Chess.com, and what goes with the old one is of no use to it.
      if (here.name !== there.name) return pick('name', here, there, base) === here.name ? here : there;
      return { ...here, add: pick('add', here, there, base), review: pick('review', here, there, base), since: Math.max(here.since ?? 0, there.since ?? 0) };
    },
  }),
  write: async (step, _id, next, now) => {
    if (next && next.name === now?.name) {
      // What this device has read already stays.
      step.put('meta', 'chesscom', { ...now, add: next.add, review: next.review });
    } else {
      for (const { key } of await step.range<{ key: string }>('archives', '', '\uffff')) step.delete('archives', `chesscom-${key}`);
      if (next) step.put('meta', 'chesscom', next);
      else step.delete('meta', 'chesscom');
    }
    return [{ store: 'meta', keys: ['chesscom'] }];
  },
};

const checked = <T extends object>(ok: (x: unknown) => x is T) => (raw: unknown): T | null => (ok(raw) ? raw : null);

export const KINDS: Record<string, Kind> = {
  game,
  review,
  puzzles: PUZZLES,
  answers: list<Answer>({ kind: 'answers', store: 'attempts', range: day, keyOf: byId, ok: isAnswer }),
  solves: list<Solve>({ kind: 'solves', store: 'solves', range: day, keyOf: (s) => s.key, ok: isSolve }),
  runs: list<DrillRun>({ kind: 'runs', store: 'runs', range: month, keyOf: byId, ok: isRun }),
  feats: list<Feat>({ kind: 'feats', store: 'feats', range: starting('-'), keyOf: byId, ok: isFeat, both: mergeFeats }),
  mix: {
    read: (step, id) => step.get('mixes', id),
    write: async (step, id, next) => {
      if (next) step.put('mixes', id, next);
      else step.delete('mixes', id);
      return [{ store: 'mixes', keys: [id] }];
    },
    out: (m) => m, into: checked(isMix), merge: (here: Mix, there: Mix) => (here.at > there.at ? here : there),
  } satisfies Kind<Mix>,
  plan: value<StoredPlan>('plan', { out: rounded, into: checked(isPlan), base: (p) => p, merge: mergePlans }),
  rating: value<StoredRating>('rating', {
    out: rounded, into: checked(isRating),
    // The one with more puzzles behind it.
    merge: (here, there) => (here.rating.n > there.rating.n || (here.rating.n === there.rating.n && here.rating.at > there.rating.at) ? here : there),
  }),
  link,
};

// ---- options ----

/** Options that suit a device and not a person: its processor, its loudspeaker, the voices it has. */
const OF_THE_DEVICE = ['workers', 'threads', 'voicePack', 'speechVoice', 'volume', 'speechVolume', 'preset', 'debug'] as const satisfies readonly (keyof SettingsData)[];
export type Shared = Omit<SettingsData, (typeof OF_THE_DEVICE)[number]>;
export const sharedOptions = (s: Partial<SettingsData>): Partial<Shared> => Object.fromEntries(Object.entries(s).filter(([key]) => !(OF_THE_DEVICE as readonly string[]).includes(key)));

const names = (list: readonly string[]): Map<string, string> => new Map(list.map((n) => [n.toLowerCase(), n]));

export function mergeOptions(here: Partial<Shared>, there: Partial<Shared>, base: Partial<Shared> | undefined): Partial<Shared> {
  // Without a common past, what the account says counts: a new device has nothing to say but the usual.
  const mine = base ? Object.entries(here).filter(([key, v]) => !same(v, base[key as keyof Shared])) : [];
  const all = names(there.usernames ?? []);
  for (const [key, name] of names(here.usernames ?? [])) all.set(key, name);
  // A name that both knew and one side has taken out.
  for (const key of names(base?.usernames ?? []).keys()) if (!names(here.usernames ?? []).has(key) || !names(there.usernames ?? []).has(key)) all.delete(key);
  return { ...here, ...there, ...Object.fromEntries(mine), usernames: [...all.values()], strangersUntil: Math.max(here.strangersUntil ?? 0, there.strangersUntil ?? 0) };
}
