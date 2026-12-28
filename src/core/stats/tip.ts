/** The insight of the day: one sentence about the reader's games for the start page, a different one tomorrow. */
import { usually } from '@/config/usual';
import { levelOfPlayer, usualSpeed } from '../plan/findings';
import type { Brief } from './brief';
import {
  castleOf, CASTLES, clockStats, daytimeOf, DAYTIMES, endgameRows, firstMoves, gapOf, GAPS, hourCells, leadRows, lengthOf, LENGTHS, notable, openingLines, queensOf, QUEENS, rowsBy, sessionStats, weekdayOf, WEEKDAYS,
} from './career';
import {
  castleFinding, clockFinding, DAYTIME_NAMES, ENDGAME_NAMES, ENOUGH, extremes, FEW, firstMoveFinding, gapFinding, hourFinding, leadFinding, LENGTH_NAMES, moodFinding, notableOpenings, QUEEN_NAMES, sessionFinding,
  usualClock, WEEKDAY_NAMES,
} from './say';

export interface Tip {
  title: string;
  text: string;
  /** The page of the statistics that tells more. */
  page: 'rating' | 'results' | 'openings' | 'time' | 'style';
}

const DATE = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long' });

/** Everything that can be said. What the games are silent about is left out. */
export function tipsIn(list: readonly Brief[]): Tip[] {
  const live = list.filter((b) => b.speed !== 'correspondence');
  if (live.length < 2 * ENOUGH) return [];
  const tips: Tip[] = [];
  const add = (title: string, page: Tip['page'], text: string): void => { if (text && text !== FEW) tips.push({ title, page, text }); };
  const level = levelOfPlayer(list);
  const speed = usualSpeed(live);
  const timed = clockStats(live.filter((b) => b.speed === speed));
  const sessions = sessionStats(live);
  const { ahead, behind } = leadRows(list);
  const [best] = notable(list, 'win', 1);

  add('When you play', 'time', hourFinding(hourCells(live)));
  add('By opponent', 'results', gapFinding(rowsBy(list, gapOf, GAPS)));
  add('Time of day', 'time', extremes(rowsBy(live, daytimeOf, DAYTIMES), DAYTIME_NAMES, ''));
  add('With White', 'openings', notableOpenings(openingLines(list, 'w')));
  if (best) add('Your best win', 'rating', `On ${DATE.format(best.brief.at)} you beat ${best.brief.opponent}, rated ${best.brief.theirs}${best.gap >= 50 ? ` and ${best.gap} points above you` : ''}.`);
  add('Wins and losses', 'time', moodFinding(sessions.moods));
  add('Castling', 'style', castleFinding(rowsBy(list, castleOf, CASTLES), level === null ? null : usually('castledSoon', level)));
  add('With Black', 'openings', notableOpenings(openingLines(list, 'b')));
  add('Long and short games', 'results', extremes(rowsBy(list, lengthOf, LENGTHS), LENGTH_NAMES, ''));
  if (timed.games >= ENOUGH && timed.spent[0] !== null) add('Your clock', 'time', clockFinding(timed, usualClock(speed, level)));
  add('Endgames', 'style', extremes(endgameRows(list), ENDGAME_NAMES, ''));
  add('Games in a row', 'time', sessionFinding(sessions));
  add('Queens', 'style', extremes(rowsBy(list, queensOf, QUEENS), QUEEN_NAMES, ''));
  add('Day of the week', 'time', extremes(rowsBy(live, weekdayOf, WEEKDAYS), WEEKDAY_NAMES, ''));
  add('Leads and deficits', 'style', leadFinding(ahead, behind, level === null ? null : { ahead: usually('ahead', level), behind: usually('behind', level) }));
  const first = firstMoves(list, 'w');
  if (first.length) add('Your first move', 'openings', firstMoveFinding(first, 'w'));
  return tips;
}

/** The one for a day, counted from any fixed day on. Null as long as there are too few games. */
export function tipOf(list: readonly Brief[], day: number): Tip | null {
  const tips = tipsIn(list);
  return tips.length ? tips[((day % tips.length) + tips.length) % tips.length] : null;
}
