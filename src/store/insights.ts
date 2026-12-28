/** What the statistics are about. Kept while the reader goes from page to page. */
import { create } from 'zustand';
import type { CareerFilter } from '@/core/stats/career';

interface InsightsView {
  filter: CareerFilter;
  set: (change: Partial<CareerFilter>) => void;
}

export const useInsights = create<InsightsView>((set) => ({
  filter: { speed: 'any', color: 'any', days: null, from: 'people' },
  set: (change) => set((s) => ({ filter: { ...s.filter, ...change } })),
}));
