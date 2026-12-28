import { percent, plural } from '@/core/plural';
import { edgeOf, type Row, type Score } from '@/core/stats/career';
import type { Names } from '@/core/stats/say';
import { BarRows, type BarRow } from './BarRows';
import { ChartCard, Key } from './ChartCard';
import { resultText } from './ResultBar';
import type { ReactNode } from 'react';

/** Points on each row: what the reader took, with a mark for what could be expected. */
export interface ScoreRow {
  key: string;
  label: string;
  score: Score;
  /** The share of points to compare with. Without it, the ratings say what to expect. */
  usual?: number | null;
  onPick?: () => void;
}

/** What the ratings promise for these games, or null when they are unknown. */
export const promised = (s: Score): number | null => (s.expected === null ? null : Math.max(0, Math.min(1, s.share - edgeOf(s))));

export const scoreRows = <K extends string>(rows: readonly Row<K>[], names: Names<K>): ScoreRow[] => rows.map((r) => ({ key: r.key, label: names[r.key][0], score: r }));

const expectedOf = (r: ScoreRow): number | null => (r.usual !== undefined ? r.usual : promised(r.score));

export function ScoreCard({ title, finding, rows, first, than = 'What the ratings promise', labelWidth = '9.8rem', className, children, note }: {
  title: string;
  finding: string;
  rows: readonly ScoreRow[];
  /** Name of the first column of the table. */
  first: string;
  /** What the marks stand for. */
  than?: string;
  labelWidth?: string;
  className?: string;
  children?: ReactNode;
  note?: string;
}) {
  const marked = rows.some((r) => expectedOf(r) !== null);
  const bars: BarRow[] = rows.map((r) => {
    const expected = expectedOf(r);
    return {
      key: r.key, segments: [{ value: r.score.share, color: 'var(--accent)' }], value: r.score.games ? percent(r.score.share) : '', onPick: r.onPick, ...(expected === null ? {} : { tick: expected }),
      label: <>{r.label}<span className="num ml-1.5 text-sm text-muted">{r.score.games.toLocaleString('en')}</span></>,
      detail: r.score.games ? `${r.label}: ${percent(r.score.share)} of the points in ${plural(r.score.games, 'game')} (${resultText(r.score)})${expected === null ? '' : `. ${than}: ${percent(expected)}`}` : `${r.label}: no games`,
    };
  });
  return (
    <ChartCard title={title} finding={finding} className={className} legend={<><Key color="var(--accent)">Share of the points</Key>{marked && <Key shape="tick" color="var(--marker)">{than}</Key>}</>}
      table={{ head: [first, 'Games', 'Won', 'Drew', 'Lost', 'Score', ...(marked ? ['Expected'] : [])], rows: rows.map((r) => { const e = expectedOf(r); return [r.label, r.score.games, r.score.win, r.score.draw, r.score.loss, r.score.games ? percent(r.score.share) : '', ...(marked ? [e === null ? '' : percent(e)] : [])]; }) }}>
      <BarRows max={1} rows={bars} labelWidth={labelWidth} />
      {note && <p className="mt-2 text-sm text-muted">{note}</p>}
      {children}
    </ChartCard>
  );
}
