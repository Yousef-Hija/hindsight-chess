/** Where the rating is going. */
import type { RatingLine } from '../stats/career';

const DAY = 86_400_000;
const LOOK_BACK = 90;
/** Fewer days with games, or a shorter time, say nothing about a direction. */
const MIN_POINTS = 8;
const MIN_DAYS = 21;

/** Points a month over the last 90 days: the slope of the straight line through them. Null when there is too little to go by. */
export function paceOf(line: Pick<RatingLine, 'points'>, now: number): number | null {
  const points = line.points.filter((p) => p.at > now - LOOK_BACK * DAY);
  if (points.length < MIN_POINTS || points.at(-1)!.at - points[0].at < MIN_DAYS * DAY) return null;
  const x = points.map((p) => (p.at - points[0].at) / DAY);
  const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  const [mx, my] = [mean(x), mean(points.map((p) => p.value))];
  const over = x.reduce((s, v, i) => s + (v - mx) * (points[i].value - my), 0);
  return (over / x.reduce((s, v) => s + (v - mx) ** 2, 0)) * 30;
}

/** When the goal is reached if it goes on like that. Null when it doesn't lead there within two years. */
export function arrivalAt(now: number, rating: number, goal: number, pace: number | null): number | null {
  if (pace === null || pace < 3 || goal <= rating) return null;
  const days = ((goal - rating) / pace) * 30;
  return days > 730 ? null : now + days * DAY;
}

/** The next round number that is worth aiming for. */
export const nextGoal = (rating: number): number => { const next = Math.ceil((rating + 1) / 100) * 100; return next - rating < 40 ? next + 100 : next; };
