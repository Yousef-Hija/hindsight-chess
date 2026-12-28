/** Names for the groups of games on the statistics pages, and one plain sentence for each chart. */
import { usually, type UsualName } from '@/config/usual';
import { percent, plural } from '../plural';
import type { SpeedClass } from '../types';
import type { EndgameKind, Ending, Origin } from './brief';
import {
  edgeOf, GAPS, NO_NAME, SOON, weightBetween, weightOf, type castleOf, type ClockStats, type daytimeOf, type Gap, type HourCell, type lengthOf, type Mood, type MonthRow, type PlayDay, type PLACES, type queensOf,
  type RatingLine, type Row, type Score, type SessionStats, type Streaks, type weekdayOf,
} from './career';
import type { Man, STAGE_NAMES } from './digest';
import { IN_SPEED, SPEED_NAMES } from './findings';
import type { ErrorRow } from './insights';

/** What stands beside a bar, and the same in the middle of a sentence: "You score best in the evening". */
export type Names<K extends string> = Record<K, [label: string, inside: string]>;

export const SIDE_NAMES: Names<'w' | 'b'> = { w: ['White', 'with White'], b: ['Black', 'with Black'] };
export const GAP_NAMES: Names<Gap> = {
  'much weaker': ['Much weaker', 'against much weaker players'], weaker: ['Weaker', 'against weaker players'], equal: ['About equal', 'against equal players'],
  stronger: ['Stronger', 'against stronger players'], 'much stronger': ['Much stronger', 'against much stronger players'],
};
export const LENGTH_NAMES: Names<ReturnType<typeof lengthOf>> = {
  '1 to 15': ['1 to 15 moves', 'in games of up to 15 moves'], '16 to 25': ['16 to 25', 'in games of 16 to 25 moves'], '26 to 35': ['26 to 35', 'in games of 26 to 35 moves'],
  '36 to 50': ['36 to 50', 'in games of 36 to 50 moves'], '51 and more': ['51 and more', 'in games of more than 50 moves'],
};
export const DAYTIME_NAMES: Names<NonNullable<ReturnType<typeof daytimeOf>>> = {
  night: ['Night, 0 to 6', 'at night'], morning: ['Morning, 6 to 12', 'in the morning'], afternoon: ['Afternoon, 12 to 18', 'in the afternoon'], evening: ['Evening, 18 to 24', 'in the evening'],
};
export const WEEKDAY_NAMES: Names<NonNullable<ReturnType<typeof weekdayOf>>> = {
  Mon: ['Monday', 'on Mondays'], Tue: ['Tuesday', 'on Tuesdays'], Wed: ['Wednesday', 'on Wednesdays'], Thu: ['Thursday', 'on Thursdays'], Fri: ['Friday', 'on Fridays'], Sat: ['Saturday', 'on Saturdays'], Sun: ['Sunday', 'on Sundays'],
};
export const PLACE_NAMES: Names<(typeof PLACES)[number]> = {
  '1st': ['1st game', 'in the first game'], '2nd and 3rd': ['2nd and 3rd', 'in the second and third game'], '4th to 6th': ['4th to 6th', 'in the fourth to sixth game'], '7th and later': ['7th and later', 'from the seventh game on'],
};
export const MOOD_NAMES: Names<Mood> = { first: ['First of a session', 'in the first game of a session'], win: ['After a win', 'after a win'], loss: ['After a loss', 'after a loss'], losses: ['After two losses', 'after two losses in a row'] };
export const CASTLE_NAMES: Names<NonNullable<ReturnType<typeof castleOf>>> = { soon: [`By move ${SOON}`, `when you castle by move ${SOON}`], later: ['Later', 'when you castle later'], never: ['Never', 'when you don\'t castle'] };
export const WING_NAMES: Names<'k' | 'q'> = { k: ['Short, kingside', 'when you castle short'], q: ['Long, queenside', 'when you castle long'] };
export const QUEEN_NAMES: Names<NonNullable<ReturnType<typeof queensOf>>> = {
  early: ['Traded by move 20', 'when the queens leave by move 20'], later: ['Traded later', 'when the queens leave later'], stayed: ['Still on the board', 'when the queens stay on'],
};
export const ENDGAME_NAMES: Names<EndgameKind> = {
  pawn: ['Kings and pawns', 'in pawn endings'], rook: ['Rooks', 'in rook endings'], minor: ['Bishops and knights', 'in endings with bishops and knights'], queen: ['Queens', 'in queen endings'], mixed: ['Several pieces', 'in endings with several pieces'],
};
export const SPEED_WORDS = Object.fromEntries((Object.keys(SPEED_NAMES) as SpeedClass[]).map((s) => [s, [SPEED_NAMES[s], IN_SPEED[s]]])) as Names<SpeedClass>;
/** How a game ended, for the winner, the loser and in a draw. */
export const END_NAMES: Record<Ending, string> = {
  mate: 'Checkmate', resign: 'Resignation', time: 'Out of time', left: 'Left the game', stalemate: 'Stalemate', repetition: 'Repetition', agreed: 'Agreement', bare: 'Too few pieces', fifty: '50 moves without progress', other: 'Another way',
};
export const ORIGIN_NAMES: Record<Origin, string> = { chesscom: 'Chess.com', lichess: 'Lichess', here: 'Against the engine', other: 'Elsewhere' };
export const MAN_NAMES: Record<Man, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

