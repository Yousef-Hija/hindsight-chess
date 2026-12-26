import { Fragment, type ReactNode } from 'react';
import { splitMoves } from '@/core/coach/say';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';
import { San } from '@/ui/panels/San';
import { COACH_ART } from './coachArt';

export function CoachFace({ id, size = 48, className = '' }: { id?: CoachId; size?: number; className?: string }) {
  const chosen = useSettings((s) => s.coach);
  const coach = id ?? chosen;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={VOICES[coach].name} className={`shrink-0 rounded-[22%] ${className}`}
      dangerouslySetInnerHTML={{ __html: COACH_ART[coach] }} />
  );
}

/** Text with its moves drawn as figurines. Moves that `open` knows about can be clicked. */
export function CoachText({ text, open }: { text: string; open?: (san: string) => (() => void) | undefined }) {
  return (
    <>
      {splitMoves(text).map((part, i): ReactNode => {
        if ('text' in part) return <Fragment key={i}>{part.text}</Fragment>;
        const visit = open?.(part.san);
        const move = <San san={part.san} size={15} />;
        return visit
          ? <button key={i} type="button" onClick={visit} className="rounded font-semibold underline decoration-line decoration-2 underline-offset-3 hover:decoration-ink">{move}</button>
          : <strong key={i} className="font-semibold">{move}</strong>;
      })}
    </>
  );
}
