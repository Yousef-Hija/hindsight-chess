import { useEffect } from 'react';
import { useSpeaking } from '@/audio/speech';
import { useSession } from '@/store/session';
import { Icon, type IconName } from '@/ui/common/Icon';

/** Time between moves when playing a game or line through. */
const PACE_MS = 1300;

export function useAutoplay(): void {
  const autoplay = useSession((s) => s.autoplay);
  const position = useSession((s) => (s.variation ? `v${s.variation.at}` : s.ply));
  // The coach gets to finish.
  const speaking = useSpeaking((s) => s.speaking);
  useEffect(() => {
    if (!autoplay || speaking) return;
    const t = setTimeout(() => {
      const s = useSession.getState();
      const atEnd = s.variation ? s.variation.at >= s.variation.moves.length : s.ply >= s.fens.length - 1;
      if (atEnd) s.setAutoplay(false);
      else s.step(1);
    }, PACE_MS);
    return () => clearTimeout(t);
  }, [autoplay, position, speaking]);
}

type RowButton = [icon: IconName, label: string, run: () => void, disabled?: boolean];

/** The buttons at the bottom of a panel beside a board. */
export const ButtonRow = ({ label, buttons, className = '' }: { label: string; buttons: RowButton[]; className?: string }) => (
  <div className={`flex items-center gap-1.5 bg-panel px-3 pt-2 pb-3 wide:rounded-b-lg flat:sticky flat:bottom-0 flat:z-10 ${className}`} role="group" aria-label={label}>
    {buttons.map(([icon, name, run, disabled]) => (
      <button key={name} type="button" className="btn h-11 flex-1 px-0! text-muted hover:text-ink" onClick={run} disabled={disabled} aria-label={name} title={name}><Icon name={icon} size={22} /></button>
    ))}
  </div>
);

export function Controls() {
  const { autoplay, setAutoplay, goto, step, flip } = useSession();
  const last = useSession((s) => s.fens.length - 1);
  const atStart = useSession((s) => s.ply === 0 && !s.variation);
  const atEnd = useSession((s) => (s.variation ? s.variation.at >= s.variation.moves.length : s.ply >= last));
  return (
    <ButtonRow label="Move through the game" buttons={[
      ['first', 'Start of game', () => goto(0), atStart],
      ['prev', 'Previous move', () => step(-1), atStart],
      [autoplay ? 'pause' : 'play', autoplay ? 'Pause' : 'Play moves', () => setAutoplay(!autoplay), atEnd && !autoplay],
      ['next', 'Next move', () => step(1), atEnd],
      ['last', 'End of game', () => goto(last), atEnd],
      ['flip', 'Flip board', flip],
    ]} />
  );
}
