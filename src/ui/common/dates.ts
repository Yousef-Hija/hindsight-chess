/** Dates and spans of time in words. */
const FULL = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', year: 'numeric' });
const SHORT = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });
const LONG = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });

/** "27 December 2026", in the order of the language. */
export const fullDay = (at: number): string => FULL.format(at);
/** "Dec 27", with the year if it isn't this one. */
export const shortDay = (at: number, now = Date.now()): string => (new Date(at).getFullYear() === new Date(now).getFullYear() ? SHORT : LONG).format(at);

const midnightOf = (at: number): number => new Date(at).setHours(0, 0, 0, 0);
/** "today", "yesterday", "5 days ago", or the date once it is more than two weeks. */
export function ago(at: number, now = Date.now()): string {
  const days = Math.round((midnightOf(now) - midnightOf(at)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 15 ? `${days} days ago` : `on ${shortDay(at, now)}`;
}
