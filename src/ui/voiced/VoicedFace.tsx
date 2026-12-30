import { useSpeaking } from '@/audio/speech';
import type { Shape } from '@/core/coach/voiced/pack';
import { showCoaches } from '@/store/ui';
import type { VoicedCoach } from '@/store/voiced';
import { useMouth } from '@/ui/common/Coach';

const Shapes = ({ shapes }: { shapes: readonly Shape[] }) => (
  <>{shapes.map(({ d, fill, stroke, width }, i) => <path key={i} d={d} fill={fill ?? 'none'} stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />)}</>
);

/** The picture of a voiced coach. It blinks, and moves its mouth with the clips. */
export function VoicedFace({ coach, size = 60, className = '' }: { coach: Pick<VoicedCoach, 'id' | 'name' | 'face'>; size?: number; className?: string }) {
  const ref = useMouth(useSpeaking((s) => s.sounding && s.coach === coach.id));
  const { face } = coach;
  const look = `shrink-0 rounded-lg ${className}`;
  if (!face) return <span role="img" aria-label={coach.name} style={{ width: size, height: size, fontSize: size / 2 }} className={`grid place-items-center bg-raised font-display font-extrabold text-ink ${look}`}>{coach.name[0]}</span>;
  const [x, y, width, height] = face.place;
  const line = face.mouthLine ?? 0;
  return (
    <svg ref={ref} width={size} height={size} viewBox={face.viewBox} role="img" aria-label={coach.name} className={`coach-face ${look}`}>
      <image href={face.url} x={x} y={y} width={width} height={height} preserveAspectRatio="none" />
      {face.lids && <g className="coach-lids"><Shapes shapes={face.lids} /></g>}
      {face.mouth && <g transform={`translate(0 ${line})`}><g className="coach-mouth"><g transform={`translate(0 ${-line})`}><Shapes shapes={face.mouth} /></g></g></g>}
    </svg>
  );
}

/** The same as a button that leads to the choice of coaches. */
export const VoicedFaceButton = ({ coach, size = 60 }: { coach: VoicedCoach; size?: number }) => (
  <button type="button" className="mt-0.5 shrink-0 rounded-lg hover:brightness-110" aria-label={`${coach.name}, your coach for reviews. Choose another`} title="Choose another coach" aria-haspopup="dialog" onClick={() => showCoaches(true)}>
    <VoicedFace coach={coach} size={size} className="block" />
  </button>
);
