import { useMemo } from 'react';
import { gameFens } from '@/core/chess/replay';
import { outcomeFor } from '@/core/import/online';
import { gameDay } from '@/core/pgn/day';
import { describeTimeControl } from '@/core/pgn/time';
import { plural } from '@/core/plural';
import type { GameRecord } from '@/core/types';
import { useReviews } from '@/store/reviews';
import { MiniBoard } from '@/ui/board/MiniBoard';

const SIGNS = { win: 'M50 24V76M24 50H76', draw: 'M26 38H74M26 62H74', loss: 'M24 50H76' };
/** A small square with plus, equals or minus. */
const ResultMark = ({ outcome }: { outcome: keyof typeof SIGNS }) => (
  <svg width="17" height="17" viewBox="0 0 100 100" className="shrink-0" aria-hidden="true"><rect width="100" height="100" rx="18" fill={`var(--${outcome})`} /><path d={SIGNS[outcome]} stroke="#fff" strokeWidth="15" /></svg>
);

/** The reader's accuracy, or the mean of both players when nobody knows which side is theirs. Null without a review. */
export const userAccuracy = (g: GameRecord): number | null =>
  g.review.state === 'done' ? (g.userColor === 'b' ? g.review.black : g.userColor === 'w' ? g.review.white : (g.review.white + g.review.black) / 2) : null;

/** A game in a list: how it ended, who played, and where its review stands. */
export function GameButton({ game: g, isNew, onOpen }: { game: GameRecord; isNew?: boolean; onOpen: () => void }) {
  const finalFen = useMemo(() => gameFens(g).at(-1)!, [g]);
  const outcome = g.userColor ? outcomeFor(g, g.userColor) : null;
  const verdict = outcome === 'win' ? 'Won' : outcome === 'loss' ? 'Lost' : outcome === 'draw' ? 'Drew' : g.result === '1/2-1/2' ? '½-½' : g.result === '*' ? 'Open' : g.result;
  const accuracy = userAccuracy(g);
  const job = useReviews((s) => s.jobs[g.id]);
  return (
    <button type="button" className="flex flex-1 items-center gap-3 py-2 text-left" onClick={onOpen}>
      <MiniBoard fen={finalFen} orientation={g.userColor ?? 'w'} size={64} />
      <span className="flex-1">
        {(['w', 'b'] as const).map((c) => {
          const p = c === 'w' ? g.white : g.black;
          return <span key={c} className="flex items-center gap-2 font-semibold"><i className={`size-3 shrink-0 rounded-[2px] ring-1 ring-[var(--input-edge)] ${c === 'w' ? 'bg-white' : 'bg-[#45423e]'}`} /><span className="truncate">{p.name} <span className="num font-normal text-muted">{p.rating}</span></span></span>;
        })}
        <span className="block truncate text-sm text-muted">{isNew && <span className="mr-1.5 rounded-[3px] bg-[var(--marker)] px-1.5 py-px font-display text-xs font-bold text-[#23211e]">New</span>}{[g.opening ?? g.eco, describeTimeControl(g.timeControl), gameDay(g)].filter(Boolean).join(', ')}</span>
      </span>
      <span className="w-20 shrink-0 text-right">
        <span className="flex items-center justify-end gap-1.5 font-display text-[1.08rem] font-bold">{outcome && outcome !== 'unknown' && <ResultMark outcome={outcome} />}{verdict}</span>
        <span className="num block text-sm text-muted">{job?.state === 'running' ? `${Math.round((job.progress?.fraction ?? 0) * 100)}% done` : job?.state === 'queued' ? 'In the queue' : accuracy !== null ? `${accuracy.toFixed(1)}%` : g.review.state === 'partial' ? 'Paused' : plural(Math.ceil(g.moves.length / 2), 'move')}</span>
      </span>
    </button>
  );
}
