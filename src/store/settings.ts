import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { ACCENTS, BACKDROPS, LABEL_PALETTES, type BackdropId, type LabelColors, type LabelPaletteId } from '@/config/look';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { JOKE_LEVELS, OTHER_MODES, type JokeLevel, type OtherMode } from '@/core/coach/voiced/pack';
import { isHex } from '@/core/color';
import { LEVELS, type LevelId } from '@/core/puzzles/level';
import { FULL_PGN, type PgnOptions } from '@/core/pgn/write';
import { spaced } from '@/db/space';
import { PIECE_SETS, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, CUSTOM_BOARD, knownCustomBoard, OLD_BOARDS, type BoardThemeId, type CustomBoard } from '@/ui/board/themes';
import { LABEL_STYLES, type LabelStyle } from '@/ui/common/labelArt';

export type ThemeMode = 'system' | 'dark' | 'light';
export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow';
export type Coordinates = 'inside' | 'outside' | 'off';
export type PieceSize = 'small' | 'normal' | 'large';
/** Which moves get a badge on the board. */
export type BadgeRule = 'all' | 'key' | 'off';
export type Notation = 'figurine' | 'letters';
export type DepthPreset = 'fast' | 'standard' | 'deep';
/** `mine` follows the own rating. */
export type PuzzleLevel = 'mine' | 'all' | LevelId;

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
  /** Colour of buttons, switches and marks. */
  accent: string;
  backdrop: BackdropId;
  board: BoardThemeId;
  customBoard: CustomBoard;
  pieces: PieceSetId;
  pieceSize: PieceSize;
  coordinates: Coordinates;
  /** Colour of the last move's squares when it has no label. Empty takes the board's own. */
  highlight: string;
  /** Colour of arrows drawn by hand. */
  arrow: string;
  legalHints: boolean;
  animation: AnimationSpeed;
  labelStyle: LabelStyle;
  labelPalette: LabelPaletteId;
  /** Colours that differ from the palette. */
  labelColors: Partial<LabelColors>;
  badges: BadgeRule;
  /** The squares of a move take the colour of its label. */
  labelSquares: boolean;
  notation: Notation;
  /** The report lists only the labels that say most. */
  foldLabels: boolean;
  sound: boolean;
  volume: number;
  coach: CoachId;
  /** A voiced coach who takes over in Game Review. Empty: the coach above does that as well. */
  reviewCoach: string;
  /** How far the jokes of a voiced coach go. */
  jokes: JokeLevel;
  /** The second personality of a voiced coach who has one: silent, alone, or coming and going by itself. */
  otherSide: OtherMode;
  /** The coach talks: in reviews, while playing against you, and with puzzles. */
  speech: boolean;
  speechPlay: boolean;
  speechPuzzles: boolean;
  /** Natural voices: `auto` takes the pack that suits the device, `device` the voices it brings along. */
  voicePack: 'auto' | 'studio' | 'light' | 'device';
  /** One of the device's voices, for every coach. Empty picks one that suits the coach. */
  speechVoice: string;
  speechRate: number;
  speechVolume: number;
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
  /** Difficulty last chosen for sets of puzzles. */
  puzzleLevel: PuzzleLevel;
  /** How far rated puzzles are from the own rating. */
  ratedOffset: number;
  share: ShareSettings;
}

export const DEFAULT_SETTINGS: SettingsData = {
  theme: 'dark',
  accent: ACCENTS[0][1],
  backdrop: 'plain',
  board: 'wood',
  customBoard: CUSTOM_BOARD,
  pieces: 'classic',
  pieceSize: 'normal',
  coordinates: 'inside',
  highlight: '',
  arrow: '#ffaa00',
  legalHints: true,
  animation: 'normal',
  labelStyle: 'round',
  labelPalette: 'standard',
  labelColors: {},
  badges: 'all',
  labelSquares: true,
  notation: 'figurine',
  foldLabels: false,
  sound: true,
  volume: 0.6,
  coach: 'marlow',
  reviewCoach: '',
  jokes: 'friendly',
  otherSide: 'auto',
  speech: true,
  speechPlay: true,
  speechPuzzles: true,
  voicePack: 'auto',
  speechVoice: '',
  speechRate: 1,
  speechVolume: 1,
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
  puzzleLevel: 'mine',
  ratedOffset: 0,
  share: { format: 'wide', theme: null, gifCount: 5, gifSize: 640, gifSpeed: 'normal', gifBest: true, pgn: FULL_PGN },
};

