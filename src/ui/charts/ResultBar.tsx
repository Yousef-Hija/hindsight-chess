import type { Tally } from '@/core/stats/explorer';
import { Key } from './ChartCard';

/** How games split into won, drawn and lost. The figures stand beside it, so the bar carries none. */
export function ResultBar({ t, className = '' }: { t: Tally; className?: string }) {
  const known = t.win + t.draw + t.loss;
  if (!known) return <span className={`block h-3 rounded-[3px] bg-raised ${className}`} />;
  return (
    <span className={`flex h-3 gap-0.5 overflow-hidden rounded-[3px] ${className}`} role="img" aria-label={resultText(t)} title={resultText(t)}>
      {(['win', 'draw', 'loss'] as const).map((k) => t[k] > 0 && <i key={k} style={{ width: `${(t[k] / known) * 100}%`, background: `var(--${k})` }} />)}
    </span>
  );
}

export const resultText = (t: Tally): string => [t.win && `${t.win} won`, t.draw && `${t.draw} drew`, t.loss && `${t.loss} lost`].filter(Boolean).join(', ') || 'no result yet';

export const ResultLegend = () => <><Key color="var(--win)">Won</Key><Key color="var(--draw)">Drew</Key><Key color="var(--loss)">Lost</Key></>;
