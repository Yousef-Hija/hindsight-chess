import { useState } from 'react';
import { useSpeaking } from '@/audio/speech';
import type { OtherMode, Shape } from '@/core/coach/voiced/pack';
import { showCoaches } from '@/store/ui';
import { sideOf, type VoicedCoach } from '@/store/voiced';
import { useMouth } from '@/ui/common/Coach';

const Shapes = ({ shapes }: { shapes: readonly Shape[] }) => (
  <>{shapes.map(({ d, fill, stroke, width }, i) => <path key={i} d={d} fill={fill ?? 'none'} stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />)}</>
);

interface FaceProps {
  coach: VoicedCoach;
  /** The second personality. */
  other?: boolean;
  size?: number;
  className?: string;
}

/** The picture of a voiced coach. It blinks, and moves its mouth with the clips. `still`: it stands beside words that aren't being said now. */
export function VoicedFace({ coach, other = false, size = 60, className = '', still = false }: FaceProps & { still?: boolean }) {
  const ref = useMouth(useSpeaking((s) => !still && s.sounding && s.coach === coach.id));
  const { face, name } = sideOf(coach, other);
  const look = `shrink-0 rounded-lg ${className}`;
  if (!face) return <span role="img" aria-label={name} style={{ width: size, height: size, fontSize: size / 2 }} className={`grid place-items-center bg-raised font-display font-extrabold text-ink ${look}`}>{name[0]}</span>;
  const [x, y, width, height] = face.place;
  const line = face.mouthLine ?? 0;
  return (
    <svg ref={ref} width={size} height={size} viewBox={face.viewBox} role="img" aria-label={name} className={`coach-face ${look}`}>
      <image href={face.url} x={x} y={y} width={width} height={height} preserveAspectRatio="none" />
      {face.lids && <g className="coach-lids"><Shapes shapes={face.lids} /></g>}
      {face.mouth && <g transform={`translate(0 ${line})`}><g className="coach-mouth"><g transform={`translate(0 ${-line})`}><Shapes shapes={face.mouth} /></g></g></g>}
    </svg>
  );
}

/** The picture of whoever is talking. When one personality takes over from the other, everybody sees it happen. */
export function ChangingFace({ coach, other = false, size = 60, className = '' }: FaceProps) {
  const [shown, setShown] = useState({ other, turns: 0 });
  // Compared while drawing, so that the new face is there in the same moment as the new voice.
  if (shown.other !== other) setShown({ other, turns: shown.turns + 1 });
  const { glow } = sideOf(coach, other);
  return (
    <span key={shown.turns} className={`block shrink-0 rounded-lg ${shown.turns ? 'coach-turn' : ''} ${className}`} style={{ width: size, height: size, boxShadow: glow && `0 0 0 2px ${glow}, 0 0 14px ${glow}` }}>
      <VoicedFace coach={coach} other={other} size={size} className="block size-full!" />
    </span>
  );
}

/** For a coach with two personalities who come and go: half of each, cut from top to bottom. */
export function BothFaces({ coach, mode, className = '', size }: Omit<FaceProps, 'other'> & { mode: OtherMode }) {
  if (!coach.other || mode !== 'auto') return <VoicedFace coach={coach} other={mode === 'on'} size={size} className={className} />;
  return (
    <span className="relative block">
      <VoicedFace coach={coach} size={size} className={className} />
      <span className="absolute inset-0 [clip-path:polygon(56%_0,100%_0,100%_100%,44%_100%)]"><VoicedFace coach={coach} other size={size} className={className} /></span>
    </span>
  );
}

/** The same as a button that leads to the choice of coaches. With two personalities, the name says which of them it is. */
export function VoicedFaceButton({ coach, other = false, size = 60 }: Omit<FaceProps, 'className'>) {
  const { name } = sideOf(coach, other);
  return (
    <button type="button" className="mt-0.5 shrink-0 rounded-lg hover:brightness-110" style={{ width: size }} aria-label={`${name}, your coach for reviews. Choose another`} title="Choose another coach" aria-haspopup="dialog" onClick={() => showCoaches(true)}>
      <ChangingFace coach={coach} other={other} size={size} />
      {coach.other && <span className="mt-1.5 block font-display text-xs leading-none font-bold" aria-hidden="true">{name}</span>}
    </button>
  );
}
