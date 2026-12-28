import { memo } from 'react';
import type { ThemeResult } from '@/core/puzzles/log';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import type { ThemeInfo } from '@/core/puzzles/themes';
import { navigate } from '@/store/route';
import { MiniBoard } from '@/ui/board/MiniBoard';

/** `picture` as the index has it: pieces, last move, side at the bottom. */
export function readPicture(picture: string | undefined): { fen: string; lastMove: { from: string; to: string }; side: 'w' | 'b' } | null {
  if (!picture) return null;
  const [fen, move, side] = picture.split(' ');
  return { fen, lastMove: { from: move.slice(0, 2), to: move.slice(2, 4) }, side: side as 'w' | 'b' };
}

/** A theme or an opening to choose: a small picture, its name, and how it went so far. `to` is its page. */
export const Tile = memo(function Tile({ name, fen, side = 'w', count, result, to }: { name: string; fen?: string; side?: 'w' | 'b'; count: string; result?: ThemeResult; to: string }) {
  return (
    <button type="button" className="panel flex items-center gap-3 p-2 pr-3 text-left hover:bg-raised" onClick={() => navigate({ screen: 'puzzles', id: to })}>
      <MiniBoard fen={fen ?? '8/8/8/8/8/8/8/8'} orientation={side} size={62} />
      <span className="grid flex-1 gap-0.5">
        <span className="leading-snug font-bold">{name}</span>
        {result ? (
          <>
            <span className="num text-sm text-muted">{result.solved} of {result.n} solved</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-[var(--button)]" aria-hidden="true"><span className="block h-full rounded-full bg-[var(--win)]" style={{ width: `${(100 * result.solved) / result.n}%` }} /></span>
          </>
        ) : <span className="num text-sm text-muted">{count}</span>}
      </span>
    </button>
  );
});

/** From the numbers per band of difficulty. */
export const countText = (counts: readonly number[] | undefined): string => `${(counts?.reduce((a, b) => a + b, 0) ?? 0).toLocaleString('en')} puzzles`;

/** `short` leaves out half of them on a phone. */
export const ThemeTiles = ({ themes, index, results, short }: { themes: readonly ThemeInfo[]; index: PuzzleIndex | null; results: Map<string, ThemeResult>; short?: boolean }) => (
  <div className={`mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 ${short ? 'max-sm:[&>*:nth-child(n+5)]:hidden' : ''}`}>
    {themes.map((t) => {
      const picture = readPicture(index?.pictures?.[t.id]);
      return <Tile key={t.id} name={t.name} fen={picture?.fen} side={picture?.side} count={index ? countText(index.themes[t.id]) : ''} result={results.get(t.id)} to={`theme-${t.id}`} />;
    })}
  </div>
);
