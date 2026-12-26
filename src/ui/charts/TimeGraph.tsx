import { useMemo, useRef, useState } from 'react';
import { LABELS } from '@/config/labels';
import { formatClock } from '@/core/pgn/time';
import { moveName } from '@/core/review/view';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { useSize } from '@/ui/common/useSize';

const HEIGHT = 128;
const PAD_LEFT = 34;

/** A round step that splits the axis into two to four parts. */
function niceStep(max: number): number {
  for (const s of [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200]) if (max / s <= 3.4) return s;
  return Math.ceil(max / 3 / 3600) * 3600;
}

export const spentText = (s: number): string => (s < 10 ? `${s.toFixed(1)} s` : s < 100 ? `${Math.round(s)} s` : formatClock(s));

/** Seconds spent on every move: White above the line, Black below, on one scale. */
export function TimeGraph({ game, review, ply, onPick }: { game: GameRecord; review: GameReview; ply?: number; onPick: (ply: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [hover, setHover] = useState<number | null>(null);
  const offset = game.initialFen.split(' ')[1] === 'b' ? 1 : 0;
  const { max, step } = useMemo(() => {
    const top = Math.max(1, ...game.moves.map((m) => m.spent ?? 0));
    return { max: top, step: niceStep(top) };
  }, [game]);
  const slots = Math.ceil((game.moves.length + offset) / 2);
  const slot = Math.max(0, width - PAD_LEFT) / Math.max(1, slots);
  const bar = Math.max(1.5, Math.min(24, slot - 2));
  const half = HEIGHT / 2;
  const scale = (half - 9) / max;
  const x = (row: number) => PAD_LEFT + row * slot + (slot - bar) / 2;
  const ticks: number[] = [];
  for (let t = step; t <= max; t += step) ticks.push(t);
  const row = (i: number) => Math.floor((i + offset) / 2);
  const black = (i: number) => (i + offset) % 2 === 1;
  const at = (e: React.PointerEvent): number | null => {
    const r = box.current!.getBoundingClientRect();
    const n = Math.floor((e.clientX - r.left - PAD_LEFT) / slot);
    const i = n * 2 - offset + (e.clientY - r.top > half ? 1 : 0);
    return i >= 0 && i < game.moves.length ? i : null;
  };
  const tip = hover === null ? null : game.moves[hover];
  return (
    <figure>
      <div ref={box} className="relative cursor-pointer touch-pan-y" style={{ height: HEIGHT }} role="img" aria-label="Time spent on each move. The move list shows the same numbers."
        onPointerMove={(e) => setHover(at(e))} onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => { const i = at(e); if (i !== null) onPick(i + 1); }}>
        <svg width={width} height={HEIGHT} className="absolute inset-0 block" aria-hidden="true">
          {ticks.map((t) => [half - t * scale, half + t * scale].map((y) => <line key={`${t}${y}`} x1={PAD_LEFT} x2={width} y1={y} y2={y} stroke="var(--line)" />))}
          {ticks.map((t) => <text key={t} x={PAD_LEFT - 6} y={half - t * scale + 4} textAnchor="end" fontSize="11" fill="var(--faint)">{t < 60 ? `${t}s` : `${t / 60}m`}</text>)}
          {hover !== null && <rect x={PAD_LEFT + row(hover) * slot} width={slot} y="0" height={HEIGHT} fill="var(--raised)" />}
          {game.moves.map((m, i) => {
            if (m.spent === undefined) return null;
            const h = Math.max(1, m.spent * scale);
            const r = Math.min(4, bar / 2, h);
            const [left, w] = [x(row(i)), bar];
            const d = black(i)
              ? `M${left} ${half}h${w}v${h - r}q0 ${r} ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}Z`
              : `M${left} ${half}h${w}v${-(h - r)}q0 ${-r} ${-r} ${-r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${r}Z`;
            return <path key={i} d={d} fill={black(i) ? 'var(--black-side)' : 'var(--white-side)'} stroke={i + 1 === ply ? 'var(--marker)' : 'var(--faint)'} strokeWidth={i + 1 === ply ? 2 : 0.75} />;
          })}
          <line x1={PAD_LEFT} x2={width} y1={half} y2={half} stroke="var(--faint)" />
          {review.moves.map((m) => {
            const spent = game.moves[m.index].spent;
            if (!m.timePressure || spent === undefined || !['blunder', 'mistake', 'miss', 'inaccuracy'].includes(m.label)) return null;
            const y = half + (black(m.index) ? 1 : -1) * Math.min(half - 6, spent * scale + 6);
            return <circle key={m.index} cx={x(row(m.index)) + bar / 2} cy={y} r="4.5" fill={LABELS[m.label].color} stroke="var(--panel)" strokeWidth="2" />;
          })}
        </svg>
        {tip && tip.spent !== undefined && (
          <div className="pointer-events-none absolute bottom-full z-20 mb-1 rounded-lg border border-line bg-panel px-2 py-1 text-sm whitespace-nowrap shadow-panel"
            style={{ left: Math.min(Math.max(x(row(hover!)), 100), Math.max(100, width - 100)), transform: 'translateX(-50%)' }}>
            <strong className="num">{spentText(tip.spent)}</strong> <span className="text-muted">{moveName(review, hover!)}{tip.clock !== undefined ? `, ${formatClock(tip.clock)} left` : ''}</span>
          </div>
        )}
      </div>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-1.5"><i className="size-3 rounded-[3px] border border-faint bg-[var(--white-side)]" />White, above</span>
        <span className="flex items-center gap-1.5"><i className="size-3 rounded-[3px] border border-faint bg-[var(--black-side)]" />Black, below</span>
      </figcaption>
    </figure>
  );
}
