/** What the coach says about a puzzle. Moves are marked as [[Nf3]]. */
import { ideaOf } from '@/core/coach/ideas';
import { act, mark, sentence } from '@/core/coach/say';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { isMotif, themeInfo, type ThemeInfo } from '@/core/puzzles/themes';
import type { Step } from '@/store/solve';

/** Themes of a puzzle that say something, the rarest first. */
export function tellingThemes(p: RatedPuzzle, index: PuzzleIndex | null): ThemeInfo[] {
  const count = (id: string) => index?.themes[id]?.reduce((a, b) => a + b, 0) ?? 0;
  return p.themes.filter(isMotif).sort((a, b) => count(a) - count(b)).map(themeInfo);
}

/** What the first move of the solution does, as a sentence. */
export function whatItDoes(steps: readonly Step[]): string {
  const [setup, first] = steps;
  if (!first) return '';
  const idea = ideaOf(setup.fen, steps.slice(1).map((s) => s.uci), null);
  const deed = act(idea);
  return deed ? sentence(`${mark(first.san)} ${deed}`) : `${mark(first.san)} is the move.`;
}

const seconds = (ms: number): number => Math.max(1, Math.round(ms / 1000));
/** "12 s" or "1:05" */
export const timeText = (ms: number): string => {
  const s = seconds(ms);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
