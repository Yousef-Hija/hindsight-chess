/** Training puzzles made from reviewed games, and which of them to show next. */
import { SRS } from '@/config/training';
import { SERIOUS_ERRORS, type LabelId } from '@/config/labels';
import { reasonFor, trapReason } from '../coach/comment';
import { diagnose, type Theme } from '../coach/ideas';
import { sameTheme, THEME_NAMES } from '../coach/themes';
import type { GameReview } from '../review/types';
import { moveName } from '../review/view';
import type { ColorChar, GameRecord } from '../types';
import { mistakeExercise, trapExercise } from './exercise';
import { isDue, isNew, newSchedule, type Schedule } from './schedule';
import { ACCEPT_LOSS, knownAnswer, type Exercise } from './solver';

export interface Puzzle {
  /** The exercise id: game, move and kind. */
  id: string;
  gameId: string;
  /** The move of the game this is about: the mistake, or the move that set the trap. */
  index: number;
  kind: Exercise['kind'];
  exercise: Exercise;
  label: LabelId;
  /** "14... Qxb2" */
  move: string;
  /** What went wrong, or what the trap is. Shown after the answer. */
  why: string;
  theme: Theme;
  loss: number;
  /** Known moves that solve it. One is a sharp puzzle, three means many roads lead home. */
  answers: number;
  /** Losing replies to a trap, most tempting first. */
  bait: { uci: string; line: string[] }[];
  /** Who set the trap, or who erred. */
  by: ColorChar;
  playedAt: number;
  schedule: Schedule;
}

/** Moves of the engine that solve it. */
export const answersOf = (e: Exercise): number => e.lines.filter((l) => (knownAnswer(e, l.pv[0])?.loss ?? 1) <= ACCEPT_LOSS && l.pv[0] !== e.avoid).length;

/**
 * Every serious error of the reader's own side, and every trap from either side. Without a known side
 * there are no mistakes to train, as they may be the opponent's.
 */
export function puzzlesFrom(game: GameRecord, review: GameReview, now: number): Puzzle[] {
  const out: Puzzle[] = [];
  const add = (index: number, exercise: Exercise, rest: Pick<Puzzle, 'why' | 'theme' | 'loss' | 'bait'>) => {
    const m = review.moves[index];
    if (!exercise.lines.length) return;
    out.push({
      id: exercise.id, gameId: game.id, index, kind: exercise.kind, exercise, label: m.label, move: moveName(review, index), by: m.color,
      answers: answersOf(exercise), playedAt: game.playedAt, schedule: newSchedule(now), ...rest,
    });
  };
  for (const m of review.moves) {
    if (m.color === game.userColor && SERIOUS_ERRORS.has(m.label) && m.bestUci && m.bestUci !== m.uci)
      add(m.index, mistakeExercise(game, review, m.index), { why: reasonFor(game, review, m.index), theme: diagnose(review, m.index).theme, loss: m.loss, bait: [] });
    const reply = m.trap?.replies[0];
    if (m.label === 'tricky' && m.trap && reply)
      add(m.index, trapExercise(game, review, m.index), {
        why: trapReason(review, m.index), theme: 'quiet', loss: reply.loss, bait: m.trap.replies.map((r) => ({ uci: r.uci, line: r.line })),
      });
  }
  return out;
}

/** Brings the stored puzzles of one game up to date with a new review, keeping what was learned. */
export function mergePuzzles(old: readonly Puzzle[], fresh: readonly Puzzle[]): { keep: Puzzle[]; gone: string[] } {
  const before = new Map(old.map((p) => [p.id, p]));
  const keep = fresh.map((p) => ({ ...p, schedule: before.get(p.id)?.schedule ?? p.schedule }));
  const ids = new Set(fresh.map((p) => p.id));
  return { keep, gone: old.filter((p) => !ids.has(p.id)).map((p) => p.id) };
}

export interface PuzzleFilter {
  kind?: Puzzle['kind'];
  theme?: Theme;
}

export const matching = (puzzles: readonly Puzzle[], f: PuzzleFilter): Puzzle[] =>
  puzzles.filter((p) => (!f.kind || p.kind === f.kind) && (!f.theme || sameTheme(p.theme, f.theme)));

/** How many mistakes fall under each theme, the most common first. Themes with one name count together. */
export function themesOf(puzzles: readonly Puzzle[]): { theme: Theme; name: string; n: number }[] {
  const by = new Map<string, { theme: Theme; name: string; n: number }>();
  for (const p of puzzles) {
    if (p.kind !== 'mistake') continue;
    const name = THEME_NAMES[p.theme];
    const row = by.get(name) ?? { theme: p.theme, name, n: 0 };
    row.n++;
    by.set(name, row);
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

export interface Counts {
  due: number;
  fresh: number;
  total: number;
}

export const countPuzzles = (puzzles: readonly Puzzle[], now: number): Counts => ({
  due: puzzles.filter((p) => isDue(p.schedule, now)).length,
  fresh: puzzles.filter((p) => isNew(p.schedule)).length,
  total: puzzles.length,
});

/** Costly errors from recent games first. A position where nearly anything works teaches less. */
function worth(p: Puzzle, now: number): number {
  const days = Math.max(0, now - p.playedAt) / 86_400_000;
  return p.loss + 0.25 * Math.exp(-days / 30) - 0.08 * Math.max(0, p.answers - 1);
}

/** Puzzles that are due, the longest overdue first, then new ones, then the ones coming up next. */
export function buildSession(puzzles: readonly Puzzle[], now: number, filter: PuzzleFilter = {}, size: number = SRS.session): Puzzle[] {
  const pool = matching(puzzles, filter);
  const due = pool.filter((p) => isDue(p.schedule, now)).sort((a, b) => a.schedule.due - b.schedule.due);
  const fresh = pool.filter((p) => isNew(p.schedule)).sort((a, b) => worth(b, now) - worth(a, now));
  const picked = due.slice(0, size);
  while (picked.length < size && fresh.length) {
    // Two positions from one game in a row give each other away.
    const last = picked.at(-1)?.gameId;
    const other = fresh.findIndex((p) => p.gameId !== last);
    picked.push(...fresh.splice(other < 0 ? 0 : other, 1));
  }
  // Nothing to do today: practise ahead.
  if (!picked.length) return pool.sort((a, b) => a.schedule.due - b.schedule.due).slice(0, size);
  return picked;
}
