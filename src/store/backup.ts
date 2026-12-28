/** Everything the reader owns in one file: saving it, reading it back, and clearing it out. */
import { writePgn } from '@/core/pgn/write';
import { isWhole } from '@/core/review/check';
import type { Solve } from '@/core/puzzles/log';
import type { GameReview } from '@/core/review/types';
import { isTheme } from '@/core/puzzles/themes';
import type { Answer } from '@/core/training/activity';
import type { Puzzle } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import { getDb, type StoreName } from '@/db/db';
import { knownFace, type Face } from '@/db/space';
import { evalCache } from '@/workers/services';
import { ARRIVAL_KEY, MAX_NAME, useAccounts } from './accounts';
import { mergeFeats, useFeats, type Feat } from './feats';
import { useLibrary } from './library';
import { MINUTES, PLAN_KEY, usePlan, type StoredPlan } from './plan';
import { RATING_KEY, usePractice, type DrillRun, type Mix, type StoredRating } from './practice';
import { useProfile, type Link } from './profile';
import { useReviews } from './reviews';
import { useSession } from './session';
import { knownSettings, useSettings, type SettingsData } from './settings';
import { useTraining } from './training';

/** 1 had no puzzles but the reader's own mistakes. */
const FORMAT = 2;

export interface Backup {
  made: number;
  /** Whose it is, if they had an account. */
  owner: { name: string; face: Face } | null;
  settings: Partial<SettingsData>;
  games: GameRecord[];
  reviews: GameReview[];
  puzzles: Puzzle[];
  answers: Answer[];
  solves: Solve[];
  runs: DrillRun[];
  mixes: Mix[];
  rating: StoredRating | null;
  /** Results of problems and endgames. */
  feats: Feat[];
  /** The linked account on Chess.com. Its games are read again from there. */
  chesscom: Pick<Link, 'name' | 'add' | 'review'> | null;
  plan: StoredPlan | null;
}

const all = <T>(list: unknown, ok: (x: T) => boolean): T[] => {
  if (!Array.isArray(list)) return [];
  return (list as T[]).filter((x) => {
    try {
      return Boolean(x) && ok(x);
    } catch {
      return false;
    }
  });
};
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isOutcome = (v: unknown): boolean => v === 'good' || v === 'help' || v === 'bad';
const areNumbers = (...list: unknown[]): boolean => list.every((v) => typeof v === 'number' && Number.isFinite(v));

export async function makeBackup(now = Date.now()): Promise<{ blob: Blob; name: string }> {
  await Promise.all([useLibrary, useTraining, usePractice, useFeats, useProfile, usePlan].map((s) => s.getState().load()));
  const { games } = useLibrary.getState();
  const { puzzles, log } = useTraining.getState();
  const db = await getDb();
  // Piece by piece, because all reviews in one string could be too much for a phone.
  const { me } = useAccounts.getState();
  const parts: string[] = [`{"app":"hindsight","format":${FORMAT},"made":${now},"owner":${JSON.stringify(me && { name: me.name, face: me.face })},"settings":${JSON.stringify(knownSettings(useSettings.getState()))},"games":[`];
  const add = (items: unknown[], first: boolean) => items.forEach((x, i) => parts.push((i || !first ? ',' : '') + JSON.stringify(x)));
  add(games, true);
  parts.push('],"reviews":[');
  let wrote = false;
  for (let i = 0; i < games.length; i += 50) {
    const found = (await db.getMany<GameReview>('reviews', games.slice(i, i + 50).map((g) => g.id))).filter(Boolean);
    add(found, !wrote);
    wrote ||= found.length > 0;
  }
  parts.push('],"puzzles":[');
  add(puzzles, true);
  parts.push('],"answers":[');
  add(log, true);
  const practice = usePractice.getState();
  for (const name of ['solves', 'runs', 'mixes'] as const) {
    parts.push(`],"${name}":[`);
    add(name === 'solves' ? practice.log : practice[name], true);
  }
  parts.push('],"feats":[');
  add([...useFeats.getState().feats.values()], true);
  const { link } = useProfile.getState();
  const { minutes, week, past, goal } = usePlan.getState();
  const rest = {
    rating: practice.placed ? { rating: practice.rating, placed: true } : null,
    chesscom: link && { name: link.name, add: link.add, review: link.review },
    plan: week || goal ? { minutes, week, past, goal } : null,
  };
  parts.push(`],${JSON.stringify(rest).slice(1)}`);
  const plain = new Blob(parts, { type: 'application/json' });
  const day = new Date(now);
  const name = `hindsight-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.json`;
  if (typeof CompressionStream === 'undefined') return { blob: plain, name };
  const packed = await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return { blob: new Blob([packed], { type: 'application/gzip' }), name: `${name}.gz` };
}

