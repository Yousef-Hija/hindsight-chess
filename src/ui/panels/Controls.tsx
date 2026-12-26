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

export function Controls({ className = '' }: { className?: string }) {
  const { autoplay, setAutoplay, goto, step, flip } = useSession();
  const last = useSession((s) => s.fens.length - 1);
  const atStart = useSession((s) => s.ply === 0 && !s.variation);
  const atEnd = useSession((s) => (s.variation ? s.variation.at >= s.variation.moves.length : s.ply >= last));
  const button = (icon: IconName, label: string, run: () => void, disabled = false) => (
    <button type="button" className="btn btn-quiet h-12 flex-1 px-0!" onClick={run} disabled={disabled} aria-label={label} title={label}><Icon name={icon} size={24} /></button>
  );
  return (
    <div className={`flex items-center wide:rounded-b-[11px] ${className}`} role="group" aria-label="Move through the game">
      {button('first', 'Start of game', () => goto(0), atStart)}
      {button('prev', 'Previous move', () => step(-1), atStart)}
      {button(autoplay ? 'pause' : 'play', autoplay ? 'Pause' : 'Play moves', () => setAutoplay(!autoplay), atEnd && !autoplay)}
      {button('next', 'Next move', () => step(1), atEnd)}
      {button('last', 'End of game', () => goto(last), atEnd)}
      {button('flip', 'Flip board', flip)}
    </div>
  );
}
