import { useMemo, useRef, useState } from 'react';
import type { LabelId } from '@/config/labels';
import { formatScore } from '@/core/engine/uci';
import { expectedPoints } from '@/core/review/expected';
import type { Score } from '@/core/review/types';
import { LabelIcon } from '@/ui/common/bits';
import { useSize } from '@/ui/common/useSize';

export interface GraphPoint {
  score: Score | null;
  /** Shown in the tooltip, such as "14... Qxb2". */
  name: string;
  label?: LabelId;
  /** Draws a dot. */
  key?: boolean;
}

interface Props {
  /** One point per position, starting with the position before the first move. */
  points: GraphPoint[];
  ply?: number;
  onPick?: (ply: number) => void;
  height?: number;
  /** Positions where a new phase begins, with its name. */
  phases?: { ply: number; name: string }[];
  className?: string;
}

/**
 * White's expected points over the game: the light area is White's share, the dark area Black's.
 * Stretches the engine has not reached yet stay blank.
 * The move list next to it carries the same values as text.
 */
export function EvalGraph({ points, ply, onPick, height = 96, phases = [], className = '' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(1, points.length - 1);
  const x = (i: number) => (i / last) * width;
  const y = (s: Score) => (1 - expectedPoints(s, 'w')) * height;
  const areas = useMemo(() => {
    const out: { white: string; from: number; to: number }[] = [];
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) {
        const top = run.map((i) => `${x(i).toFixed(1)} ${y(points[i].score!).toFixed(1)}`).join('L');
        const [from, to] = [x(run[0]), x(run[run.length - 1])];
        out.push({ white: `M${from.toFixed(1)} ${height}L${top}L${to.toFixed(1)} ${height}Z`, from, to });
      }
      run = [];
    };
    points.forEach((p, i) => (p.score ? run.push(i) : flush()));
    flush();
    return out;
  }, [points, width, height]);
  const pick = (e: React.PointerEvent): number => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)));
  };
  const tip = hover !== null ? points[hover] : null;
  return (
    <div className={className}>
      <div ref={box} className={`relative touch-pan-y rounded-[4px] bg-raised ring-1 ring-[light-dark(var(--line),transparent)] ${onPick ? 'cursor-pointer' : ''}`} style={{ height }}
        role="img" aria-label={`Evaluation graph, ${last} half-moves`}
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => onPick && e.button === 0 && onPick(pick(e))}
        onPointerMoveCapture={(e) => onPick && e.buttons === 1 && onPick(pick(e))}>
        <svg width={width} height={height} className="absolute inset-0 block rounded-[4px]" aria-hidden="true">
          {areas.map((a) => (
            <g key={a.from}>
              <rect x={a.from} width={a.to - a.from} height={height} fill="var(--black-side)" />
              <path d={a.white} fill="var(--white-side)" />
            </g>
          ))}
          <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="#8f8c88" strokeOpacity="0.7" />
          {phases.map((p) => p.ply > 0 && <line key={p.name} x1={x(p.ply)} x2={x(p.ply)} y1="0" y2={height} stroke="#8f8c88" strokeOpacity="0.5" />)}
          {hover !== null && hover !== ply && <line x1={x(hover)} x2={x(hover)} y1="0" y2={height} stroke="#8f8c88" />}
          {ply !== undefined && <line x1={x(ply)} x2={x(ply)} y1="0" y2={height} stroke="var(--marker)" strokeWidth="2" />}
          {points.map((p, i) => p.key && p.label && p.score && (
            <circle key={i} cx={Math.min(width - 5, Math.max(5, x(i)))} cy={Math.min(height - 5, Math.max(5, y(p.score)))} r={i === ply || i === hover ? 5.5 : 3.8} fill={`var(--label-${p.label})`} stroke={i === ply || i === hover ? '#fff' : 'none'} strokeWidth="1.5" />
          ))}
        </svg>
        {tip?.score && (
          <div className="pointer-events-none absolute bottom-full z-20 mb-1.5 flex items-center gap-1.5 rounded-md bg-panel px-2 py-1 text-sm whitespace-nowrap shadow-panel ring-1 ring-line"
            style={{ left: Math.min(Math.max(x(hover!), 70), Math.max(70, width - 70)), transform: 'translateX(-50%)' }}>
            {tip.label && <LabelIcon id={tip.label} size={16} />}
            <strong className="num">{formatScore(tip.score)}</strong>
            <span className="text-muted">{tip.name}</span>
          </div>
        )}
      </div>
      {phases.length > 0 && width > 0 && (
        <div className="relative mt-1 h-4 text-xs text-faint" aria-hidden="true">
          {phases.map((p, i) => {
            const start = x(p.ply);
            const end = i + 1 < phases.length ? x(phases[i + 1].ply) : width;
            // A phase too short for its name goes unnamed here. The tables below still list it.
            return end - start > 66 ? <span key={p.name} className="absolute" style={{ left: start + 2 }}>{p.name}</span> : null;
          })}
        </div>
      )}
    </div>
  );
}
