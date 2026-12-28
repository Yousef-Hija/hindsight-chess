/** A week of training: which tasks belong to it, how far each of them is, and what is on for today. */
import { ENDINGS, endingOf, type EndingGroup } from '../endgames/catalog';
import type { Outcome, Solve } from '../puzzles/log';
import { THEME_IDS } from '../puzzles/themes';
import type { Brief, EndgameKind } from '../stats/brief';
import { DECISIVE, familyIn, NO_NAME, rowsBy, sessionsOf, SOON } from '../stats/career';
import type { Theme } from '../coach/ideas';
import type { SkillArea } from '../review/types';
import { byNeed, weaknesses, type Evidence, type Finding } from './findings';

/** Things to pay attention to in one's own games. They are counted in the games played since the week began. */
export type Habit = 'castle' | 'clock' | 'convert' | 'survive' | 'pause' | 'short';

interface Base {
  /** The same task has the same id: "theme:fork". */
  id: string;
  goal: number;
  /** The finding that it belongs to. */
  why?: string;
}

export type Task = Base & (
  | { kind: 'theme'; theme: string }
  | { kind: 'opening'; opening: string }
  | { kind: 'rated' | 'mistakes' | 'sprint' | 'daily' }
  | { kind: 'review'; losses: boolean }
  | { kind: 'ending'; ending: string }
  | { kind: 'habit'; habit: Habit });

export interface PlanWeek {
  from: number;
  /** At most three. Kept as they were when the week began. */
  focus: Finding[];
  tasks: Task[];
  /** Minutes a day that it was made for. */
  minutes: number;
}

const DAY = 86_400_000;
export const WEEK = 7 * DAY;
export const midnightOf = (at: number, later = 0): number => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + later).getTime(); };
/** A week ends at midnight, seven days after the one before it began. */
export const endOf = (week: Pick<PlanWeek, 'from'>): number => midnightOf(week.from, 7);

// ---- how far ----------------------------------------------------------------------------------------------------

/** Everything that tasks are measured by. */
export interface Logs {
  solves: readonly Solve[];
  /** Own games, oldest first. */
  games: readonly Brief[];
  /** Finished reviews of own games. */
  reviews: readonly { at: number; lost: boolean }[];
  /** Answers to one's own mistakes. */
  answers: readonly { at: number }[];
  feats: ReadonlyMap<string, { at: number; last: Outcome }>;
  runs: readonly { at: number; mode: string }[];
}

/** Longest session that counts as short. */
const SHORT = 5;
/** A session is over after an hour without a game. */
const OVER = 60 * 60_000;

function habitCount(habit: Habit, games: readonly Brief[], now: number): number {
  const count = (ok: (b: Brief) => boolean): number => games.filter(ok).length;
  if (habit === 'castle') return count((b) => b.castledAt > 0 && b.castledAt <= SOON);
  if (habit === 'clock') return count((b) => b.clock !== null && !b.clock.lowAt);
  if (habit === 'convert') return count((b) => b.lead >= DECISIVE && b.outcome === 'win');
  if (habit === 'survive') return count((b) => b.outcome !== 'loss' || b.moves > 20);
  const sessions = sessionsOf(games);
  if (habit === 'short') return sessions.filter((s) => s.length <= SHORT && s.at(-1)!.at < now - OVER).length;
  // Every game counts, but playing on after two losses starts the count again.
  let n = 0;
  for (const s of sessions) s.forEach((_, i) => { n = i > 1 && s[i - 1].outcome === 'loss' && s[i - 2].outcome === 'loss' ? 0 : n + 1; });
  return n;
}

