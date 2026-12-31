import { Fragment, useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { mouth, useSpeaking, type Place } from '@/audio/speech';
import { splitMoves } from '@/core/coach/say';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';
import { showCoaches } from '@/store/ui';
import { San } from '@/ui/panels/San';
import { useBubbleAloud } from './aloud';
import { calm } from './calm';
import { COACH_ART } from './coachArt';
import { VoiceStatus } from './Voice';

/** How quickly the mouth follows the voice, per frame. */
const FOLLOW = 0.45;

/** Moves the mouth of a portrait with whatever can be heard. */
export function useMouth(talking: boolean): RefObject<SVGSVGElement | null> {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!talking || !svg || calm()) return;
    let open = 0;
    let frame = 0;
    const move = () => {
      open += (mouth() - open) * FOLLOW;
      svg.style.setProperty('--mouth', open.toFixed(2));
      frame = requestAnimationFrame(move);
    };
    move();
    return () => {
      cancelAnimationFrame(frame);
      svg.style.removeProperty('--mouth');
    };
  }, [talking]);
  return ref;
}

/** A portrait that blinks, and moves its mouth while its owner talks. */
export function CoachFace({ id, size = 48, label, className = '' }: { id?: CoachId; size?: number; label?: string; className?: string }) {
  const chosen = useSettings((s) => s.coach);
  const coach = id ?? chosen;
  const ref = useMouth(useSpeaking((s) => s.sounding && s.coach === coach));
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label ?? VOICES[coach].name} className={`coach-face shrink-0 rounded-lg ${className}`}
      dangerouslySetInnerHTML={{ __html: COACH_ART[coach] }} />
  );
}

/** The portrait of the reader's own coach. A tap leads to the others. */
function OwnCoach({ size, className }: { size: number; className: string }) {
  const { name } = VOICES[useSettings((s) => s.coach)];
  return (
    <button type="button" className={`shrink-0 rounded-lg hover:brightness-110 ${className}`} aria-label={`${name}, your coach. Choose another`} title="Choose another coach" aria-haspopup="dialog" onClick={() => showCoaches(true)}>
      <CoachFace size={size} className="block" />
    </button>
  );
}

interface SaysProps {
  id?: CoachId;
  /** The portrait of somebody else, instead of one of the ten. */
  face?: ReactNode;
  size?: number;
  live?: boolean;
  /** Reads the bubble aloud where the coach may talk in this place. `data-say` in the bubble holds words to be said instead of its own. */
  aloud?: Place;
  /** A colour around the bubble, which is dark then. */
  glow?: string;
  faceClass?: string;
  below?: ReactNode;
  children: ReactNode;
}

/** A coach's portrait and a speech bubble. Without an `id` it is the reader's own coach. */
export function Says({ id, face, size = 60, live, aloud, glow, faceClass = '', below, children }: SaysProps) {
  const bubble = useRef<HTMLDivElement>(null);
  useBubbleAloud(bubble, aloud);
  return (
    <div>
      <div className="flex items-start gap-3.5">
        {face ?? (id ? <CoachFace id={id} size={size} className={`mt-0.5 ${faceClass}`} /> : <OwnCoach size={size} className={`mt-0.5 ${faceClass}`} />)}
        <div ref={bubble} className="bubble min-w-0 flex-1" data-glow={glow && ''} style={glow ? ({ '--glow': glow } as CSSProperties) : undefined} aria-live={live ? 'polite' : undefined}>{children}</div>
      </div>
      {aloud && <VoiceStatus place={aloud} />}
      {below}
    </div>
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
