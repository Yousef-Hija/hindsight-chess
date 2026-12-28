/**
 * A short summary of a review, kept with the game. The dashboard, the opening explorer and the games list
 * read thousands of these without loading a single full review.
 */
import { RULES_VERSION } from '@/config/classification';
import { SERIOUS_ERRORS, ERROR_LABELS, type LabelId } from '@/config/labels';
import { diagnose, type Theme } from '../coach/ideas';
import { accuracyOf, movesByArea } from '../review/scores';
import type { GameReview, MoveReview, SkillArea } from '../review/types';
import type { ColorChar, ReviewStatus } from '../types';

/** Bump when the shape or meaning changes: digests are then rebuilt from the stored reviews. */
export const DIGEST_VERSION = 3;
/** Moves whose labels the opening explorer shows. */
export const EARLY_PLIES = 40;

/** The piece that moved. Castling is a move of the king. */
export const MEN = ['p', 'n', 'b', 'r', 'q', 'k'] as const;
export type Man = (typeof MEN)[number];
const manOf = (san: string): Man => (/^[NBRQK]/.test(san) ? (san[0].toLowerCase() as Man) : san.startsWith('O') ? 'k' : 'p');

/** Parts of the game: moves 1 to 10, 11 to 20, 21 to 30, 31 to 40, and all later ones. */
export const STAGE_NAMES = ['1 to 10', '11 to 20', '21 to 30', '31 to 40', '41 and later'] as const;
const stageOf = (index: number): number => Math.min(STAGE_NAMES.length - 1, Math.floor(index / 20));

export interface TrapNote {
  index: number;
  san: string;
  sprung: boolean | null;
}

export interface SideDigest {
  accuracy: number;
  estimate: number | null;
  moves: number;
  counts: Partial<Record<LabelId, number>>;
  /** Accuracy and number of moves. */
  areas: Partial<Record<SkillArea, [accuracy: number, moves: number]>>;
  /** Serious errors by theme: chances overlooked, tricks walked into, and the rest. */
  missed: Partial<Record<Theme, number>>;
  allowed: Partial<Record<Theme, number>>;
  habits: Partial<Record<Theme, number>>;
  /** Moves and serious errors, by the piece that moved and by the part of the game. */
  men: Partial<Record<Man, [moves: number, errors: number]>>;
  stages: [moves: number, errors: number][];
  /** Errors made short of time. */
  rushed: number;
  traps: TrapNote[];
}

export interface GameDigest {
  version: number;
  rules: number;
  /** Labels of the first moves, one letter each. */
  early: string;
  sides: Record<ColorChar, SideDigest>;
}

const LETTERS: Record<LabelId, string> = {
  book: 'k', forced: 'f', brilliant: 'B', great: 'G', miss: 'm', tricky: 't', best: 'b', excellent: 'e', good: 'g', inaccuracy: 'i', mistake: 'x', blunder: 'X',
};
const FROM_LETTER = Object.fromEntries(Object.entries(LETTERS).map(([id, c]) => [c, id])) as Record<string, LabelId>;
export const earlyLabel = (d: GameDigest | undefined, index: number): LabelId | null => (d ? (FROM_LETTER[d.early[index]] ?? null) : null);

const round = (v: number) => Math.round(v * 10) / 10;
const bump = <K extends string>(into: Partial<Record<K, number>>, key: K) => { into[key] = (into[key] ?? 0) + 1; };

function sideDigest(review: GameReview, color: ColorChar): SideDigest {
  const side = review.sides[color];
  const mine = review.moves.filter((m) => m.color === color);
  const out: SideDigest = {
    accuracy: round(side.accuracy), estimate: side.estimatedRating, moves: mine.length,
    counts: Object.fromEntries(Object.entries(side.counts).filter(([, n]) => n)) as SideDigest['counts'],
    areas: {}, missed: {}, allowed: {}, habits: {}, men: {}, stages: STAGE_NAMES.map(() => [0, 0]),
    rushed: mine.filter((m) => m.timePressure && ERROR_LABELS.has(m.label)).length,
    traps: mine.filter((m) => m.label === 'tricky' && m.trap).map((m) => ({ index: m.index, san: m.san, sprung: m.trap!.sprung })),
  };
  for (const [area, moves] of Object.entries(movesByArea(mine)) as [SkillArea, MoveReview[]][]) {
    if (moves.length) out.areas[area] = [round(accuracyOf(moves)), moves.length];
  }
  for (const m of mine) {
    const serious = SERIOUS_ERRORS.has(m.label);
    const man = (out.men[manOf(m.san)] ??= [0, 0]);
    for (const cell of [man, out.stages[stageOf(m.index)]]) {
      cell[0]++;
      cell[1] += Number(serious);
    }
    if (!serious) continue;
    const { theme, about } = diagnose(review, m.index);
    bump(about === 'missed' ? out.missed : about === 'allowed' ? out.allowed : out.habits, theme);
  }
  return out;
}

export const digestOf = (review: GameReview): GameDigest => ({
  version: DIGEST_VERSION, rules: review.rules,
  early: review.moves.slice(0, EARLY_PLIES).map((m) => LETTERS[m.label]).join(''),
  sides: { w: sideDigest(review, 'w'), b: sideDigest(review, 'b') },
});

/** What a game says about its review. `seen` is when somebody looked at it first. */
export const statusOf = (review: GameReview, seen?: number): ReviewStatus & { state: 'done' } => ({
  state: 'done', preset: review.preset, at: review.at, white: review.sides.w.accuracy, black: review.sides.b.accuracy, digest: digestOf(review), ...(seen ? { seen } : {}),
});

/** Made by this version of the app or a newer one, on another device. Newer ones have to stay readable for this one. */
export const isCurrent = (d: GameDigest | undefined): d is GameDigest => !!d && d.version >= DIGEST_VERSION && d.rules >= RULES_VERSION;
