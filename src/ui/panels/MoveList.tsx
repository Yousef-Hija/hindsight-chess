import { memo, useEffect, useMemo, useRef } from 'react';
import type { LabelId } from '@/config/labels';
import type { GameRecord } from '@/core/types';
import type { GameReview } from '@/core/review/types';
import { LabelIcon, labelInk } from '@/ui/common/bits';
import { San } from './San';

/** Labels that get an icon in the list. The rest stay quiet so the notable moves stand out. */
const QUIET: ReadonlySet<LabelId> = new Set(['excellent', 'good', 'best', 'forced']);

interface Props {
  game: GameRecord;
  review: GameReview | null;
  ply: number;
  onPick: (ply: number) => void;
  showAll?: boolean;
  /** Plies to emphasise, such as a label tour. */
  highlight?: readonly number[];
}

export const MoveList = memo(function MoveList({ game, review, ply, onPick, showAll, highlight }: Props) {
  const box = useRef<HTMLOListElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const center = () => {
      const el = current.current;
      // Scroll only this list, never the page. The list is the button's offset parent.
      const top = el ? el.offsetTop : 0;
      if (!el || top < list.scrollTop + 40 || top > list.scrollTop + list.clientHeight - 70) list.scrollTop = el ? top - list.clientHeight / 2 : 0;
    };
    center();
    // Panels above the list open and close, which changes its height.
    const watch = new ResizeObserver(center);
    watch.observe(list);
    return () => watch.disconnect();
  }, [ply, review]);
  const start = game.initialFen.split(' ');
  const offset = start[1] === 'b' ? 1 : 0;
  const first = Number(start[5] ?? 1);
  const rows = useMemo(() => {
    const out: { n: number; cells: (number | null)[] }[] = [];
    game.moves.forEach((_, i) => {
      const slot = i + offset;
      const row = Math.floor(slot / 2);
      out[row] ??= { n: first + row, cells: [null, null] };
      out[row].cells[slot % 2] = i;
    });
    return out;
  }, [game, offset, first]);
  return (
    <ol ref={box} className="thin-scroll relative overflow-y-auto py-1 text-[0.97rem]" aria-label="Moves">
      {rows.map((row) => (
        <li key={row.n} className="grid grid-cols-[2.6rem_1fr_1fr] items-center px-3 py-px even:bg-raised/60">
          <span className="num pl-1 text-sm text-faint">{row.n}.</span>
          {row.cells.map((i, side) => {
            if (i === null) return <span key={side} className="px-2 text-faint">{side === 0 ? '...' : ''}</span>;
            const move = game.moves[i];
            const label = review?.moves[i]?.label;
            const active = ply === i + 1;
            const marked = label && (showAll || !QUIET.has(label));
            return (
              <button key={side} ref={active ? current : undefined} type="button" onClick={() => onPick(i + 1)} aria-current={active ? 'step' : undefined}
                className={`flex min-h-8 items-center gap-1.5 rounded-[4px] px-1.5 text-left font-semibold hover:bg-raised aria-[current=step]:bg-chosen ${highlight?.includes(i + 1) ? 'underline decoration-2 underline-offset-4' : ''}`}>
                {marked ? <LabelIcon id={label} size={18} /> : <span className="w-[18px]" />}
                <span style={marked && !active ? labelInk(label) : undefined}><San san={move.san} /></span>
                {move.spent !== undefined && <span className={`num ml-auto text-xs font-normal ${active ? 'text-muted' : 'text-faint'}`}>{move.spent < 10 ? move.spent.toFixed(1) : Math.round(move.spent)}s</span>}
              </button>
            );
          })}
        </li>
      ))}
      {game.result !== '*' && <li className="num py-2 text-center font-display font-semibold">{game.result === '1/2-1/2' ? '½-½' : game.result}</li>}
    </ol>
  );
});