function ownerOf(raw: unknown): Backup['owner'] {
  const { name, face } = (raw ?? {}) as { name?: unknown; face?: unknown };
  return isText(name) && name.length <= MAX_NAME ? { name, face: knownFace(face) } : null;
}

function planOf(raw: unknown): StoredPlan | null {
  const isWeek = (w: StoredPlan['week']): boolean => w === null || (areNumbers(w.from, w.minutes) && w.focus.every((f) => isText(f.id) && isText(f.title) && isText(f.text)) && w.tasks.every((t) => isText(t.id) && isText(t.kind) && areNumbers(t.goal)));
  const isGoal = (g: StoredPlan['goal']): boolean => g === null || (isText(g.line) && areNumbers(g.rating, g.start, g.at));
  return all<StoredPlan>([raw], (p) => (MINUTES as readonly number[]).includes(p.minutes) && isWeek(p.week) && isGoal(p.goal) && p.past.every((x) => areNumbers(x.from, x.to, x.done, x.of, x.share) && x.focus.every(isText)))[0] ?? null;
}

/** Reads a backup, leaving out anything damaged. Throws with a sentence for the reader. */
export async function readBackup(file: Blob): Promise<Backup> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  let data: Record<string, unknown>;
  try {
    const packed = head[0] === 0x1f && head[1] === 0x8b;
    const text = packed ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await file.text();
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('This file is not a Hindsight backup, or it is damaged');
  }
  if (data?.app !== 'hindsight') throw new Error('This file is not a Hindsight backup');
  if (typeof data.format !== 'number' || data.format > FORMAT) throw new Error('This backup comes from a newer version of Hindsight');
  const games = all<GameRecord>(data.games, (g) => isText(g.id) && isText(g.initialFen) && isText(g.white.name) && isText(g.black.name) && isText(g.review.state)
    && typeof g.playedAt === 'number' && typeof g.headers === 'object' && isText(g.timeControl.speed) && g.moves.every((m) => isText(m.san) && isText(m.uci)));
  const lengths = new Map(games.map((g) => [g.id, g.moves.length]));
  const reviews = all<GameReview>(data.reviews, (r) => isWhole(r, lengths.get(r.gameId) ?? -1));
  const reviewed = new Set(reviews.map((r) => r.gameId));
  return {
    made: typeof data.made === 'number' ? data.made : 0,
    owner: ownerOf(data.owner),
    settings: knownSettings(data.settings),
    // A game whose review is missing can be reviewed again.
    games: games.map((g) => (g.review.state === 'done' && !reviewed.has(g.id) ? { ...g, review: { state: 'none' } } : g)),
    reviews,
    puzzles: all<Puzzle>(data.puzzles, (p) => isText(p.id) && lengths.has(p.gameId) && isText(p.exercise.fen) && typeof p.schedule.due === 'number'),
    answers: all<Answer>(data.answers, (a) => isText(a.id) && isText(a.puzzleId) && typeof a.at === 'number'),
    solves: all<Solve>(data.solves, (s) => isText(s.key) && isText(s.id) && isText(s.fen) && isText(s.moves) && isOutcome(s.result) && areNumbers(s.at, s.ms, s.rating, s.spread, ...s.themes)),
    runs: all<DrillRun>(data.runs, (r) => isText(r.id) && isText(r.mode) && areNumbers(r.at, r.seconds, r.score, r.misses, r.best, r.row, r.ms)),
    mixes: all<Mix>(data.mixes, (m) => isText(m.id) && isText(m.name) && m.themes.every(isTheme) && areNumbers(m.at, m.from, m.to, m.count, m.seconds)),
    rating: all<StoredRating>([data.rating], (r) => areNumbers(r.rating.value, r.rating.deviation, r.rating.at, r.rating.n))[0] ?? null,
    feats: all<Feat>(data.feats, (f) => isText(f.id) && isOutcome(f.best) && isOutcome(f.last) && areNumbers(f.n, f.at, f.ms, f.solvedAt ?? 0)),
    chesscom: all<NonNullable<Backup['chesscom']>>([data.chesscom], (c) => isText(c.name)).map((c) => ({ name: c.name, add: c.add !== false, review: c.review === true }))[0] ?? null,
    plan: planOf(data.plan),
  };
}

