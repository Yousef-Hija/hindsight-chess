import type { Finding } from '@/core/plan/findings';

/** The two numbers behind a finding: a bar for the reader, a mark for what is usual. */
export function Compare({ c, good }: { c: NonNullable<Finding['compare']>; good?: boolean }) {
  // Ratings start far above zero, so their bar shows the stretch around both numbers.
  const [low, high] = c.unit === 'Elo' ? [Math.min(c.own, c.usual) - 250, Math.max(c.own, c.usual) + 100] : [0, c.unit === '%' && Math.max(c.own, c.usual) < 45 ? Math.max(c.own, c.usual) * 1.35 : 100];
  const at = (v: number) => `${Math.max(1.5, Math.min(100, (100 * (v - low)) / (high - low)))}%`;
  const text = (v: number) => (c.unit === '%' ? `${Math.round(v)}%` : c.unit === 'Elo' ? String(Math.round(v)) : v.toFixed(1));
  return (
    <div className="text-sm">
      <div className="flex items-baseline justify-between gap-3"><span className="text-muted">{c.what}</span><strong className="num text-base">{text(c.own)}</strong></div>
      <div className="relative mt-1 h-3 rounded-r-[4px] bg-[var(--button)]">
        <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: at(c.own), background: good ? 'var(--win)' : 'var(--accent)' }} />
        <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-[var(--marker)] ring-2 ring-panel" style={{ left: at(c.usual) }} />
      </div>
      <p className="num mt-1 flex items-center gap-1.5 text-muted"><i className="h-3 w-[3px] bg-[var(--marker)]" />{text(c.usual)}, {c.than}</p>
    </div>
  );
}

/** One finding in a list: what it is, what stands behind it, and the numbers. Stacked for narrow columns. */
export function FindingRow({ finding: f, stacked }: { finding: Finding; stacked?: boolean }) {
  const good = f.gain < 0;
  return (
    <li className={`grid gap-x-8 gap-y-2 border-t border-line py-3.5 first:border-0 first:pt-0 last:pb-0 ${stacked || !f.compare ? '' : 'md:grid-cols-[1.5fr_1fr]'}`}>
      <div className="flex items-start gap-3">
        <i className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: good ? 'var(--win)' : 'var(--marker)' }} />
        <div><h3 className="font-sans text-base font-bold"><span className="sr-only">{good ? 'Strength: ' : 'To work on: '}</span>{f.title}</h3><p className="mt-0.5 text-muted">{f.text}</p></div>
      </div>
      {f.compare && <div className={stacked ? 'pl-6' : 'max-md:pl-6'}><Compare c={f.compare} good={good} /></div>}
    </li>
  );
}
