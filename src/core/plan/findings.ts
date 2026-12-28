/**
 * What stands out in the reader's games and puzzles, good and bad. Each finding compares a number with what is usual at this
 * level, or with what the ratings promise, and says roughly how many points in 100 games there are to gain.
 */
import { levelIn, type Brief, type EndgameKind, type Origin } from '../stats/brief';
import { castleOf, clockStats, edgeOf, endgameRows, familyIn, leadRows, moodsOf, NO_NAME, openingLines, rowsBy, scoreFor, sessionsOf, sessionStats, weightOf, type Mood, type Score } from '../stats/career';
import { areaRows, reviewedOf, tacticRows, type MyGame } from '../stats/insights';
import { usually, type UsualName } from '@/config/usual';
import type { Theme } from '../coach/ideas';
import { percent, plural } from '../plural';
import { themeResults, type Solve } from '../puzzles/log';
import { isMotif, themeInfo } from '../puzzles/themes';
import type { SkillArea } from '../review/types';
import { daysBetween } from '../training/schedule';
import type { ColorChar, SpeedClass } from '../types';

export type Area = 'convert' | 'defend' | 'clock' | 'early' | 'castle' | 'color' | 'opening' | 'ending' | 'tilt' | 'sessions' | 'mated' | 'phase' | 'tactic' | 'theme' | 'habit' | 'review' | 'basics';
/** Findings of one kind don't fill a plan on their own. */
export type Kind = 'openings' | 'tactics' | 'endgames' | 'clock' | 'head' | 'king' | 'practice';

export interface Finding {
  /** Unique, and the same next week: "opening:w:Sicilian Defense". */
  id: string;
  area: Area;
  kind: Kind;
  /** Points in 100 games that are there to gain. Below zero for strengths. */
  gain: number;
  title: string;
  text: string;
  /** The two numbers behind it, for a picture. */
  compare?: { own: number; usual: number; unit: '%' | 'points' | 'Elo'; what: string; than: string };
  /** What the tasks need to know. */
  about?: { theme?: string; motif?: Theme; opening?: string; color?: ColorChar; endgame?: EndgameKind; phase?: SkillArea; speed?: SpeedClass };
}

export interface Evidence {
  now: number;
  /** Oldest first. */
  games: readonly Brief[];
  /** Own level on the scale of the usual numbers. */
  level: number;
  /** Games in the library, for what only reviews know. */
  reviewed: readonly MyGame[];
  solves: readonly Solve[];
  puzzleRating: number;
  /** Endings for this level, and how many of them are done. */
  endings: { done: number; of: number };
}

const YEAR = 365 * 86_400_000;
const NEWEST = 500;
/** Games for a level. */
const LEVEL_GAMES = 20;
const PUBLIC: readonly Origin[] = ['chesscom', 'lichess', 'other'];

/** The games that say how someone plays now: the last year's against people. */
export function gamesThatCount(list: readonly Brief[], now: number): Brief[] {
  const people = list.filter((b) => PUBLIC.includes(b.from) && b.at > now - YEAR).slice(-NEWEST);
  return people.length >= 10 ? people : list.slice(-NEWEST);
}

