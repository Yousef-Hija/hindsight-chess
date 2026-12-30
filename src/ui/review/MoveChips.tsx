import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import { useSession } from '@/store/session';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

/** Moves that belong to a lesson: a tap shows one on the board, and the button goes through all of them. */
export function MoveChips({ review, title, plies }: { review: GameReview; title: string; plies: readonly number[] }) {
  const ply = useSession((s) => s.ply);
  const { goto, setMode, setTour } = useSession.getState();
  const visit = () => {
    setMode('moves');
    setTour({ title, plies: [...plies] });
    goto(plies[0]);
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {plies.slice(0, 4).map((p) => (
        <button key={p} type="button" className="chip min-h-8! px-2! text-ink!" aria-current={p === ply ? 'step' : undefined} onClick={() => goto(p)}>
          <LabelIcon id={review.moves[p - 1].label} size={16} /><San san={moveName(review, p - 1)} size={15} />
        </button>
      ))}
      <button type="button" className="btn min-h-8! px-3! text-sm" onClick={visit}>{plies.length === 1 ? 'Go to the move' : `Go through all ${plies.length}`}</button>
    </div>
  );
}
