import { useMemo } from 'react';
import { difficultyOf } from '@/core/training/difficulty';
import type { Puzzle } from '@/core/training/puzzles';
import type { GameRecord } from '@/core/types';
import { LevelTag } from '@/ui/puzzles/LevelTag';

/** How hard a puzzle from one's own games is, as far as that can be told. */
export function OwnLevel({ puzzle, game, className = '' }: { puzzle: Pick<Puzzle, 'exercise' | 'answers' | 'index'>; game?: GameRecord; className?: string }) {
  const { rating, spread } = useMemo(() => difficultyOf(puzzle, game), [puzzle, game]);
  return <LevelTag rating={rating} spread={spread} estimate className={className} />;
}