/** Fewest games in a group for a word about it. */
export const ENOUGH = 8;
/** How sure a difference has to be before it is called one. See `weightOf`. Chance alone gets this far one time in eight. */
const SURE = 1.5;
/** The same for the best against the worst of many groups. The more there are, the further apart chance puts them. */
const sureBetween = (groups: number): number => SURE + 0.62 * Math.log(groups - 1);
/** The same for the one of many groups that differs most from what was to be expected. */
const sureAmong = (groups: number): number => SURE + 0.41 * Math.log(groups);
/** Shares closer than this are as good as equal. */
const ALIKE = 0.06;
export const FEW = 'Too few games to compare yet.';

/** The best and the worst group, when the difference is more than chance and holds against the ratings as well. */
export function extremes<K extends string>(rows: readonly Row<K>[], names: Names<K>, same = 'No real differences. What you see here can be chance.'): string {
  const known = rows.filter((r) => r.games >= ENOUGH);
  if (known.length < 2) return FEW;
  const by = known.toSorted((a, b) => b.share - a.share);
  const [best, worst] = [by[0], by.at(-1)!];
  if (weightBetween(best, worst) < sureBetween(known.length) || edgeOf(best) - edgeOf(worst) < (best.share - worst.share) / 2) return same;
  return `You score best ${names[best.key][1]} (${percent(best.share)}) and worst ${names[worst.key][1]} (${percent(worst.share)}).`;
}

const sum = (rows: readonly Score[]): { games: number; edge: number } => {
  const games = rows.reduce((n, r) => n + r.games, 0);
  return { games, edge: games ? rows.reduce((n, r) => n + edgeOf(r) * r.games, 0) / games : 0 };
};

/** Results against what the ratings promise. */
export function expectationFinding(s: Score): string {
  if (s.expected === null || s.got === null) return `${percent(s.share)} of the points in ${plural(s.games, 'game')}.`;
  const edge = edgeOf(s);
  if (weightOf(edge, s.games) < SURE) return `You score ${percent(s.share)}, about what the ratings promise.`;
  return `You score ${percent(s.share)}. Going by the ratings it would be ${percent(s.expected + s.share - s.got)}.`;
}

export function colorFinding(rows: readonly Row<'w' | 'b'>[]): string {
  const [w, b] = (['w', 'b'] as const).map((k) => rows.find((r) => r.key === k));
  if (!w || !b || w.games < ENOUGH || b.games < ENOUGH) return FEW;
  return `You score ${percent(w.share)} with White and ${percent(b.share)} with Black. White usually does better by 3 points in 100.`;
}

export function gapFinding(rows: readonly Row<Gap>[]): string {
  if (rows.reduce((n, r) => n + r.games, 0) < 2 * ENOUGH) return FEW;
  const [weaker, stronger] = [sum(rows.filter((r) => GAPS.indexOf(r.key) < 2)), sum(rows.filter((r) => GAPS.indexOf(r.key) > 2))];
  const say = (s: { games: number; edge: number }): number => (s.games >= ENOUGH && weightOf(s.edge, s.games) >= SURE ? Math.sign(s.edge) : 0);
  const [down, up] = [say(weaker), say(stronger)];
  if (up > 0 && down < 0) return 'You surprise stronger players, but give away points against weaker ones.';
  if (up > 0) return 'Against stronger players you score more than the ratings promise.';
  if (down < 0) return 'Against weaker players you score less than the ratings promise.';
  if (up < 0) return 'Against stronger players you score less than the ratings promise.';
  if (down > 0) return 'Against weaker players you score more than the ratings promise.';
  return 'You score about what the ratings promise, whoever you play.';
}

