import { COACH_ORDER, VOICES, type CoachId } from '@/core/coach/voices';
import { navigate } from '@/store/route';
import { showCoaches } from '@/store/ui';
import { CoachFace } from '@/ui/common/Coach';

const TOP = Math.max(...COACH_ORDER.map((id) => VOICES[id].rating));

/** The game and its engine come along only when somebody wants to play. */
async function play(id: CoachId): Promise<void> {
  const { usePlay } = await import('@/store/play');
  usePlay.getState().challenge(id);
  navigate({ screen: 'play' });
}

/** All coaches with their strength. A tap leads to a game against one of them. */
export function Coaches({ className = '' }: { className?: string }) {
  return (
    <section className={`panel p-4 sm:p-5 ${className}`} aria-label="Coaches">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><h2 className="text-xl">Coaches</h2><p className="text-muted">They explain your games aloud, and play against you.</p></div>
        <button type="button" className="btn min-h-9! shrink-0" aria-haspopup="dialog" onClick={() => showCoaches(true)}>Choose yours</button>
      </div>
      <ul className="grid grid-cols-5 gap-1.5 sm:gap-2 wide:grid-cols-10">
        {COACH_ORDER.map((id) => {
          const { name, role, rating } = VOICES[id];
          return (
            <li key={id} className="min-w-0">
              <button type="button" className="choice grid w-full overflow-hidden text-center" title={role} onClick={() => void play(id)}>
                <span aria-hidden="true"><CoachFace id={id} size={100} className="block h-auto! w-full! rounded-none!" /></span>
                <span className="px-0.5 pt-1 pb-1.5 leading-tight">
                  <span className="sr-only">Play against </span><span className="block truncate font-display text-[0.85rem] font-bold sm:text-base">{name}</span> <span className="num block text-xs text-muted sm:text-sm">{rating === TOP ? 'Max' : rating}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
