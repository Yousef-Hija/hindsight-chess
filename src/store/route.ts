import { create } from 'zustand';

export type ScreenName = 'home' | 'account' | 'games' | 'import' | 'review' | 'play' | 'analysis' | 'puzzles' | 'solve' | 'problem' | 'endgame' | 'drill' | 'train' | 'insights' | 'plan' | 'openings' | 'preferences';

export interface Route {
  screen: ScreenName;
  /** A page of the account, of the puzzles or of the insights, the game on the review screen, a chess problem or an ending. */
  id?: string;
}

const SCREENS: ScreenName[] = ['home', 'account', 'games', 'import', 'review', 'play', 'analysis', 'puzzles', 'solve', 'problem', 'endgame', 'drill', 'train', 'insights', 'plan', 'openings', 'preferences'];
/** Screens with pages of their own. */
const PAGED: ScreenName[] = ['account', 'review', 'puzzles', 'problem', 'endgame', 'insights'];
/** Screens that are nothing without one. */
const NEEDS_PAGE: ScreenName[] = ['review', 'problem', 'endgame'];

/** Routes are plain "#name" or "#name-<page>" hashes, so the build works on any static host. */
export function parseHash(hash: string): Route {
  const text = hash.replace(/^#/, '');
  const paged = PAGED.find((s) => text.startsWith(`${s}-`));
  if (paged) return { screen: paged, id: text.slice(paged.length + 1) };
  return SCREENS.includes(text as ScreenName) && !NEEDS_PAGE.includes(text as ScreenName) ? { screen: text as ScreenName } : { screen: 'home' };
}

export const toHash = (r: Route): string => (r.id && PAGED.includes(r.screen) ? `#${r.screen}-${r.id}` : `#${r.screen}`);

export const useRoute = create<Route>(() => (typeof location === 'undefined' ? { screen: 'home' } : parseHash(location.hash)));

if (typeof window !== 'undefined') window.addEventListener('hashchange', () => useRoute.setState(parseHash(location.hash), true));

export function navigate(route: Route): void {
  const hash = toHash(route);
  if (location.hash === hash) useRoute.setState(route, true);
  else location.hash = hash;
}

/** A page that was opened from somewhere else than usual, and where its way back leads. */
const useTrail = create<{ hash: string | null; back: Route | null }>(() => ({ hash: null, back: null }));

/** Opens a page whose way back leads to `back` (the page that is open now), not to its usual place. */
export function visit(route: Route, back: Route = useRoute.getState()): void {
  useTrail.setState({ hash: toHash(route), back });
  navigate(route);
}

/** Names for places that open pages of other screens. */
const PLACES: Partial<Record<ScreenName, string>> = { home: 'Home', plan: 'My plan', insights: 'Insights' };

/** Where the reader came from to this page, with a name for the button. Null when it was opened from its usual place. */
export function useCameFrom(): { back: Route; name: string } | null {
  const here = useRoute(toHash);
  const { hash, back } = useTrail();
  return back && hash === here ? { back, name: PLACES[back.screen] ?? 'Back' } : null;
}

/** Goes to a screen that takes the place of this one, so the back button doesn't return here. */
export function redirect(route: Route): void {
  history.replaceState(null, '', toHash(route));
  useRoute.setState(route, true);
}
