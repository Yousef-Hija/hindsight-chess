import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

export interface Cell {
  /** 0 to 4, or null for no cell at all. */
  level: number | null;
  /** Everything about the cell in words. */
  detail: string;
}

/** One colour, from faint to full. Nothing at all is the grey of the panel's controls. */
const shade = (level: number): string => (level ? `color-mix(in oklab, var(--accent) ${[0, 30, 53, 76, 100][level]}%, var(--panel))` : 'var(--raised)');

/** Sorts a number into 0 to 4, on a scale that ends at `most`. */
export const levelFor = (n: number, most: number): number => (n <= 0 ? 0 : Math.min(4, Math.ceil((4 * n) / Math.max(4, most))));

export const ShadeLegend = ({ from, to }: { from: ReactNode; to: ReactNode }) => (
  <span className="flex items-center gap-1.5">{from}{[0, 1, 2, 3, 4].map((l) => <i key={l} className="size-3 rounded-[3px]" style={{ background: shade(l) }} />)}{to}</span>
);

/** Little squares in rows and columns, one shade darker for more. One stop for the keyboard: arrows go from square to square. */
export function CellGrid({ rows, cols, cell, colLabels, label, rowLabelWidth = '2.1rem' }: {
  /** Names of the rows. An empty one shows nothing. */
  rows: readonly string[];
  cols: number;
  cell: (row: number, col: number) => Cell;
  /** Words above the columns. The ones marked `wide` are left out on phones. */
  colLabels: readonly { col: number; text: string; wide?: boolean }[];
  label: string;
  rowLabelWidth?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<[number, number] | null>(null);
  const move = (e: PointerEvent) => {
    const hit = (e.target as HTMLElement).dataset.cell;
    setAt(hit ? (hit.split(' ').map(Number) as [number, number]) : null);
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    setAt((old) => {
      const [r, c] = old ? [old[0] + by[0], old[1] + by[1]] : [0, 0];
      return r < 0 || c < 0 || r >= rows.length || c >= cols || cell(r, c).level === null ? old : [r, c];
    });
  };
  const shown = at && cell(...at);
  return (
    <div ref={box} className="relative rounded" role="group" aria-label={label} tabIndex={0} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `${rowLabelWidth} repeat(${cols}, minmax(0, 1fr))` }} aria-hidden="true">
        <span className="col-start-1 row-start-1 h-5" />
        {colLabels.map((l) => <span key={l.col} className={`num row-start-1 h-5 w-0 text-xs whitespace-nowrap text-muted ${l.wide ? 'max-sm:hidden' : ''}`} style={{ gridColumnStart: l.col + 2 }}>{l.text}</span>)}
        {rows.map((name, r) => (
          <span key={r} className="flex items-center text-xs text-muted" style={{ gridRowStart: r + 2, gridColumnStart: 1 }}>{name}</span>
        ))}
        {rows.flatMap((_, r) => Array.from({ length: cols }, (_x, c) => {
          const { level } = cell(r, c);
          if (level === null) return null;
          const on = at?.[0] === r && at[1] === c;
          return <span key={`${r} ${c}`} data-cell={`${r} ${c}`} className={`aspect-square max-h-6 w-full rounded-[3px] ${on ? 'ring-2 ring-ink' : ''}`} style={{ gridRowStart: r + 2, gridColumnStart: c + 2, background: shade(level) }} />;
        }))}
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-muted">{shown ? shown.detail : ''}</p>
    </div>
  );
}