/** How much of a task was done between two moments. Never more than its goal. */
export function doneOf(t: Task, logs: Logs, from: number, to: number): number {
  const inside = (x: { at: number }): boolean => x.at >= from && x.at < to;
  const count = <T extends { at: number }>(list: readonly T[], ok: (x: T) => boolean = () => true): number => list.filter((x) => inside(x) && ok(x)).length;
  const n = (): number => {
    switch (t.kind) {
      case 'theme': { const id = THEME_IDS.indexOf(t.theme); return count(logs.solves, (s) => s.themes.includes(id)); }
      case 'opening': return count(logs.solves, (s) => s.opening === t.opening);
      case 'rated': return count(logs.solves, (s) => s.mode === 'rated');
      case 'daily': return new Set(logs.solves.filter((s) => inside(s) && s.day !== undefined).map((s) => s.day)).size;
      case 'review': return count(logs.reviews, (r) => !t.losses || r.lost);
      case 'mistakes': return count(logs.answers);
      case 'sprint': return count(logs.runs, (r) => r.mode === 'sprint');
      case 'ending': return [...logs.feats].some(([id, f]) => (id === `endgame-${t.ending}` || id.startsWith(`endgame-${t.ending}~`)) && inside(f) && f.last !== 'bad') ? 1 : 0;
      case 'habit': return habitCount(t.habit, logs.games.filter(inside), to);
    }
  };
  return Math.min(t.goal, n());
}

/** The share of a week that is done, with every task counting the same. */
export function weekShare(week: PlanWeek, logs: Logs, now: number): { share: number; done: number; of: number } {
  const parts = week.tasks.map((t) => doneOf(t, logs, week.from, Math.min(now, endOf(week))) / t.goal);
  return { share: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0, done: parts.filter((p) => p >= 1).length, of: parts.length };
}

// ---- today ----------------------------------------------------------------------------------------------------------

/** Minutes for one of each, roughly. */
const MINUTES: Record<Task['kind'], number> = { theme: 1, opening: 1, rated: 1, mistakes: 1, review: 6, ending: 8, sprint: 4, daily: 2, habit: 0 };
/** The most of each on one day. */
const PORTION: Record<Task['kind'], number> = { theme: 10, opening: 10, rated: 10, mistakes: 5, review: 1, ending: 1, sprint: 1, daily: 1, habit: 0 };

export interface TodayItem {
  task: Task;
  want: number;
  did: number;
}

/**
 * What to do today. It rests on what was done before midnight, so the list stays the same all day. Tasks that are
 * furthest behind come first, which brings a change from day to day.
 */
export function todayOf(week: PlanWeek, logs: Logs, now: number): TodayItem[] {
  const start = Math.max(week.from, midnightOf(now));
  const days = Math.max(1, Math.round((endOf(week) - midnightOf(now)) / DAY));
  const open = week.tasks.filter((t) => t.kind !== 'habit').map((task, i) => ({ task, i, before: doneOf(task, logs, week.from, start) })).filter((x) => x.before < x.task.goal);
  const left = open.reduce((s, x) => s + (x.task.goal - x.before) * MINUTES[x.task.kind], 0);
  const budget = Math.min(1.5 * week.minutes, Math.max(0.8 * week.minutes, left / days));
  const order = open.toSorted((a, b) => Number(b.task.kind === 'daily') - Number(a.task.kind === 'daily') || a.before / a.task.goal - b.before / b.task.goal || a.i - b.i);
  const out: TodayItem[] = [];
  let minutes = 0;
  for (const { task, before } of order) {
    if (minutes >= budget) break;
    const want = Math.min(task.goal - before, Math.max(PORTION[task.kind], Math.ceil((task.goal - before) / days)), Math.max(1, Math.ceil((budget - minutes) / MINUTES[task.kind])));
    minutes += want * MINUTES[task.kind];
    out.push({ task, want, did: Math.min(want, doneOf(task, logs, week.from, now) - before) });
  }
  return out;
}

// ---- making a week --------------------------------------------------------------------------------------------------------

export interface WeekInput {
  evidence: Evidence;
  findings: readonly Finding[];
  /** Minutes a day. */
  minutes: number;
  /** The focus of the week before. It steps back a little to let others have a turn. */
  before?: readonly string[];
  /** Endings that are done. */
  done: ReadonlySet<string>;
  /** Openings with puzzles of their own. */
  openings: ReadonlySet<string>;
  /** Own mistakes to train on, and own games without a review. */
  mistakes: number;
  waiting: { games: number; losses: number };
}