/** The speed that was played most in the last games. */
export function usualSpeed(list: readonly Brief[]): SpeedClass | null {
  const by = new Map<SpeedClass, number>();
  for (const b of list.slice(-150)) by.set(b.speed, (by.get(b.speed) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** The own level on the scale of the usual numbers, from the latest games at the usual speed. Null without ratings. */
export function levelOfPlayer(list: readonly Brief[]): number | null {
  const speed = usualSpeed(list);
  const known = list.filter((b) => b.speed === speed).slice(-LEVEL_GAMES).flatMap((b) => levelIn(b) ?? []);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

const games = (n: number): string => plural(n, 'game');
/** Fewer games say less, so what they show counts less. */
const trust = (n: number): number => n / (n + 20);
/** Differences smaller than this many times what chance does are left out. */
const NOTABLE = 1;
/** Fewest games for a statement. */
const MIN = 8;

const SPEED_WORDS: Record<SpeedClass, string> = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily', unknown: 'untimed' };
const FLAGS: Partial<Record<SpeedClass, [UsualName, UsualName]>> = { bullet: ['flagBullet', 'firstBullet'], blitz: ['flagBlitz', 'firstBlitz'], rapid: ['flagRapid', 'firstRapid'] };

export const ENDGAME_WORDS: Record<EndgameKind, string> = { pawn: 'Pawn endings', rook: 'Rook endings', minor: 'Bishop and knight endings', queen: 'Queen endings', mixed: 'Endings with several pieces' };
/** How the themes of the coach are called when there are many of them. */
export const MANY: Partial<Record<Theme, string>> = {
  missedMate: 'Checkmates', hanging: 'Loose pieces', fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discovered: 'Discovered attacks', backRank: 'The back rank',
  trapped: 'Trapped pieces', overloaded: 'Overloaded defenders', removedGuard: 'Removed defenders',
};
const PHASE_WORDS: Record<SkillArea, string> = { opening: 'the opening', middlegame: 'the middlegame', endgame: 'the endgame', tactics: 'tactical positions', defense: 'defence' };
const PHASE_TITLES: Record<SkillArea, string> = { opening: 'Your opening moves', middlegame: 'Your middlegame', endgame: 'Your endgame', tactics: 'Sharp positions', defense: 'Defending' };

type Maker = (e: Evidence) => Finding[];

/** A share of points in some games against the usual share there. */
function shareFinding(e: Evidence, s: Score, usual: number, base: Pick<Finding, 'id' | 'area' | 'kind'>, words: { good: string; bad: string; text: string; what: string }): Finding[] {
  const gap = usual - s.share;
  if (s.games < MIN || weightOf(gap, s.games) < NOTABLE) return [];
  return [{
    ...base, gain: (100 * gap * s.games * trust(s.games)) / e.games.length, title: gap > 0 ? words.bad : words.good, text: words.text,
    compare: { own: s.share * 100, usual: usual * 100, unit: '%', what: words.what, than: 'usual at your level' },
  }];
}

const convert: Maker = (e) => {
  const { ahead } = leadRows(e.games);
  const usual = usually('ahead', e.level);
  return shareFinding(e, ahead, usual, { id: 'convert', area: 'convert', kind: 'endgames' }, {
    bad: 'Win the games you are winning', good: 'You bring your wins home', what: 'Points when three pawns ahead',
    text: `You were three pawns ahead or more in ${games(ahead.games)} and took ${percent(ahead.share)} of the points. At your level ${percent(usual)} is usual.`,
  });
};

const defend: Maker = (e) => {
  const { behind } = leadRows(e.games);
  const usual = usually('behind', e.level);
  return shareFinding(e, behind, usual, { id: 'defend', area: 'defend', kind: 'tactics' }, {
    bad: 'Make it harder for them to win', good: 'You are hard to finish off', what: 'Points when three pawns behind',
    text: `You were three pawns behind or more in ${games(behind.games)} and still took ${percent(behind.share)} of the points. At your level ${percent(usual)} is usual.`,
  });
};

/** A share of games in which something happened, against the usual share. `worth` is what each of them costs in points. */
function rateFinding(n: number, of: number, usual: number, worth: number, base: Pick<Finding, 'id' | 'area' | 'kind' | 'about'>, words: { good?: string; bad: string; text: string; what: string }): Finding[] {
  if (of < 2 * MIN) return [];
  const own = n / of;
  const gap = own - usual;
  // The spread of a share, not of a score.
  const chance = Math.sqrt((usual * (1 - usual)) / of);
  if (Math.abs(gap) / chance < 1.2 || (gap < 0 && !words.good)) return [];
  return [{
    ...base, gain: 100 * gap * worth * trust(of), title: gap > 0 ? words.bad : words.good!, text: words.text,
    compare: { own: own * 100, usual: usual * 100, unit: '%', what: words.what, than: 'usual at your level' },
  }];
}

const clock: Maker = (e) => {
  const speed = usualSpeed(e.games);
  const names = speed && FLAGS[speed];
  if (!speed || !names) return [];
  const list = e.games.filter((b) => b.speed === speed);
  const c = clockStats(list);
  const usual = usually(names[0], e.level);
  const [first] = c.spent;
  const slow = first !== null && first > 1.25 * usually(names[1], e.level);
  return rateFinding(c.thrown, list.length, usual, 0.5, { id: 'clock', area: 'clock', kind: 'clock', about: { speed } }, {
    bad: 'Lose fewer games on time', good: 'You keep an eye on the clock', what: 'Games lost only on the clock',
    text: `${percent(c.thrown / list.length)} of your ${SPEED_WORDS[speed]} games were lost on time without being lost on the board. At your level ${percent(usual)} is usual.`
      + (slow ? ` Your first ten moves take ${percent(first)} of the time, and ${percent(usually(names[1], e.level))} is usual.` : ''),
  });
};

const early: Maker = (e) => {
  const n = e.games.filter((b) => b.outcome === 'loss' && b.moves <= 20 && b.end !== 'left').length;
  const usual = usually('quickLoss', e.level);
  return rateFinding(n, e.games.length, usual, 0.4, { id: 'early', area: 'early', kind: 'openings' }, {
    bad: 'Get through the opening', good: 'You seldom lose early', what: 'Games lost within 20 moves',
    text: `You lost ${percent(n / e.games.length)} of your games within 20 moves. At your level ${percent(usual)} is usual.`,
  });
};

const mated: Maker = (e) => {
  const losses = e.games.filter((b) => b.outcome === 'loss');
  const n = losses.filter((b) => b.end === 'mate').length;
  const usual = usually('mated', e.level);
  return rateFinding(n, losses.length, usual, (0.3 * losses.length) / Math.max(1, e.games.length), { id: 'mated', area: 'mated', kind: 'king' }, {
    bad: 'Look after your king', good: 'Your king is safe', what: 'Losses that end in checkmate',
    text: `${percent(n / Math.max(1, losses.length))} of your losses end in checkmate. At your level ${percent(usual)} is usual.`,
  });
};

const castle: Maker = (e) => {
  const list = e.games.filter((b) => castleOf(b));
  const soon = scoreFor(list.filter((b) => castleOf(b) === 'soon'));
  const rest = scoreFor(list.filter((b) => castleOf(b) !== 'soon'));
  if (soon.games < MIN || rest.games < MIN) return [];
  const own = soon.games / list.length;
  const usual = usually('castledSoon', e.level);
  const helps = Math.min(0.15, soon.share - rest.share);
  // Only worth saying when it shows in the reader's own results.
  if (own > usual - 0.06 || helps < 0.03) return [];
  return [{
    id: 'castle', area: 'castle', kind: 'king', gain: 100 * (usual - own) * helps * trust(list.length), title: 'Castle earlier',
    text: `You castle by move 10 in ${percent(own)} of your games, and ${percent(usual)} is usual. When you do, you score ${percent(soon.share)}. Otherwise it is ${percent(rest.share)}.`,
    compare: { own: own * 100, usual: usual * 100, unit: '%', what: 'Games with castling by move 10', than: 'usual at your level' },
  }];
};

/** White usually scores this much better than Black. */
const FIRST_MOVE = 0.03;
const color: Maker = (e) => {
  const [white, black] = (['w', 'b'] as const).map((side) => scoreFor(e.games.filter((b) => b.side === side)));
  if (white.games < 2 * MIN || black.games < 2 * MIN) return [];
  const gap = edgeOf(white) - edgeOf(black) - FIRST_MOVE;
  const fewer = Math.min(white.games, black.games);
  if (Math.abs(gap) < 0.05 || weightOf(gap, fewer) < 1.5) return [];
  const weak = gap > 0 ? 'b' : 'w';
  const [own, other] = weak === 'b' ? [black, white] : [white, black];
  return [{
    id: `color:${weak}`, area: 'color', kind: 'openings', gain: 100 * Math.abs(gap) * 0.25 * trust(fewer), title: weak === 'b' ? 'Playing Black' : 'Playing White',
    text: `You score ${percent(own.share)} with ${weak === 'b' ? 'Black' : 'White'} and ${percent(other.share)} with ${weak === 'b' ? 'White' : 'Black'}. White usually does better by 3 points in 100.`,
    compare: { own: own.share * 100, usual: other.share * 100, unit: '%', what: weak === 'b' ? 'Points with Black' : 'Points with White', than: weak === 'b' ? 'with White' : 'with Black' }, about: { color: weak },
  }];
};

/** Compares points with what the ratings promise. */
function edgeFinding(e: Evidence, s: Score, least: number, base: Pick<Finding, 'id' | 'area' | 'kind' | 'about'>, title: string, where: string): Finding[] {
  const edge = edgeOf(s);
  if (s.games < MIN || Math.abs(edge) < least || weightOf(edge, s.games) < NOTABLE) return [];
  const usual = s.share - edge;
  return [{
    ...base, gain: (-100 * edge * s.games * trust(s.games)) / e.games.length, title,
    text: `You scored ${percent(s.share)} in ${games(s.games)} ${where}. ${s.expected === null ? 'Even would be 50%.' : `Going by the ratings it would be ${percent(usual)}.`}`,
    compare: { own: s.share * 100, usual: usual * 100, unit: '%', what: title, than: s.expected === null ? 'even' : 'going by the ratings' },
  }];
}

const opening: Maker = (e) => (['w', 'b'] as const).flatMap((side) => openingLines(e.games, side).filter((r) => r.key !== NO_NAME).flatMap((r) =>
  edgeFinding(e, r, 0.07, { id: `opening:${side}:${r.key}`, area: 'opening', kind: 'openings', about: { opening: r.key, color: side } }, `${r.key} with ${side === 'w' ? 'White' : 'Black'}`, `with the ${r.key} as ${side === 'w' ? 'White' : 'Black'}`)));

const ending: Maker = (e) => endgameRows(e.games).flatMap((r) =>
  edgeFinding(e, r, 0.06, { id: `ending:${r.key}`, area: 'ending', kind: 'endgames', about: { endgame: r.key } }, ENDGAME_WORDS[r.key], `with ${ENDGAME_WORDS[r.key].toLowerCase()}`));

const tilt: Maker = (e) => {
  const moods = moodsOf(sessionsOf(e.games));
  const after = (...wanted: Mood[]): Score => scoreFor(e.games.filter((b) => moods.has(b) && wanted.includes(moods.get(b)!)));
  const [lost, won] = [after('loss', 'losses'), after('win')];
  if (lost.games < 2 * MIN || won.games < 2 * MIN) return [];
  const usual = usually('afterWin', e.level) - usually('afterLoss', e.level);
  const gap = edgeOf(won) - edgeOf(lost) - usual;
  if (gap < 0.05 || weightOf(gap, Math.min(lost.games, won.games)) < NOTABLE) return [];
  return [{
    id: 'tilt', area: 'tilt', kind: 'head', gain: (100 * gap * lost.games * trust(lost.games)) / e.games.length, title: 'Take a break after a loss',
    text: `In the game right after a loss you score ${percent(lost.share)}. After a win it is ${percent(won.share)}.`,
    compare: { own: lost.share * 100, usual: won.share * 100, unit: '%', what: 'Points right after a loss', than: 'after a win' },
  }];
};

const sessions: Maker = (e) => {
  const { places } = sessionStats(e.games);
  const late = places.find((p) => p.key === '7th and later');
  const first = places.find((p) => p.key === '1st');
  if (!late || !first || late.games < 2 * MIN || first.games < 2 * MIN) return [];
  const gap = edgeOf(first) - edgeOf(late);
  if (gap < 0.05 || weightOf(gap, Math.min(late.games, first.games)) < NOTABLE) return [];
  return [{
    id: 'sessions', area: 'sessions', kind: 'head', gain: (100 * gap * late.games * trust(late.games)) / e.games.length, title: 'Play shorter sessions',
    text: `From the seventh game in a row on you score ${percent(late.share)}. In the first game it is ${percent(first.share)}.`,
    compare: { own: late.share * 100, usual: first.share * 100, unit: '%', what: 'Points from the seventh game on', than: 'in the first game' },
  }];
};

/** A gap of one point of accuracy in all moves is worth about this many points in 100 games. */
const ACCURACY_WORTH = 4;
const phase: Maker = (e) => {
  const reviewed = reviewedOf(e.reviewed);
  if (reviewed.length < 3) return [];
  const all = areaRows(e.reviewed);
  const moves = reviewed.reduce((s, g) => s + g.mine.moves, 0);
  return all.filter((a) => a.enough && Math.abs(a.usual - a.accuracy) >= 1.5).map((a) => ({
    id: `phase:${a.area}`, area: 'phase', kind: a.area === 'opening' ? 'openings' : a.area === 'endgame' ? 'endgames' : 'tactics',
    gain: (a.usual - a.accuracy) * ACCURACY_WORTH * Math.min(1, a.moves / moves) * trust(reviewed.length * 2), title: PHASE_TITLES[a.area],
    text: `Over ${games(reviewed.length)} with a review your accuracy in ${PHASE_WORDS[a.area]} was ${a.accuracy.toFixed(1)}. For your play as a whole, ${a.usual.toFixed(1)} would be usual.`,
    compare: { own: a.accuracy, usual: a.usual, unit: 'points', what: `Accuracy in ${PHASE_WORDS[a.area]}`, than: 'usual for you' }, about: { phase: a.area },
  }));
};

/** An overlooked tactic costs about 0.2 points, and a quarter of them could be seen with practice. */
const TACTIC_WORTH = 5;
const tactic: Maker = (e) => {
  const reviewed = reviewedOf(e.reviewed);
  if (reviewed.length < 3) return [];
  return tacticRows(e.reviewed).filter((r) => MANY[r.theme] && r.missed + r.allowed >= 3).map((r) => ({
    id: `tactic:${r.theme}`, area: 'tactic', kind: 'tactics', gain: (TACTIC_WORTH * (r.missed + r.allowed) * trust(reviewed.length * 2)) / reviewed.length, title: MANY[r.theme]!,
    text: `In ${games(reviewed.length)} with a review you overlooked ${r.missed || 'none'} of your own chances and allowed ${r.allowed || 'none'} to your opponents.`, about: { motif: r.theme },
  }));
};

/** Tries needed before a theme says something. */
const TRIES = 6;
const theme: Maker = (e) => [...themeResults(e.solves, e.puzzleRating).values()].filter((r) => r.n >= TRIES && isMotif(r.theme) && Math.abs(r.level - e.puzzleRating) >= 120).map((r) => {
  const { name } = themeInfo(r.theme);
  return {
    id: `theme:${r.theme}`, area: 'theme', kind: 'tactics', gain: Math.max(-3, Math.min(3, (e.puzzleRating - r.level) / 100)) * trust(3 * r.n), title: `Puzzles: ${name.charAt(0).toLowerCase()}${name.slice(1)}`,
    text: `You solved ${r.solved} of ${r.n}, like someone rated about ${r.level}. Your puzzle rating is ${Math.round(e.puzzleRating)}.`,
    compare: { own: r.level, usual: e.puzzleRating, unit: 'Elo', what: `Level in puzzles of this kind`, than: 'your puzzle rating' }, about: { theme: r.theme },
  };
});

const HABIT_DAYS = 14;
const habit: Maker = (e) => {
  const days = new Set(e.solves.map((s) => daysBetween(s.at, e.now)).filter((d) => d < HABIT_DAYS)).size;
  if (days >= 10) return [{ id: 'habit', area: 'habit', kind: 'practice', gain: -2, title: 'You practise often', text: `You solved puzzles on ${days} of the last ${HABIT_DAYS} days.` }];
  return days >= 5 ? [] : [{
    id: 'habit', area: 'habit', kind: 'practice', gain: 2 - days * 0.3, title: 'Practise a little every day',
    text: `${days ? `You solved puzzles on ${plural(days, 'day')}` : 'You solved no puzzles'} in the last two weeks. A little every day sticks better than a lot at once.`,
  }];
};

const LAST_GAMES = 20;
const review: Maker = (e) => {
  const last = e.reviewed.slice(-LAST_GAMES);
  const waiting = last.filter((g) => g.outcome === 'loss' && (g.game.review.state !== 'done' || !g.game.review.seen)).length;
  return waiting < 3 ? [] : [{
    id: 'review', area: 'review', kind: 'practice', gain: 1 + waiting * 0.15, title: 'Look at your losses',
    text: `${waiting} of your last ${games(last.length)} are losses that you haven't looked at yet. They show best what to work on.`,
  }];
};

const basics: Maker = (e) => (e.endings.of - e.endings.done < 2 ? [] : [{
  id: 'basics', area: 'basics', kind: 'endgames', gain: 1 + (1 - e.endings.done / e.endings.of), title: 'Endings for your level',
  text: `You have played ${e.endings.done || 'none'} of the ${e.endings.of} endings that fit your level to the end.`,
}]);

const ALWAYS: Maker[] = [theme, habit, review, basics];
const FROM_GAMES: Maker[] = [convert, defend, clock, early, castle, color, opening, ending, tilt, sessions, mated];

/** Everything that stands out, with the most to gain first and the strengths last. */
export function findingsIn(e: Evidence): Finding[] {
  const makers = [...(e.games.length >= 2 * MIN ? FROM_GAMES : []), phase, tactic, ...ALWAYS];
  return makers.flatMap((make) => make(e)).sort((a, b) => b.gain - a.gain);
}

/** Good for everybody. What the reader's own games show comes first, however much there is to gain from these. */
export const GENERAL: ReadonlySet<Area> = new Set(['habit', 'review', 'basics']);
export const byNeed = (a: Pick<Finding, 'area' | 'gain'>, b: Pick<Finding, 'area' | 'gain'>): number => Number(GENERAL.has(a.area)) - Number(GENERAL.has(b.area)) || b.gain - a.gain;
/** What to work on, the most important first. */
export const weaknesses = (list: readonly Finding[]): Finding[] => list.filter((f) => f.gain > 0).sort(byNeed);
/** Best first. */
export const strengths = (list: readonly Finding[]): Finding[] => list.filter((f) => f.gain < 0).reverse();

/** Opening families that the reader meets most, for a plan without anything that stands out. */
export const usualOpenings = (list: readonly Brief[]): string[] => rowsBy(list, (b) => (familyIn(b) === NO_NAME ? null : familyIn(b))).map((r) => r.key);
