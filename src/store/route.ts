import { create } from 'zustand';

export type ScreenName = 'account' | 'games' | 'import' | 'review' | 'play' | 'analysis' | 'puzzles' | 'solve' | 'problem' | 'endgame' | 'drill' | 'train' | 'insights' | 'openings' | 'preferences';

export interface Route {
  screen: ScreenName;
  /** A page of the account, the game on the review screen, a page of the puzzles, a chess problem or an ending. */
  id?: string;
}

const SCREENS: ScreenName[] = ['account', 'games', 'import', 'review', 'play', 'analysis', 'puzzles', 'solve', 'problem', 'endgame', 'drill', 'train', 'insights', 'openings', 'preferences'];
/** Screens with pages of their own. */
const PAGED: ScreenName[] = ['account', 'review', 'puzzles', 'problem', 'endgame'];
/** Screens that are nothing without one. */
const NEEDS_PAGE: ScreenName[] = ['review', 'problem', 'endgame'];

/** Routes are plain "#name" or "#name-<page>" hashes, so the build works on any static host. */
export function parseHash(hash: string): Route {
  const text = hash.replace(/^#/, '');
  const paged = PAGED.find((s) => text.startsWith(`${s}-`));
  if (paged) return { screen: paged, id: text.slice(paged.length + 1) };
  return SCREENS.includes(text as ScreenName) && !NEEDS_PAGE.includes(text as ScreenName) ? { screen: text as ScreenName } : { screen: 'games' };
}

export const toHash = (r: Route): string => (r.id && PAGED.includes(r.screen) ? `#${r.screen}-${r.id}` : `#${r.screen}`);

export const useRoute = create<Route>(() => (typeof location === 'undefined' ? { screen: 'games' } : parseHash(location.hash)));

if (typeof window !== 'undefined') window.addEventListener('hashchange', () => useRoute.setState(parseHash(location.hash), true));

export function navigate(route: Route): void {
  const hash = toHash(route);
  if (location.hash === hash) useRoute.setState(route, true);
  else location.hash = hash;
}

/** Goes to a screen that takes the place of this one, so the back button doesn't return here. */
export function redirect(route: Route): void {
  history.replaceState(null, '', toHash(route));
  useRoute.setState(route, true);
}