/** "Mostly you give checkmate (52%)." */
export function endFinding(rows: readonly { end: Ending; n: number }[], outcome: 'win' | 'draw' | 'loss'): string {
  const all = rows.reduce((n, r) => n + r.n, 0);
  if (!all) return outcome === 'win' ? 'No wins in these games.' : outcome === 'loss' ? 'No losses in these games.' : 'No draws in these games.';
  const top = rows[0];
  const share = top.n / all;
  return `${share > 0.5 ? 'Mostly' : 'Most often'} ${END_WORDS[outcome][top.end] ?? 'they end another way'} (${percent(share)}).`;
}
const END_WORDS: Record<'win' | 'draw' | 'loss', Partial<Record<Ending, string>>> = {
  win: { mate: 'you give checkmate', resign: 'they resign', time: 'their time runs out', left: 'they leave the game' },
  loss: { mate: 'you are checkmated', resign: 'you resign', time: 'your time runs out', left: 'you leave the game' },
  draw: { stalemate: 'it is stalemate', repetition: 'the moves repeat', agreed: 'you agree on it', bare: 'too few pieces are left', fifty: 'nothing happens for 50 moves', time: 'time runs out with too few pieces left to win' },
};

/** The openings that go best and worst, with a sentence for each that is more than chance. */
function openingsApart(rows: readonly Row[]): { best: Row; worst: Row; parts: string[] } | null {
  const known = rows.filter((r) => r.key !== NO_NAME && r.games >= ENOUGH);
  if (known.length < 2) return null;
  // A few lucky games say less than many, so what counts is how far a result is from chance.
  const by = known.map((r) => ({ r, sure: Math.sign(edgeOf(r)) * weightOf(edgeOf(r), r.games) })).sort((a, b) => b.sure - a.sure);
  const [best, worst, sure] = [by[0], by.at(-1)!, sureAmong(known.length)];
  const parts: string[] = [];
  if (best.sure >= sure) parts.push(`Best for you: ${best.r.key} (${percent(best.r.share)}).`);
  if (worst.sure <= -sure) parts.push(`${parts.length ? 'It goes' : 'Things go'} worst in the ${worst.r.key} (${percent(worst.r.share)}).`);
  return { best: best.r, worst: worst.r, parts };
}

/** What stands out among the openings, or nothing. */
export const notableOpenings = (rows: readonly Row[]): string => openingsApart(rows)?.parts.join(' ') ?? '';

export function openingLineFinding(rows: readonly Row[], side: 'w' | 'b'): string {
  const apart = openingsApart(rows);
  if (!apart) return 'Play an opening eight times or more to compare it with others.';
  const { best, worst, parts } = apart;
  if (parts.length) return parts.join(' ');
  if (edgeOf(best) - edgeOf(worst) < ALIKE) return `You do about equally well in all your openings with ${side === 'w' ? 'White' : 'Black'}.`;
  return `So far it goes best in the ${best.key} (${percent(best.share)}) and worst in the ${worst.key} (${percent(worst.share)}). That can still be chance.`;
}

/** What someone plays on the first move. */
export function firstMoveFinding(rows: readonly Row[], side: 'w' | 'b'): string {
  const all = rows.reduce((n, r) => n + r.games, 0);
  if (!all) return 'No games with this colour.';
  if (side === 'w') return `You open with ${rows[0].key} in ${percent(rows[0].games / all)} of your games.`;
  const [move, reply] = rows[0].key.split(' ');
  const against = rows.filter((r) => r.key.startsWith(`${move} `)).reduce((n, r) => n + r.games, 0);
  return `Against 1. ${move} you answer ${reply} in ${percent(rows[0].games / against)} of your games.`;
}

// ---- when ---------------------------------------------------------------------------------------------------------

/** "14:00" */
export const hourName = (hour: number): string => `${hour}:00`;
const LONG_DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'] as const;