/** Options that only take certain values. The others are checked by type. */
const CHOICES: Partial<Record<keyof SettingsData, readonly string[]>> = {
  theme: ['system', 'dark', 'light'], backdrop: Object.keys(BACKDROPS), board: [...Object.keys(BOARD_THEMES), 'custom'], pieces: Object.keys(PIECE_SETS), pieceSize: ['small', 'normal', 'large'],
  coordinates: ['inside', 'outside', 'off'], animation: Object.keys(ANIMATION_MS), labelStyle: Object.keys(LABEL_STYLES), labelPalette: Object.keys(LABEL_PALETTES), badges: ['all', 'key', 'off'],
  notation: ['figurine', 'letters'], coach: Object.keys(VOICES), jokes: JOKE_LEVELS, otherSide: OTHER_MODES, voicePack: ['auto', 'studio', 'light', 'device'], preset: ['fast', 'standard', 'deep'], puzzleLevel: ['mine', 'all', ...LEVELS.map((l) => l.id)],
};

/** Options with a shape of their own. What can't be used comes back as undefined, and the usual value stays. */
const READERS: { [K in keyof SettingsData]?: (value: unknown) => SettingsData[K] | undefined } = {
  accent: (v) => (isHex(v) ? v : undefined),
  arrow: (v) => (isHex(v) ? v : undefined),
  highlight: (v) => (v === '' || isHex(v) ? v : undefined),
  customBoard: (v) => (v && typeof v === 'object' ? knownCustomBoard(v) : undefined),
  labelColors: (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([id, color]) => id in LABEL_PALETTES.standard.colors && isHex(color))) : undefined),
  usernames: (v) => (Array.isArray(v) ? v.filter((u) => typeof u === 'string') : undefined),
  share: (v) => (v && typeof v === 'object' ? knownShare(v) : undefined),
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

/** Values written by version 1, in the words of this one. */
function renewed(raw: Record<string, unknown>): Record<string, unknown> {
  const { board, coordinates } = raw;
  return {
    ...raw,
    ...(typeof board === 'string' && board in OLD_BOARDS ? { board: OLD_BOARDS[board] } : {}),
    ...(typeof coordinates === 'boolean' ? { coordinates: coordinates ? 'inside' : 'off' } : {}),
  };
}

/** Keeps the options this version knows, with values it can use. */
export function knownSettings(raw: unknown): Partial<SettingsData> {
  if (!raw || typeof raw !== 'object') return {};
  const given = renewed(raw as Record<string, unknown>);
  return Object.fromEntries((Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]).flatMap((key) => {
    const value = given[key];
    const read = READERS[key];
    if (read) {
      const known = read(value);
      return known === undefined ? [] : [[key, known]];
    }
    const allowed = CHOICES[key];
    return typeof value === typeof DEFAULT_SETTINGS[key] && (!allowed || allowed.includes(value as string)) ? [[key, value]] : [];
  }));
}

/** What the first version came with. Someone who never touched these gets the new look, the others keep their choice. */
const FIRST_LOOK: Record<string, unknown> = { theme: 'system', board: 'slate', pieces: 'club' };

/** Before version 3 the coach was silent unless asked, with voices that sounded like a machine. Now it talks unless told not to. */
const SILENT: Record<string, unknown> = { speech: false };

export function migrateSettings(saved: unknown, version: number): Partial<SettingsData> {
  if (version >= VERSION || !saved || typeof saved !== 'object') return saved as Partial<SettingsData>;
  const usual = { ...SILENT, ...(version < 2 ? FIRST_LOOK : {}) };
  return Object.fromEntries(Object.entries(saved).filter(([key, value]) => !(key in usual) || usual[key] !== value));
}

/** The colour of every label, as chosen. */
export const labelColors = (s: Pick<SettingsData, 'labelPalette' | 'labelColors'>): LabelColors => ({ ...LABEL_PALETTES[s.labelPalette].colors, ...s.labelColors });

interface SettingsStore extends SettingsData {
  set: (patch: Partial<SettingsData>) => void;
  reset: () => void;
  addUsername: (name: string) => void;
  removeUsername: (name: string) => void;
}

const KEY = 'hindsight-settings';
const VERSION = 3;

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
      name: spaced(KEY), version: VERSION, storage: createJSONStorage(() => safeStorage), migrate: migrateSettings,
      // Settings saved by an older version may lack some, or hold values that are gone.
      merge: (saved, now) => ({ ...now, ...knownSettings(saved) }),
    },
  ),
);

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === spaced(KEY)) void useSettings.persist.rehydrate(); });

/** Another account in this browser starts out with the same look and options. Only names belong to one person. */
export function handOnOptions(space: string): void {
  const { usernames: _names, strangersUntil: _asked, ...rest } = knownSettings(useSettings.getState());
  safeStorage.setItem(spaced(KEY, space), JSON.stringify({ state: rest, version: VERSION }));
}
