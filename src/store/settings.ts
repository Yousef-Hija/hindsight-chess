import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { FULL_PGN, type PgnOptions } from '@/core/pgn/write';
import { PIECE_SETS, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, type BoardThemeId } from '@/ui/board/themes';

export type ThemeMode = 'system' | 'dark' | 'light';
export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow';
export type DepthPreset = 'fast' | 'standard' | 'deep';

export const ANIMATION_MS: Record<AnimationSpeed, number> = { off: 0, fast: 110, normal: 200, slow: 380 };

/** What the Share dialog was last set to. */
export interface ShareSettings {
  format: 'wide' | 'tall';
  /** Null follows the app. */
  theme: 'dark' | 'light' | null;
  /** How many key moments. 0 is all of them. */
  gifCount: number;
  gifSize: number;
  gifSpeed: 'slow' | 'normal' | 'fast';
  gifBest: boolean;
  pgn: PgnOptions;
}

export interface SettingsData {
  theme: ThemeMode;
  board: BoardThemeId;
  pieces: PieceSetId;
  coordinates: boolean;
  legalHints: boolean;
  animation: AnimationSpeed;
  sound: boolean;
  volume: number;
  coach: CoachId;
  /** The coach reads its comments aloud. */
  speech: boolean;
  /** Voice chosen by the reader. Empty picks one that suits the coach. */
  speechVoice: string;
  speechRate: number;
  preset: DepthPreset;
  /** Engine workers used for reviews. 0 picks from the number of cores. */
  workers: number;
  /** Search threads per worker. 0 means one each, which reviews a whole game fastest. */
  threads: number;
  usernames: string[];
  /** When the reader last said that none of the players was them. Games added before then are not asked about again. */
  strangersUntil: number;
  bestArrow: boolean;
  threatArrow: boolean;
  evalBar: boolean;
  /** Start a review as soon as an unreviewed game is opened. */
  autoReview: boolean;
  debug: boolean;
  share: ShareSettings;
}

export const DEFAULT_SETTINGS: SettingsData = {
  theme: 'system',
  board: 'slate',
  pieces: 'club',
  coordinates: true,
  legalHints: true,
  animation: 'normal',
  sound: true,
  volume: 0.6,
  coach: 'marlow',
  speech: false,
  speechVoice: '',
  speechRate: 1,
  preset: 'standard',
  workers: 0,
  threads: 0,
  usernames: [],
  strangersUntil: 0,
  bestArrow: true,
  threatArrow: true,
  evalBar: true,
  autoReview: true,
  debug: false,
  share: { format: 'wide', theme: null, gifCount: 5, gifSize: 640, gifSpeed: 'normal', gifBest: true, pgn: FULL_PGN },
};

/** Options that only take certain values. The others are checked by type. */
const CHOICES: Partial<Record<keyof SettingsData, readonly string[]>> = {
  theme: ['system', 'dark', 'light'], board: Object.keys(BOARD_THEMES), pieces: Object.keys(PIECE_SETS), animation: Object.keys(ANIMATION_MS),
  coach: Object.keys(VOICES), preset: ['fast', 'standard', 'deep'],
};

const SHARE_CHOICES: { [K in Exclude<keyof ShareSettings, 'pgn' | 'gifBest'>]: readonly ShareSettings[K][] } = {
  format: ['wide', 'tall'], theme: ['dark', 'light', null], gifCount: [0, 3, 5], gifSize: [480, 640, 800], gifSpeed: ['slow', 'normal', 'fast'],
};

function knownShare(raw: object): ShareSettings {
  const usual = DEFAULT_SETTINGS.share;
  const got = raw as Record<string, unknown>;
  const chosen = Object.fromEntries(Object.entries(SHARE_CHOICES).filter(([key, allowed]) => (allowed as readonly unknown[]).includes(got[key])).map(([key]) => [key, got[key]]));
  const flags = (from: unknown, of: object) => Object.fromEntries(Object.entries(of).map(([key, value]) => {
    const flag = (from as Record<string, unknown> | null | undefined)?.[key];
    return [key, typeof flag === 'boolean' ? flag : value];
  }));
  return { ...usual, ...chosen, ...flags(got, { gifBest: usual.gifBest }), pgn: flags(got.pgn, usual.pgn) as unknown as PgnOptions };
}

/** Keeps the options this version knows, with values it can use. */
export function knownSettings(raw: unknown): Partial<SettingsData> {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).flatMap(([key, usual]) => {
    const value = (raw as Record<string, unknown>)[key];
    const allowed = CHOICES[key as keyof SettingsData];
    const fits = typeof value === typeof usual && value !== null && Array.isArray(value) === Array.isArray(usual) && (!allowed || allowed.includes(value as string));
    if (!fits) return [];
    return [[key, key === 'usernames' ? (value as unknown[]).filter((u) => typeof u === 'string') : key === 'share' ? knownShare(value as object) : value]];
  }));
}

interface SettingsStore extends SettingsData {
  set: (patch: Partial<SettingsData>) => void;
  reset: () => void;
  addUsername: (name: string) => void;
  removeUsername: (name: string) => void;
}

/** localStorage that never throws: storage can be blocked entirely in some frames. */
const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* keep the in-memory value */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* nothing stored */
    }
  },
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set((s) => ({ ...DEFAULT_SETTINGS, usernames: s.usernames, strangersUntil: s.strangersUntil })),
      addUsername: (name) =>
        set((s) => (!name.trim() || s.usernames.some((u) => same(u, name)) ? s : { usernames: [...s.usernames, name.trim()] })),
      removeUsername: (name) => set((s) => ({ usernames: s.usernames.filter((u) => !same(u, name)) })),
    }),
    {
      name: 'hindsight-settings', version: 1, storage: createJSONStorage(() => safeStorage),
      // Settings saved by an older version may lack some, or hold values that are gone.
      merge: (saved, now) => ({ ...now, ...knownSettings(saved) }),
    },
  ),
);
