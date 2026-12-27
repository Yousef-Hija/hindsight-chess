import { levelOf, LEVELS, rangeText } from '@/core/puzzles/level';
import { countIn, HIGHEST, LOWEST } from '@/core/puzzles/shelf';
import { usePractice } from '@/store/practice';
import { useSettings, type PuzzleLevel } from '@/store/settings';
import { LevelBars } from './LevelTag';

/** Points above and below the own rating that count as "my level". */
const MINE = 150;

export interface Range {
  from: number;
  to: number;
}

export function rangeOf(level: PuzzleLevel, own: number): Range {
  if (level === 'all') return { from: LOWEST, to: HIGHEST };
  if (level === 'mine') return { from: Math.round((own - MINE) / 50) * 50, to: Math.round((own + MINE) / 50) * 50 };
  return LEVELS.find((l) => l.id === level)!;
}

/** The chosen level with its range, for the reader's rating of today. */
export function useRange(): Range & { level: PuzzleLevel } {
  const level = useSettings((s) => s.puzzleLevel);
  const own = usePractice((s) => s.rating.value);
  return { level, ...rangeOf(level, own) };
}

/** Difficulty for a set: a row of choices, each with its Elo range. `counts` are puzzles per band of 100 points. */
export function LevelPicker({ counts, width }: { counts?: readonly number[]; width?: number }) {
  const level = useSettings((s) => s.puzzleLevel);
  const set = useSettings((s) => s.set);
  const own = usePractice((s) => s.rating.value);
  const options: { id: PuzzleLevel; name: string; at: number }[] = [{ id: 'mine', name: 'My level', at: own }, ...LEVELS.map((l) => ({ id: l.id, name: l.name, at: l.from + 1 })), { id: 'all', name: 'All levels', at: 0 }];
  return (
    <div role="radiogroup" aria-label="Difficulty" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {options.map((o) => {
        const range = rangeOf(o.id, own);
        const n = counts && countIn(counts, range.from, range.to, width);
        return (
          <button key={o.id} type="button" role="radio" aria-checked={level === o.id} disabled={n === 0} onClick={() => set({ puzzleLevel: o.id })} className="choice grid content-start gap-0.5 px-3 py-2 text-left disabled:opacity-45">
            <span className="flex items-center gap-2 font-bold">{o.name}{o.at > 0 && <LevelBars rating={levelOf(o.at).from} size={14} className="ml-auto" />}</span>
            <span className="num text-sm text-muted">{rangeText([Math.max(LOWEST, range.from), Math.min(HIGHEST, range.to)])} Elo</span>
            {n !== undefined && <span className="num text-sm text-muted">{n.toLocaleString('en')}</span>}
          </button>
        );
      })}
    </div>
  );
}