const PUZZLES_FOR: Record<Exclude<Theme, 'allowedMate' | 'kingSafety' | 'pawnStructure' | 'quiet' | 'missedMate'>, string> = {
  hanging: 'hangingPiece', fork: 'fork', pin: 'pin', skewer: 'skewer', discovered: 'discoveredAttack', backRank: 'backRankMate', trapped: 'trappedPiece', overloaded: 'overloading', removedGuard: 'capturingDefender',
};
const PHASE_THEMES: Record<SkillArea, string> = { opening: 'opening', middlegame: 'middlegame', endgame: 'endgame', tactics: 'crushing', defense: 'defensiveMove' };
const ENDGAME_THEMES: Record<EndgameKind, [theme: string, groups: EndingGroup[]]> = {
  pawn: ['pawnEndgame', ['pawns']], rook: ['rookEndgame', ['rooks']], minor: ['bishopEndgame', ['queens', 'mates']], queen: ['queenEndgame', ['queens']], mixed: ['endgame', ['rooks', 'pawns']],
};
/** Something to begin with when nothing stands out yet, by puzzle rating. */
const STARTERS: [below: number, themes: string[]][] = [
  [1100, ['mateIn1', 'hangingPiece', 'fork']], [1500, ['fork', 'pin', 'mateIn2']], [1900, ['discoveredAttack', 'deflection', 'rookEndgame']], [Infinity, ['quietMove', 'defensiveMove', 'zugzwang']],
];

/** Endings that are worth learning at this level. Studies are for fun, so no plan asks for them. */
export const endingsFor = (level: number, groups?: readonly EndingGroup[]): typeof ENDINGS[number][] =>
  ENDINGS.filter((e) => e.group !== 'studies' && (!groups || groups.includes(e.group)) && e.rating <= level + 250).sort((a, b) => a.rating - b.rating);

const fives = (n: number, least = 5, most = 40): number => Math.max(least, Math.min(most, 5 * Math.round(n / 5)));
const puzzles = (theme: string, minutes: number, why?: string): Task => ({ id: `theme:${theme}`, kind: 'theme', theme, goal: fives(minutes), ...(why ? { why } : {}) });
const habit = (name: Habit, goal: number, why: string): Task => ({ id: `habit:${name}`, kind: 'habit', habit: name, goal, why });

/** Tasks for one finding, with so many minutes for the week. */
function tasksFor(f: Finding, minutes: number, input: WeekInput, taken: Set<string>): Task[] {
  const level = input.evidence.puzzleRating;
  const why = f.id;
  /** The next ending that isn't done, preferring harder ones below the own level over the very first steps. */
  const ending = (groups?: readonly EndingGroup[]): Task[] => {
    const open = endingsFor(level, groups).filter((e) => !input.done.has(e.id) && !taken.has(e.id));
    const e = open.find((x) => x.rating >= level - 500) ?? open[0];
    if (!e) return [];
    taken.add(e.id);
    return [{ id: `ending:${e.id}`, kind: 'ending', ending: e.id, goal: 1, why }];
  };
  const withEnding = (theme: string, groups?: readonly EndingGroup[]): Task[] => {
    const first = ending(groups);
    return [...first, puzzles(theme, minutes - 8 * first.length, why)];
  };
  switch (f.area) {
    case 'convert': return [...withEnding('crushing', ['mates', 'queens']), habit('convert', 3, why)];
    case 'defend': return [puzzles('defensiveMove', minutes, why)];
    case 'clock': return [{ id: 'sprint', kind: 'sprint', goal: Math.max(1, Math.min(5, Math.round(minutes / 4))), why }, habit('clock', 5, why)];
    case 'early': return [puzzles(level < 1300 ? 'attackingF2F7' : 'openingTrap', minutes, why), habit('survive', 5, why)];
    case 'castle': return [puzzles('exposedKing', minutes, why), habit('castle', 5, why)];
    case 'opening': return input.openings.has(f.about!.opening!) ? [{ id: `opening:${f.about!.opening}`, kind: 'opening', opening: f.about!.opening!, goal: fives(minutes), why }] : [puzzles('opening', minutes, why)];
    case 'color': {
      const mine = rowsBy(input.evidence.games, (b) => (b.side === f.about!.color && familyIn(b) !== NO_NAME ? familyIn(b) : null)).find((r) => input.openings.has(r.key));
      return mine ? [{ id: `opening:${mine.key}`, kind: 'opening', opening: mine.key, goal: fives(minutes), why }] : [puzzles('opening', minutes, why)];
    }
    case 'ending': return withEnding(...ENDGAME_THEMES[f.about!.endgame!]);
    case 'tilt': return [habit('pause', 8, why)];
    case 'sessions': return [habit('short', 3, why)];
    case 'mated': return [puzzles(level < 1200 ? 'mateIn1' : level < 1700 ? 'mateIn2' : 'mateIn3', minutes / 2, why), puzzles('exposedKing', minutes / 2, why)];
    case 'phase': return f.about!.phase === 'endgame' ? withEnding('endgame') : [puzzles(PHASE_THEMES[f.about!.phase!], minutes, why)];
    case 'tactic': {
      const motif = f.about!.motif!;
      return [puzzles(motif === 'missedMate' ? (level < 1200 ? 'mateIn1' : level < 1700 ? 'mateIn2' : 'mateIn3') : PUZZLES_FOR[motif as keyof typeof PUZZLES_FOR] ?? 'crushing', minutes, why)];
    }
    case 'theme': return [puzzles(f.about!.theme!, minutes, why)];
    case 'basics': return [...ending(), ...(minutes >= 16 ? ending() : [])];
    case 'habit': case 'review': return [];
  }
}

