import { useId, type ReactNode } from 'react';

export interface BarSegment {
  value: number;
  color: string;
}

export interface BarRow {
  key: string;
  label: ReactNode;
  /** Laid end to end from the baseline. */
  segments: BarSegment[];
  /** The one number at the end of the bar. */
  value: string;
  /** A reference mark on the same scale. */
  tick?: number;
  /** Everything the bar stands for, shown on hover and focus and read out. */
  detail: string;
  onPick?: () => void;
}

/** Horizontal bars from one baseline. Each row is its own hover target. */
export function BarRows({ rows, max, labelWidth = '8.5rem' }: { rows: BarRow[]; max?: number; labelWidth?: string }) {
  const id = useId();
  const top = max ?? Math.max(1e-9, ...rows.map((r) => Math.max(r.tick ?? 0, r.segments.reduce((s, x) => s + x.value, 0))));
  return (
    <ul className="grid gap-0.5">
      {rows.map((r) => {
        const shown = r.segments.filter((s) => s.value > 0);
        const Tag = r.onPick ? 'button' : 'div';
        return (
          <li key={r.key} className="group relative">
            <Tag {...(r.onPick ? { type: 'button' as const, onClick: r.onPick, 'aria-describedby': `${id}-${r.key}` } : { tabIndex: 0, role: 'img', 'aria-label': r.detail })}
              className="grid w-full items-center gap-3 rounded-md px-1.5 py-1.5 text-left hover:bg-raised focus-visible:bg-raised" style={{ gridTemplateColumns: `${labelWidth} 1fr` }}>
              <span className="truncate">{r.label}</span>
              <span className="flex items-center gap-2">
                <span className="relative flex h-4 flex-1 gap-0.5 border-l border-faint">
                  {shown.map((s, i) => <span key={i} className={`h-full ${i === shown.length - 1 ? 'rounded-r-[4px]' : ''}`} style={{ width: `${(s.value / top) * 100}%`, background: s.color }} />)}
                  {r.tick !== undefined && <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-[var(--marker)] ring-2 ring-panel" style={{ left: `${(r.tick / top) * 100}%` }} />}
                </span>
                <span className="num w-11 shrink-0 text-right font-semibold">{r.value}</span>
              </span>
            </Tag>
            <span id={`${id}-${r.key}`} aria-hidden="true" className="pointer-events-none absolute right-2 bottom-full z-20 hidden max-w-72 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-sm shadow-panel group-focus-within:block group-hover:block">{r.detail}</span>
          </li>
        );
      })}
    </ul>
  );
}
