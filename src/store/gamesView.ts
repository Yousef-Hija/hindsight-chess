import { create } from 'zustand';
import type { SpeedClass } from '@/core/types';

export type GamesSort = 'date' | 'accuracy' | 'rating';

interface GamesView {
  query: string;
  speed: SpeedClass | '';
  result: string;
  status: string;
  sort: GamesSort;
  limit: number;
  set: (patch: Partial<Omit<GamesView, 'set'>>) => void;
}

/** Filters of the games list. Kept while the app is open, so coming back from a review finds the same list. */
export const useGamesView = create<GamesView>((set) => ({ query: '', speed: '', result: '', status: '', sort: 'date', limit: 40, set: (patch) => set(patch) }));
