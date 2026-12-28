import type { RatingPoint } from '@/core/stats/career';

/** A small line without axes, for a number that stands beside it. It fills the width it gets. */
export function Spark({ points, color, height = 34, className = '' }: { points: readonly RatingPoint[]; color: string; height?: number; className?: string }) {
  if (points.length < 2) return <span className={className} style={{ height }} />;
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [first, last] = [points[0].at, points.at(-1)!.at];
  // Small changes stay small: the line needs 30 points to fill its height.
  const span = Math.max(30, high - low);
  const x = (at: number) => (last === first ? 100 : ((at - first) / (last - first)) * 100);
  const y = (v: number) => 90 - ((v - (low + high - span) / 2) / span) * 80;
  const end = points.at(-1)!;
  return (
    <span className={`relative block pr-1.5 ${className}`} style={{ height }} aria-hidden="true">
      <span className="relative block h-full">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block size-full overflow-visible">
          <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(2)} ${y(p.value).toFixed(2)}`).join('')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <i className="absolute size-2 -translate-1/2 rounded-full ring-2 ring-panel" style={{ left: '100%', top: `${y(end.value)}%`, background: color }} />
      </span>
    </span>
  );
}
