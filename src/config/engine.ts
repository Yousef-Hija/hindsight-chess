/** Search depths and limits for reviews, live analysis and play. */
import type { DepthPreset } from '@/store/settings';

export interface PresetConfig {
  label: string;
  hint: string;
  depth: number;
  /** Depth for a second look at candidate Brilliant, Great, Tricky and Blunder moves. */
  recheck: number;
  /** Per-position time caps, so one stubborn fortress can't stall a review. */
  capMs: number;
  recheckCapMs: number;
}

export const PRESETS: Record<DepthPreset, PresetConfig> = {
  fast: { label: 'Fast', hint: 'Depth 14', depth: 14, recheck: 17, capMs: 5_000, recheckCapMs: 10_000 },
  standard: { label: 'Standard', hint: 'Depth 18', depth: 18, recheck: 21, capMs: 15_000, recheckCapMs: 30_000 },
  deep: { label: 'Deep', hint: 'Depth 22 and up', depth: 22, recheck: 25, capMs: 45_000, recheckCapMs: 90_000 },
};

/** What usually follows the first pass of a review, measured on real games. Only used to say how much time is left. */
export const PACE = {
  /** Share of the positions still to be judged that will get a second look. */
  recheckShare: 0.25,
  /** Searches per worker in the second round of second looks, on average. */
  secondRound: 0.5,
} as const;

export const ENGINE = {
  /** Part of the cache key: change it when the engine build changes. */
  id: 'sf19-lite',
  name: 'Stockfish 19 lite',
  multipv: 3,
  /** Positions inside known opening theory only need a rough number for the graph. */
  bookDepth: 12,
  /** "What if it were the opponent's move" searches that find threats. */
  threatDepth: 11,
  hashMb: 32,
  liveHashMb: 64,
  liveDepth: 30,
  maxWorkers: 16,
} as const;
