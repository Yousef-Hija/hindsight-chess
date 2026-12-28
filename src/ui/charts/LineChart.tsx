import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useSize } from '@/ui/common/useSize';

export interface LinePoint {
  at: number;
  value: number;
  /** Said in the box for this point besides the number. */
  note?: string;
}

export interface LineSeries {
  id: string;
  name: string;
  color: string;
  points: LinePoint[];
}

const PAD = { left: 42, right: 16, top: 12, bottom: 26 };
const DAY = 86_400_000;
const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(undefined, o); return (at: number) => f.format(at); };
const SHORT = fmt({ day: 'numeric', month: 'short' });
const FULL = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const MONTH = fmt({ month: 'short', year: 'numeric' });

/** Round limits around the data, with two to five gridlines. */
export function niceScale(values: readonly number[], least = 40): { low: number; high: number; ticks: number[] } {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < least) [min, max] = [(min + max - least) / 2, (min + max + least) / 2];
  const step = [2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => (max - min) / s <= 4) ?? 2000;
  const low = Math.floor(min / step) * step;
  const high = Math.ceil(max / step) * step;
  return { low, high, ticks: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step) };
}

/** Values over time, one line per series, all on one scale. `least` is the smallest stretch that the scale covers. */
export function LineChart({ series, height = 240, label, unit = '', goal, least }: { series: readonly LineSeries[]; height?: number; label: string; unit?: string; goal?: { value: number; name: string }; least?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(box);
  const [hover, setHover] = useState<number | null>(null);
  const shown = useMemo(() => series.filter((s) => s.points.length), [series]);
  const times = useMemo(() => [...new Set(shown.flatMap((s) => s.points.map((p) => p.at)))].sort((a, b) => a - b), [shown]);
  const { low, high, ticks } = useMemo(() => niceScale([...shown.flatMap((s) => s.points.map((p) => p.value)), ...(goal ? [goal.value] : [])], least), [shown, goal, least]);
  const first = times[0] ?? 0;
  const last = times.at(-1) ?? 1;
  const inner = Math.max(1, width - PAD.left - PAD.right);
  const x = (at: number) => PAD.left + (last === first ? 0.5 : (at - first) / (last - first)) * inner;
  const y = (v: number) => PAD.top + (1 - (v - low) / (high - low)) * (height - PAD.top - PAD.bottom);
  const long = last - first > 300 * DAY;
  const labels = useMemo(() => {
    const n = Math.max(1, Math.min(6, Math.floor(inner / 95)));
    if (last === first) return [first];
    return Array.from({ length: n + 1 }, (_, i) => first + ((last - first) * i) / n);
  }, [inner, first, last]);
  const move = (e: PointerEvent) => {
    const at = e.clientX - box.current!.getBoundingClientRect().left;
    let best = 0;
    times.forEach((t, i) => { if (Math.abs(x(t) - at) < Math.abs(x(times[best]) - at)) best = i; });
    setHover(best);
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    setHover((h) => Math.max(0, Math.min(times.length - 1, (h ?? times.length) + step)));
  };
  const at = hover === null ? null : times[Math.min(hover, times.length - 1)];
  /** What each line stood at then: its latest value up to that moment. */
  const read = at === null ? [] : shown.flatMap((s) => { const p = s.points.findLast((q) => q.at <= at); return p ? [{ s, p }] : []; });
  if (!times.length) return null;
  return (
    <div ref={box} className="relative touch-pan-y rounded" style={{ height }} role="group" aria-label={label} tabIndex={0} onPointerMove={move} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onKeyDown={key}>
      {width > 0 && (
        <svg width={width} height={height} className="absolute inset-0 block" aria-hidden="true">
          {ticks.map((t) => <g key={t}><line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--faint)" className="num">{t}</text></g>)}
          {goal && <line x1={PAD.left} x2={width - PAD.right} y1={y(goal.value)} y2={y(goal.value)} stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="6 4" />}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={height - PAD.bottom} stroke="var(--faint)" />}
          {shown.map((s) => (
            <g key={s.id}>
              {s.points.length > 1 && <path d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
              <circle cx={x(s.points.at(-1)!.at)} cy={y(s.points.at(-1)!.value)} r="4.5" fill={s.color} stroke="var(--panel)" strokeWidth="2" />
            </g>
          ))}
          {read.map(({ s, p }) => <circle key={s.id} cx={x(p.at)} cy={y(p.value)} r="5" fill={s.color} stroke="var(--panel)" strokeWidth="2" />)}
          {labels.map((t, i) => <text key={t} x={i === 0 ? PAD.left - 4 : i === labels.length - 1 ? width - 4 : x(t)} y={height - 6} textAnchor={labels.length === 1 ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} fontSize="12" fill="var(--faint)">{(long ? MONTH : SHORT)(t)}</text>)}
        </svg>
      )}
      {at !== null && read.length > 0 && (
        <div className="pointer-events-none absolute top-0 z-20 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-sm whitespace-nowrap shadow-panel" style={{ left: Math.min(Math.max(x(at), 90), Math.max(90, width - 90)), transform: 'translateX(-50%)' }} role="status">
          {read.map(({ s, p }) => (
            <span key={s.id} className="flex items-center gap-1.5">
              {shown.length > 1 && <i className="size-2.5 rounded-full" style={{ background: s.color }} />}
              <strong className="num text-base">{Math.round(p.value)}{unit}</strong>
              {shown.length > 1 && <span className="text-muted">{s.name}</span>}
              {p.note && p.at === at && <span className="text-muted">{p.note}</span>}
            </span>
          ))}
          <span className="block text-muted">{FULL(at)}</span>
        </div>
      )}
    </div>
  );
}
