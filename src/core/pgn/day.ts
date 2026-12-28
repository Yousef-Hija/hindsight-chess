/** When a game was played, in words. */
import type { GameRecord } from '../types';
import { startOf } from './parse';

const FORMATS = {
  day: new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }),
  short: new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }),
  month: new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }),
  year: new Intl.DateTimeFormat('en', { year: 'numeric' }),
};

/** "Dec 27", with the year if it isn't this one. Old games may know only "Jun 1851" or "1858". With `now` null the year always stands there. */
export function gameDay(g: Pick<GameRecord, 'date' | 'headers'>, now: number | null = Date.now()): string {
  if (!g.date) return '';
  const at = new Date(`${g.date}T12:00`);
  const sure = startOf(g.headers)?.sure ?? 'day';
  return FORMATS[sure === 'day' && now !== null && at.getFullYear() === new Date(now).getFullYear() ? 'short' : sure].format(at);
}