/** How much less a finding counts that was the focus last week. */
const AGAIN = 0.7;
/** Shares of the time: the three points of focus, then reviews and puzzles of all kinds. */
const SHARES = { focus: [0.22, 0.16, 0.12], review: 0.24, rated: 0.16 } as const;

/** Three findings with the most to gain, each of another kind as long as there is one. */
export function focusOf(findings: readonly Finding[], before: readonly string[] = []): Finding[] {
  const list = weaknesses(findings).map((f) => ({ f, area: f.area, gain: before.includes(f.id) ? f.gain * AGAIN : f.gain })).sort(byNeed).map((x) => x.f);
  const out: Finding[] = [];
  for (const f of list) if (out.length < 3 && !out.some((o) => o.kind === f.kind)) out.push(f);
  for (const f of list) if (out.length < 3 && !out.some((o) => o.id === f.id || o.area === f.area)) out.push(f);
  return out.sort((a, b) => list.indexOf(a) - list.indexOf(b));
}

export function makeWeek(input: WeekInput): PlanWeek {
  const { evidence, minutes } = input;
  const total = minutes * 7;
  const focus = focusOf(input.findings, input.before);
  const taken = new Set<string>();
  const tasks: Task[] = [];
  const add = (t: Task): void => {
    const same = tasks.find((x) => x.id === t.id);
    if (same) same.goal = Math.max(same.goal, t.goal);
    else tasks.push(t);
  };
  focus.forEach((f, i) => tasksFor(f, total * SHARES.focus[i], input, taken).forEach(add));
  // Something to do for a beginner of whom nothing is known yet.
  const [, starters] = STARTERS.find(([below]) => evidence.puzzleRating < below)!;
  for (const theme of starters) if (tasks.filter((t) => t.kind === 'theme' || t.kind === 'opening' || t.kind === 'ending').length < 3) add(puzzles(theme, total * 0.14));
  const { games, losses } = input.waiting;
  const lost = losses >= 3;
  const reviews = Math.min(Math.max(1, Math.min(7, Math.round((total * SHARES.review) / MINUTES.review))), lost ? losses : games);
  /** Tasks that belong to every week serve a point of focus when it is about them. */
  const why = (area: 'review' | 'habit'): { why?: string } => (focus.some((f) => f.area === area) ? { why: area } : {});
  if (reviews > 0) add({ id: 'review', kind: 'review', losses: lost, goal: reviews, ...why('review') });
  if (input.mistakes >= 5) add({ id: 'mistakes', kind: 'mistakes', goal: Math.min(fives(total * 0.1, 5, 20), 5 * Math.floor(input.mistakes / 5)) });
  add({ id: 'rated', kind: 'rated', goal: fives(total * SHARES.rated, 10) });
  add({ id: 'daily', kind: 'daily', goal: minutes < 10 ? 3 : 5, ...why('habit') });
  return { from: evidence.now, focus, tasks, minutes };
}

