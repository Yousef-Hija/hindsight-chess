/** Whether things from a file or from a server are what they claim to be. Whatever is damaged is left out. */
import type { Solve } from '@/core/puzzles/log';
import { isTheme } from '@/core/puzzles/themes';
import { isWhole } from '@/core/review/check';
import type { GameReview } from '@/core/review/types';
import type { Answer } from '@/core/training/activity';
import type { Puzzle } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import type { Feat } from './feats';
import type { StoredPlan } from './plan';
import type { DrillRun, Mix, StoredRating } from './practice';
import type { Link } from './profile';

export const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isOutcome = (v: unknown): boolean => v === 'good' || v === 'help' || v === 'bad';
const areNumbers = (...list: unknown[]): boolean => list.every((v) => typeof v === 'number' && Number.isFinite(v));

/** A check that takes anything: what is missing makes it fail, not throw. */
const check = <T>(ok: (x: T) => boolean) => (x: unknown): x is T => {
  try {
    return Boolean(x) && ok(x as T);
  } catch {
    return false;
  }
};

export const isGame = check<GameRecord>((g) => isText(g.id) && isText(g.initialFen) && isText(g.white.name) && isText(g.black.name) && isText(g.review.state)
  && typeof g.playedAt === 'number' && typeof g.headers === 'object' && isText(g.timeControl.speed) && g.moves.every((m) => isText(m.san) && isText(m.uci)));
export const isReviewOf = (moves: number) => check<GameReview>((r) => isWhole(r, moves));
export const isPuzzle = check<Puzzle>((p) => isText(p.id) && isText(p.gameId) && isText(p.exercise.fen) && typeof p.schedule.due === 'number');
export const isAnswer = check<Answer>((a) => isText(a.id) && isText(a.puzzleId) && typeof a.at === 'number');
export const isSolve = check<Solve>((s) => isText(s.key) && isText(s.id) && isText(s.fen) && isText(s.moves) && isOutcome(s.result) && areNumbers(s.at, s.ms, s.rating, s.spread, ...s.themes));
export const isRun = check<DrillRun>((r) => isText(r.id) && isText(r.mode) && areNumbers(r.at, r.seconds, r.score, r.misses, r.best, r.row, r.ms));
export const isMix = check<Mix>((m) => isText(m.id) && isText(m.name) && m.themes.every(isTheme) && areNumbers(m.at, m.from, m.to, m.count, m.seconds));
export const isRating = check<StoredRating>((r) => areNumbers(r.rating.value, r.rating.deviation, r.rating.at, r.rating.n));
export const isFeat = check<Feat>((f) => isText(f.id) && isOutcome(f.best) && isOutcome(f.last) && areNumbers(f.n, f.at, f.ms, f.solvedAt ?? 0));

const isWeek = (w: StoredPlan['week']): boolean => w === null || (areNumbers(w.from, w.minutes) && w.focus.every((f) => isText(f.id) && isText(f.title) && isText(f.text)) && w.tasks.every((t) => isText(t.id) && isText(t.kind) && areNumbers(t.goal)));
const isGoal = (g: StoredPlan['goal']): boolean => g === null || (isText(g.line) && areNumbers(g.rating, g.start, g.at));
export const isPlan = check<StoredPlan>((p) => p.minutes >= 5 && p.minutes <= 240 && isWeek(p.week) && isGoal(p.goal) && p.past.every((x) => areNumbers(x.from, x.to, x.done, x.of, x.share) && x.focus.every(isText)));

/** What a linked account on Chess.com is made of. The rest is read from there. */
export type LinkChoice = Pick<Link, 'name' | 'add' | 'review'>;
export const linkOf = (raw: unknown): LinkChoice | null => {
  const { name, add, review } = (raw ?? {}) as Partial<Record<keyof LinkChoice, unknown>>;
  return isText(name) ? { name, add: add !== false, review: review === true } : null;
};

export const only = <T>(list: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(list) ? list.filter(ok) : []);