/** When most games are played, in blocks of three hours on any day. */
export function hourFinding(cells: readonly HourCell[]): string {
  const all = cells.reduce((n, c) => n + c.games, 0);
  if (all < ENOUGH) return 'Too few games to see a habit yet.';
  const at = Array.from({ length: 24 }, (_, h) => cells.filter((c) => c.hour === h).reduce((n, c) => n + c.games, 0));
  const block = at.map((n, h) => n + at[(h + 1) % 24] + at[(h + 2) % 24]);
  const from = block.indexOf(Math.max(...block));
  const days = LONG_DAYS.map((name, d) => ({ name, n: cells.filter((c) => c.day === d).reduce((n, c) => n + c.games, 0) })).sort((a, b) => b.n - a.n);
  return `You play most between ${hourName(from)} and ${hourName((from + 3) % 24)}, and most of all on ${days[0].name}.`;
}

export function calendarFinding(days: readonly PlayDay[]): string {
  const played = days.filter((d) => d.games);
  if (!played.length) return 'No games in this time.';
  const most = played.reduce((a, b) => (b.games > a.games ? b : a));
  return `You played on ${played.length} of the last ${days.length} days, ${plural(most.games, 'game')} on the busiest one.`;
}

export function sessionFinding(s: SessionStats): string {
  const [first, late] = [s.places.find((p) => p.key === '1st'), s.places.find((p) => p.key === '7th and later')];
  const usual = `A usual session has ${plural(s.usual, 'game')}, your longest had ${s.longest}.`;
  if (!first || !late || late.games < ENOUGH || first.games < ENOUGH) return usual;
  if (weightBetween(first, late) < SURE) return `${usual} Your results don't suffer in long ones.`;
  return first.share > late.share ? `${usual} From the seventh game on you score ${percent(late.share)}, down from ${percent(first.share)}.` : `${usual} You get better as you go on.`;
}

export function moodFinding(rows: readonly Row<Mood>[]): string {
  const [won, lost, twice] = (['win', 'loss', 'losses'] as const).map((k) => rows.find((r) => r.key === k));
  if (!won || !lost || won.games < ENOUGH || lost.games < ENOUGH) return FEW;
  const bad = twice && twice.games >= ENOUGH && twice.share < lost.share ? twice : lost;
  if (weightBetween(won, bad) < SURE) return 'A loss doesn\'t throw you. You score about the same after wins and losses.';
  if (won.share < bad.share) return `You come back stronger: ${percent(bad.share)} after a loss, ${percent(won.share)} after a win.`;
  return `${bad === twice ? 'After two losses in a row' : 'After a loss'} you score ${percent(bad.share)}, after a win ${percent(won.share)}. A break can help.`;
}

export function streakText(s: Streaks): string {
  if (!s.now) return '';
  const { outcome, n } = s.now;
  const what = outcome === 'win' ? ['win', 'wins'] : outcome === 'loss' ? ['loss', 'losses'] : ['draw', 'draws'];
  return n === 1 ? `Your last game was a ${what[0]}.` : `Your last ${n} games were ${what[1]}.`;
}

// ---- the clock ----------------------------------------------------------------------------------------------------

export const CLOCK_STAGES = ['Moves 1 to 10', 'Moves 11 to 25', 'From move 26 on'] as const;
type Timed = 'bullet' | 'blitz' | 'rapid';
const USUAL_CLOCK: Record<Timed, { low: UsualName; flag: UsualName; first: UsualName; left: UsualName }> = {
  bullet: { low: 'lowBullet', flag: 'flagBullet', first: 'firstBullet', left: 'leftBullet' },
  blitz: { low: 'lowBlitz', flag: 'flagBlitz', first: 'firstBlitz', left: 'leftBlitz' },
  rapid: { low: 'lowRapid', flag: 'flagRapid', first: 'firstRapid', left: 'leftRapid' },
};
/** What is usual with the clock at this speed and level, as shares. Null for other speeds. */
export function usualClock(speed: SpeedClass | null, level: number | null): { low: number; flag: number; first: number; left: number } | null {
  if (level === null || (speed !== 'bullet' && speed !== 'blitz' && speed !== 'rapid')) return null;
  const n = USUAL_CLOCK[speed];
  return { low: usually(n.low, level), flag: usually(n.flag, level), first: usually(n.first, level), left: usually(n.left, level) };
}