/** Adds what is missing here. Games that are here already stay as they are, unless only the backup has their review. */
export async function restoreBackup(b: Backup, withSettings: boolean): Promise<{ games: number; reviews: number; puzzles: number }> {
  await Promise.all([useLibrary.getState().load(), useTraining.getState().load()]);
  const library = useLibrary.getState();
  const here = new Map(library.games.map((g) => [g.id, g]));
  const reviews = new Map(b.reviews.map((r) => [r.gameId, r]));
  const wanted = b.games.filter((g) => !here.has(g.id) || (here.get(g.id)!.review.state !== 'done' && reviews.has(g.id)));
  const ids = new Set(wanted.map((g) => g.id));
  const added = wanted.filter((g) => !here.has(g.id)).length;
  const taken = b.reviews.filter((r) => ids.has(r.gameId));
  const training = useTraining.getState();
  // For a puzzle that is in both, the one answered more often knows more.
  const known = new Map(training.puzzles.map((p) => [p.id, p]));
  const puzzles = b.puzzles.filter((p) => (known.get(p.id)?.schedule.seen ?? -1) < p.schedule.seen && (ids.has(p.gameId) || here.has(p.gameId)));
  const answered = new Set(training.log.map((a) => a.id));
  const answers = b.answers.filter((a) => !answered.has(a.id));
  const db = await getDb();
  await db.putMany('games', wanted.map((g) => [g.id, g]));
  for (let i = 0; i < taken.length; i += 50) await db.putMany('reviews', taken.slice(i, i + 50).map((r) => [r.gameId, r]));
  await db.putMany('puzzles', puzzles.map((p) => [p.id, p]));
  await db.putMany('attempts', answers.map((a) => [a.id, a]));
  if (withSettings) useSettings.getState().set({ ...b.settings, usernames: [...new Set([...useSettings.getState().usernames, ...(b.settings.usernames ?? [])])] });
  const solved = (await restorePractice(b)) + (await restoreFeats(b));
  await usePlan.getState().load();
  if (b.plan && !usePlan.getState().week) {
    await db.put('meta', PLAN_KEY, b.plan);
    await usePlan.getState().reload();
  }
  useLibrary.setState({ loaded: false, games: [] });
  useTraining.setState({ loaded: false, puzzles: [], log: [] });
  await Promise.all([useLibrary.getState().load(), useTraining.getState().load()]);
  if (b.chesscom) await useProfile.getState().adopt(b.chesscom);
  return { games: added, reviews: taken.length, puzzles: solved };
}

/** Unpacks a file that was brought along when the account was made. Null when there is none. */
export async function unpackArrival(): Promise<{ games: number; reviews: number; puzzles: number } | null> {
  const db = await getDb();
  const packed = await db.get<ArrayBuffer>('meta', ARRIVAL_KEY);
  if (!packed) return null;
  try {
    return await restoreBackup(await readBackup(new Blob([packed])), true);
  } finally {
    await db.delete('meta', [ARRIVAL_KEY]);
  }
}

