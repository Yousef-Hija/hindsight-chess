import { create } from 'zustand';

export type ScreenName = 'games' | 'import' | 'review' | 'play' | 'analysis' | 'train' | 'insights' | 'openings' | 'preferences';

export interface Route {
  screen: ScreenName;
  /** Game id for the review screen. */
  id?: string;
}

const SCREENS: ScreenName[] = ['games', 'import', 'review', 'play', 'analysis', 'train', 'insights', 'openings', 'preferences'];

/** Routes are plain "#name" or "#review-<id>" hashes, so the build works on any static host. */
export function parseHash(hash: string): Route {
  const text = hash.replace(/^#/, '');
  if (text.startsWith('review-')) return { screen: 'review', id: text.slice(7) };
  return SCREENS.includes(text as ScreenName) && text !== 'review' ? { screen: text as ScreenName } : { screen: 'games' };
}

export const toHash = (r: Route): string => (r.screen === 'review' && r.id ? `#review-${r.id}` : `#${r.screen}`);

export const useRoute = create<Route>(() => (typeof location === 'undefined' ? { screen: 'games' } : parseHash(location.hash)));

if (typeof window !== 'undefined') window.addEventListener('hashchange', () => useRoute.setState(parseHash(location.hash), true));

export function navigate(route: Route): void {
  const hash = toHash(route);
  if (location.hash === hash) useRoute.setState(route, true);
  else location.hash = hash;
}
