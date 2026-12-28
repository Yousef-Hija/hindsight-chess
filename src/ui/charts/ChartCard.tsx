import { useState, type ReactNode } from 'react';
import { Icon } from '@/ui/common/Icon';

export interface ChartTable {
  head: string[];
  rows: (string | number)[][];
}

/** One chart with its headline finding, and the same numbers as a table. */
export function ChartCard({ title, finding, table, legend, className = '', children }: { title: string; finding: ReactNode; table: ChartTable; legend?: ReactNode; className?: string; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`panel flex flex-col p-4 sm:p-5 ${className}`} aria-label={title}>
      <header>
        <div className="flex items-start gap-3">
          <h2 className="flex-1 text-lg">{title}</h2>
          <button type="button" className="btn btn-quiet -my-1 min-h-9! px-2.5! text-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}><Icon name={asTable ? 'insights' : 'list'} size={17} />{asTable ? 'Chart' : 'Table'}</button>
        </div>
        <p className="mt-1.5 max-w-prose text-muted">{finding}</p>
      </header>
      <div className="mt-4 flex-1">
        {asTable ? (
          <div className="thin-scroll max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <thead><tr>{table.head.map((h, i) => <th key={h} scope="col" className={`sticky top-0 border-b border-line bg-panel py-1.5 font-semibold ${i ? 'pl-3 text-right' : 'min-w-24 text-left'}`}>{h}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {r.map((c, j) => (j ? <td key={j} className="num py-1.5 pl-3 text-right">{c}</td> : <th key={j} scope="row" className="py-1.5 text-left font-normal">{c}</th>))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <>{legend && <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">{legend}</div>}{children}</>}
      </div>
    </section>
  );
}

/** Legend entry: a swatch in the shape of the mark, and its name in text ink. */
export function Key({ color, shape = 'box', children }: { color: string; shape?: 'box' | 'tick' | 'line'; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      {shape === 'box' ? <i className="size-3 rounded-[3px]" style={{ background: color }} />
        : shape === 'tick' ? <i className="h-3.5 w-0.5" style={{ background: color }} />
          : <i className="w-4 border-t-[1.5px] border-dashed" style={{ borderColor: color }} />}
      {children}
    </span>
  );
}