const TACTICS = ['fork', 'pin', 'discoveredAttack', 'deflection', 'hangingPiece', 'skewer', 'sacrifice', 'intermezzo'];
/** Puzzles that serve a point of focus as well, for readers who want something else. */
function relatedThemes(f: Finding): readonly string[] {
  const endgame = f.about?.endgame ?? (f.about?.phase === 'endgame' ? 'mixed' : null);
  if (endgame) return { pawn: ['opposition', 'pawnRace', 'advancedPawn', 'zugzwang'], rook: ['endgame', 'queenRookEndgame', 'advancedPawn'], minor: ['knightEndgame', 'endgame', 'advancedPawn'], queen: ['queenRookEndgame', 'promotion', 'endgame'], mixed: ['rookEndgame', 'pawnEndgame', 'zugzwang', 'advancedPawn'] }[endgame];
  switch (f.about?.phase === 'opening' ? 'opening' : f.about?.phase === 'defense' ? 'defend' : f.area) {
    case 'convert': return ['advantage', 'endgame', 'promotion', 'queenRookMate'];
    case 'defend': return ['equality', 'perpetual', 'defensiveMove', 'intermezzo'];
    case 'clock': return ['mateIn1', 'hangingPiece', 'fork'];
    case 'early': case 'color': case 'opening': return ['openingTrap', 'opening', 'attackingF2F7', 'kingsideAttack'];
    case 'castle': case 'mated': return ['kingsideAttack', 'backRankMate', 'kingHunt', 'defensiveMove'];
    default: return TACTICS;
  }
}

/** Another task in place of one that doesn't suit the reader. It serves the same point of focus where there is one. */
export function swapTask(week: PlanWeek, id: string, input: WeekInput): PlanWeek {
  const old = week.tasks.find((t) => t.id === id);
  if (!old) return week;
  const used = new Set(week.tasks.map((t) => t.id));
  const level = input.evidence.puzzleRating;
  const goal = old.kind === 'theme' || old.kind === 'opening' ? old.goal : 10;
  const point = week.focus.find((f) => f.id === old.why);
  const [, starters] = STARTERS.find(([below]) => level < below)!;
  const endings = endingsFor(level).filter((e) => !input.done.has(e.id)).reverse().map((e): Task => ({ id: `ending:${e.id}`, kind: 'ending', ending: e.id, goal: 1 }));
  const same = (themes: readonly string[]): Task[] => themes.map((theme) => puzzles(theme, goal));
  const own = point ? [...(old.kind === 'ending' ? endings : []), ...same(relatedThemes(point))] : [];
  const others = point ? [] : weaknesses(input.findings).filter((f) => !week.focus.some((x) => x.id === f.id)).flatMap((f) => tasksFor(f, goal, input, new Set())).filter((t) => t.kind !== 'habit');
  const ideas: Task[] = [...own, ...others, ...same(starters), ...endings.slice(0, 1), { id: 'sprint', kind: 'sprint', goal: 2 }, ...same(TACTICS), ...same(['mateIn2', 'endgame', 'defensiveMove'])];
  const found = ideas.find((t) => !used.has(t.id));
  if (!found) return week;
  const { why: _, ...next } = found;
  return { ...week, tasks: week.tasks.map((t) => (t.id === id ? { ...next, ...(old.why ? { why: old.why } : {}) } as Task : t)) };
}

/** The name of an ending where nothing around it says what it is: "Mate with a rook", not "Rook". */
export function endingName(id: string): string {
  const e = endingOf(id);
  if (!e || e.group !== 'mates') return e?.name ?? id;
  const men = e.name.charAt(0).toLowerCase() + e.name.slice(1);
  return `Mate with ${/ and |^two /.test(men) ? '' : 'a '}${men}`;
}
