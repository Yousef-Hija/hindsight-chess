import { useMemo, useRef, useState } from 'react';
import type { Span, Trend, TrendPoint } from '@/core/stats/insights';
import { useSize } from '@/ui/common/useSize';

const HEIGHT = 230;
const PAD = { left: 34, right: 14, top: 12, bottom: 26 };

const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(undefined, o); return (at: number) => f.format(at); };
const DAY_NAME = fmt({ day: 'numeric', month: 'short' });
const DAY_YEAR = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const MONTH_NAME = fmt({ month: 'short', year: 'numeric' });
const YEAR_NAME = fmt({ year: 'numeric' });

export const periodName = (p: Pick<TrendPoint, 'from'>, span: Span): string =>
  span === 'day' ? DAY_YEAR(p.from) : span === 'week' ? `Week of ${DAY_YEAR(p.from)}` : span === 'month' ? MONTH_NAME(p.from) : YEAR_NAME(p.from);

/** Round limits around the data with two to four gridlines between them. */
function scaleFor(values: number[]): { low: number; high: number; ticks: number[] } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = [2, 5, 10, 20, 25].find((s) => (max - min) / s <= 3.5) ?? 25;
  const low = Math.max(0, Math.floor((min - step * 0.15) / step) * step);
  const high = Math.min(100, Math.ceil((max + step * 0.15) / step) * step);
  const ticks: number[] = [];
  for (let t = low; t <= high + 1e-6; t += step) ticks.push(t);
  return { low, high, ticks };
}

/** Accuracy by day, week, month or year, over a faint dot for every game. */
export function TrendChart({ trend, onPick }: { trend: Trend; onPick: (point: TrendPoint) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [hover, setHover] = useState<number | null>(null);
  const { points, dots, span, mean } = trend;
  const { low, high, ticks } = useMemo(() => scaleFor(dots.map((d) => d.accuracy)), [dots]);
  const [first, last] = [dots[0]?.at ?? 0, dots.at(-1)?.at ?? 1];
  const inner = Math.max(1, width - PAD.left - PAD.right);
  const x = (at: number) => PAD.left + (last === first ? 0.5 : (at - first) / (last - first)) * inner;
  const y = (v: number) => PAD.top + (1 - (v - low) / Math.max(1e-9, high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  // Dates that don't run into each other. The last one always stays.
  const labels = useMemo(() => {
    const out: TrendPoint[] = [];
    for (const p of [...points].reverse()) if (!out.length || x(out.at(-1)!.at) - x(p.at) >= 84) out.push(p);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, width]);
  const long = last - first > 300 * 86_400_000;
  const name = (p: TrendPoint) => (span === 'year' ? YEAR_NAME(p.from) : span === 'month' || long ? MONTH_NAME(p.from) : DAY_NAME(p.from));
  const nearest = (e: React.PointerEvent): number | null => {
    const at = e.clientX - box.current!.getBoundingClientRect().left;
    let best: number | null = null;
    points.forEach((p, i) => { if (best === null || Math.abs(x(p.at) - at) < Math.abs(x(points[best].at) - at)) best = i; });
    return best;
  };
  const p = hover === null ? null : points[hover];
  const meanY = mean === null ? 0 : y(mean);
  return (
    <div ref={box} className="relative cursor-pointer touch-pan-y" style={{ height: HEIGHT }} role="img" aria-label={`Accuracy over ${dots.length} games. The table has the same numbers.`}
      onPointerMove={(e) => setHover(nearest(e))} onPointerLeave={() => setHover(null)} onClick={() => p && onPick(p)}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} className="absolute inset-0 block" aria-hidden="true">
          {ticks.map((t) => <g key={t}><line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--faint)" className="num">{t}</text></g>)}
          {mean !== null && <line x1={PAD.left} x2={width - PAD.right} y1={meanY} y2={meanY} stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="6 4" />}
          {points.length > 1 && dots.map((d, i) => <circle key={i} cx={x(d.at)} cy={y(d.accuracy)} r="2.25" fill="var(--faint)" opacity="0.42" />)}
          {p && <line x1={x(p.at)} x2={x(p.at)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--faint)" />}
          <path d={points.map((q, i) => `${i ? 'L' : 'M'}${x(q.at).toFixed(1)} ${y(q.accuracy).toFixed(1)}`).join('')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((q, i) => <circle key={q.from} cx={x(q.at)} cy={y(q.accuracy)} r={i === hover ? 6 : 4.5} fill="var(--accent)" stroke="var(--panel)" strokeWidth="2" />)}
          {labels.map((q) => {
            const at = x(q.at);
            const anchor = at > width - 40 ? 'end' : at < PAD.left + 24 ? 'start' : 'middle';
            return <text key={q.from} x={anchor === 'end' ? width - 4 : anchor === 'start' ? PAD.left - 4 : at} y={HEIGHT - 6} textAnchor={anchor} fontSize="12" fill="var(--faint)">{name(q)}</text>;
          })}
        </svg>
      )}
      {p && (
        <div className="pointer-events-none absolute z-20 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-sm whitespace-nowrap shadow-panel"
          style={{ top: Math.max(0, y(p.accuracy) - 66), left: Math.min(Math.max(x(p.at), 96), Math.max(96, width - 96)), transform: 'translateX(-50%)' }}>
          <strong className="num text-base">{p.accuracy.toFixed(1)}</strong>
          <span className="ml-1.5 text-muted">{p.games === 1 ? 'one game' : `${p.games} games, ${p.low.toFixed(0)} to ${p.high.toFixed(0)}`}</span>
          <span className="block text-muted">{periodName(p, span)}</span>
        </div>
      )}
    </div>
  );
}
