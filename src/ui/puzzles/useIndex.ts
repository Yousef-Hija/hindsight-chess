import { useEffect, useState } from 'react';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { shelf } from '@/workers/puzzles';

/** The table of contents of the puzzle files. `error` says why there is none. */
export function useShelfIndex(): { index: PuzzleIndex | null; error: string | null; again: () => void } {
  const [index, setIndex] = useState<PuzzleIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    shelf.index().then((i) => live && setIndex(i)).catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [round]);
  return { index, error, again: () => setRound((r) => r + 1) };
}

export const useIndex = (): PuzzleIndex | null => useShelfIndex().index;