export function clockFinding(c: ClockStats, usual: { first: number } | null): string {
  const [first] = c.spent;
  if (first === null || c.games < ENOUGH) return 'Too few games with clock times yet.';
  const own = `Your first ten moves take ${percent(first)} of the time`;
  if (!usual) return `${own}.`;
  const ratio = first / usual.first;
  return `${own}. At your level ${percent(usual.first)} is usual${ratio > 1.3 ? ', so you could play them faster' : ratio < 0.75 ? ', so you can afford to think more' : ''}.`;
}

export function hurryFinding(c: ClockStats): string {
  const { low, calm } = c;
  if (low.games < ENOUGH || calm.games < ENOUGH) return low.games ? `Your clock ran low in ${low.games} of ${plural(c.games, 'game')}.` : 'Your clock never ran low.';
  const often = `Your clock ran low in ${percent(low.games / c.games)} of the games.`;
  if (weightBetween(low, calm) < SURE) return `${often} It didn't cost you points.`;
  return calm.share > low.share ? `${often} There you score ${percent(low.share)}, and ${percent(calm.share)} otherwise.` : `${often} You even score better there: ${percent(low.share)}.`;
}

// ---- play style -----------------------------------------------------------------------------------------------------

export function leadFinding(ahead: Score, behind: Score, usual: { ahead: number; behind: number } | null): string {
  if (ahead.games < ENOUGH && behind.games < ENOUGH) return FEW;
  const parts: string[] = [];
  if (ahead.games >= ENOUGH) parts.push(`With a clear lead you take ${percent(ahead.share)} of the points${usual ? `, and ${percent(usual.ahead)} is usual` : ''}.`);
  if (behind.games >= ENOUGH) parts.push(`Far behind you still get ${percent(behind.share)}${usual ? `, where ${percent(usual.behind)} is usual` : ''}.`);
  return parts.join(' ');
}

export function castleFinding(rows: readonly Row<NonNullable<ReturnType<typeof castleOf>>>[], usual: number | null): string {
  const all = rows.reduce((n, r) => n + r.games, 0);
  if (all < ENOUGH) return FEW;
  const soon = rows.find((r) => r.key === 'soon')?.games ?? 0;
  const how = extremes(rows, CASTLE_NAMES, '');
  return `You castle by move ${SOON} in ${percent(soon / all)} of your games${usual === null ? '' : `, and ${percent(usual)} is usual`}.${how && how !== FEW ? ` ${how}` : ''}`;
}

// ---- ratings ----------------------------------------------------------------------------------------------------------

/** "Blitz" with the name of the site when there are several. */
export const lineName = (line: Pick<RatingLine, 'speed' | 'from'>, sites: number): string => `${SPEED_NAMES[line.speed]}${sites > 1 ? ` (${ORIGIN_NAMES[line.from]})` : ''}`;

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

export function monthFinding(rows: readonly MonthRow[], name: (at: number) => string): string {
  const moved = rows.filter((r) => r.change !== null);
  if (!moved.length) return rows.length ? `${plural(rows.at(-1)!.games, 'game')} in ${name(rows.at(-1)!.from)}.` : 'No games yet.';
  const best = moved.reduce((a, b) => (b.change! > a.change! ? b : a));
  if (best.change! <= 0) return 'No month brought you forward yet.';
  return `Your best month was ${name(best.from)} with ${signed(best.change!)}.`;
}

// ---- moves --------------------------------------------------------------------------------------------------------------

/** Where serious errors happen more often than usual, for pieces or parts of the game. */
export function errorFinding<K>(rows: readonly ErrorRow<K>[], name: (r: ErrorRow<K>) => string): string {
  const known = rows.filter((r) => r.enough);
  if (!known.length) return 'Too few moves to judge yet.';
  const worst = known.reduce((a, b) => (b.per100 / b.usual > a.per100 / a.usual ? b : a));
  if (worst.per100 / worst.usual < 1.15) return 'Your errors are spread the way they usually are.';
  return `${name(worst)} go wrong most often for your level of play: ${worst.per100.toFixed(1)} in 100, where ${worst.usual.toFixed(1)} would be usual.`;
}
export const MAN_MOVES: Record<Man, string> = { p: 'Pawn moves', n: 'Knight moves', b: 'Bishop moves', r: 'Rook moves', q: 'Queen moves', k: 'King moves' };
export const stageText = (stage: (typeof STAGE_NAMES)[number]): string => `Moves ${stage}`;