/** Adds the puzzles that were solved elsewhere. Returns how many are new. */
async function restorePractice(b: Backup): Promise<number> {
  await usePractice.getState().load();
  const { log, runs, mixes, rating, placed } = usePractice.getState();
  const db = await getDb();
  const add = async <T>(store: StoreName, here: readonly T[], there: readonly T[], key: (x: T) => string): Promise<number> => {
    const have = new Set(here.map(key));
    const missing = there.filter((x) => !have.has(key(x)));
    await db.putMany(store, missing.map((x) => [key(x), x]));
    return missing.length;
  };
  const [solved] = await Promise.all([add('solves', log, b.solves, (s) => s.key), add('runs', runs, b.runs, (r) => r.id), add('mixes', mixes, b.mixes, (m) => m.id)]);
  // The rating with more puzzles behind it knows more.
  if (b.rating && (!placed || b.rating.rating.n > rating.n)) await db.put('meta', RATING_KEY, b.rating);
  await usePractice.getState().reload();
  return solved;
}

/** Joins the results of problems and endgames. Returns how many are new. */
async function restoreFeats(b: Backup): Promise<number> {
  await useFeats.getState().load();
  const { feats } = useFeats.getState();
  await (await getDb()).putMany('feats', b.feats.map((f) => [f.id, feats.has(f.id) ? mergeFeats(feats.get(f.id)!, f) : f]));
  await useFeats.getState().reload();
  return b.feats.filter((f) => !feats.has(f.id)).length;
}

export async function clearEvaluations(): Promise<void> {
  await (await evalCache()).clear();
}

/** Removes games, reviews, training and usernames. The look of the app stays. */
export async function deleteEverything(): Promise<void> {
  useReviews.getState().cancelAll();
  useSession.getState().close();
  await useProfile.getState().disconnect();
  const db = await getDb();
  await clearEvaluations();
  for (const store of ['games', 'reviews', 'puzzles', 'attempts', 'solves', 'runs', 'mixes', 'feats', 'archives', 'meta'] as const) await db.clear(store);
  useLibrary.setState({ games: [] });
  useTraining.setState({ puzzles: [], log: [], session: null });
  await Promise.all([usePractice.getState().reload(), useFeats.getState().reload(), usePlan.getState().reload()]);
  useSettings.getState().set({ usernames: [], strangersUntil: 0 });
}

/** Every game as plain PGN, oldest first. */
export const allGamesPgn = (): Blob => new Blob(useLibrary.getState().games.toReversed().map((g) => `${writePgn(g)}\n`), { type: 'application/x-chess-pgn' });

export interface StorageFacts {
  games: number;
  reviews: number;
  /** From the reader's own games. */
  puzzles: number;
  /** Attempts at rated puzzles. */
  solves: number;
  evaluations: number;
  /** Null when the browser doesn't tell. */
  bytes: number | null;
  /** False: gone when the page closes. */
  stored: boolean;
  /** Whether the browser promised to keep the data. Null when it can't promise. */
  kept: boolean | null;
}

export async function storageFacts(): Promise<StorageFacts> {
  const db = await getDb();
  const [games, reviews, puzzles, solves, evaluations] = await Promise.all((['games', 'reviews', 'puzzles', 'solves', 'evals'] as const).map((s) => db.count(s)));
  const manager = typeof navigator === 'undefined' ? undefined : navigator.storage;
  const [estimate, kept] = await Promise.all([manager?.estimate?.().catch(() => null), manager?.persisted?.().catch(() => null)]);
  return { games, reviews, puzzles, solves, evaluations, bytes: estimate?.usage ?? null, stored: db.persistent, kept: kept ?? null };
}

/** Asks the browser not to clear the data on its own. */
export const keepData = async (): Promise<boolean> => (await navigator.storage?.persist?.().catch(() => false)) ?? false;
