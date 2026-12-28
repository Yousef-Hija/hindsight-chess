/** One plain sentence for each chart on the dashboard. */
import { THEME_NAMES } from '../coach/themes';
import { plural } from '../plural';
import type { SkillArea } from '../review/types';
import type { SpeedClass } from '../types';
import { scoreOf } from './explorer';
import { weakestPhase, type AreaRow, type BlunderRow, type Headline, type OpeningRow, type TacticRow, type TrapStats } from './insights';

export const SPEED_NAMES: Record<SpeedClass, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', correspondence: 'Daily', unknown: 'No clock' };
/** The same in the middle of a sentence. */
export const IN_SPEED: Record<SpeedClass, string> = { bullet: 'in bullet', blitz: 'in blitz', rapid: 'in rapid', classical: 'in classical games', correspondence: 'in daily chess', unknown: 'in games without a clock' };
export const AREA_NAMES: Record<SkillArea, string> = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame', tactics: 'Tactics', defense: 'Defense' };

/** Smaller gaps than this between phases are noise. */
const PHASE_GAP = 1;
/** Fewer games than this say nothing about an opening. */
const OPENING_MIN = 3;

export function trendFinding(h: Headline): string {
  if (h.accuracy === null) return 'Review some games to see your accuracy here.';
  if (h.trend === null) return `${h.accuracy.toFixed(1)} on average over ${plural(h.reviewed, 'game')}.`;
  const half = Math.floor(h.reviewed / 2);
  const change = Math.abs(h.trend);
  if (change < 0.8) return `Steady: your last ${plural(half, 'game')} are level with the ${half} before.`;
  return `Your last ${plural(half, 'game')} were ${change.toFixed(1)} points ${h.trend > 0 ? 'better' : 'worse'} than the ${half} before.`;
}

export function phaseFinding(rows: readonly AreaRow[]): string {
  const weak = weakestPhase(rows);
  if (!weak) return 'Not enough moves yet to compare your phases.';
  const gap = weak.usual - weak.accuracy;
  const name = AREA_NAMES[weak.area].toLowerCase();
  if (gap < PHASE_GAP) return `No phase stands out. The ${name} is closest to needing work.`;
  return `Your ${name} is the weakest: ${weak.accuracy.toFixed(1)}, where ${weak.usual.toFixed(1)} is usual at your accuracy.`;
}

export function blunderFinding(rows: readonly BlunderRow[]): string {
  if (!rows.length) return 'Review some games to see your blunders here.';
  const most = rows.reduce((a, b) => (b.per100 > a.per100 ? b : a));
  const least = rows.reduce((a, b) => (b.per100 < a.per100 ? b : a));
  const rush = most.rushed !== null && most.rushed >= 0.2 ? ` ${Math.round(most.rushed * 100)}% of your errors ${IN_SPEED[most.speed]} came with little time left.` : '';
  if (!most.blunders) return 'No blunders in these games.';
  if (rows.length === 1 || most.per100 - least.per100 < 0.3) return `About ${most.per100.toFixed(1)} blunders in every 100 moves.${rush}`;
  return `You blunder most ${IN_SPEED[most.speed]}: ${most.per100.toFixed(1)} in 100 moves, against ${least.per100.toFixed(1)} ${IN_SPEED[least.speed]}.${rush}`;
}

export function tacticFinding(rows: readonly TacticRow[]): string {
  if (!rows.length) return 'No missed tactics in these games.';
  const top = rows.reduce((a, b) => (b.missed > a.missed ? b : a));
  const walked = rows.reduce((a, b) => (b.allowed > a.allowed ? b : a));
  const name = (r: TacticRow) => THEME_NAMES[r.theme].toLowerCase();
  if (!top.missed) return `You overlooked no chances, but allowed ${walked.allowed} of this kind: ${name(walked)}.`;
  if (top.theme === walked.theme && walked.allowed) return `Most often it is this one: ${name(top)}. You overlooked ${top.missed} and allowed ${walked.allowed}.`;
  return `The chance you overlook most: ${name(top)}.${walked.allowed ? ` The trick you allow most: ${name(walked)}.` : ''}`;
}

export function openingFinding(rows: readonly OpeningRow[]): string {
  const known = rows.filter((r) => r.games >= OPENING_MIN && scoreOf(r) !== null && r.name !== 'Other starts');
  if (known.length < 2) return 'Play an opening three times or more to compare it with others.';
  const by = [...known].sort((a, b) => scoreOf(b)! - scoreOf(a)!);
  const say = (r: OpeningRow) => `${r.name} (${Math.round(scoreOf(r)! * 100)}%)`;
  const [best, worst] = [by[0], by.at(-1)!];
  if (scoreOf(best)! - scoreOf(worst)! < 0.05) return 'You score about the same in all of your openings.';
  return `You score best in the ${say(best)} and worst in the ${say(worst)}.`;
}

export function trapFinding(t: TrapStats): string {
  if (!t.mine.set && !t.theirs.set) return 'No Tricky moves in these games yet.';
  const mine = t.mine.set ? `${t.mine.sprung} of the ${t.mine.set} traps you set worked.` : 'You set no traps.';
  const theirs = t.theirs.set ? ` You fell for ${t.theirs.sprung} of the ${t.theirs.set} set against you.` : ' None were set against you.';
  return mine + theirs;
}
