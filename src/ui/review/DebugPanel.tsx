import { useEffect, useMemo, useState } from 'react';
import { LABELS } from '@/config/labels';
import { formatScore } from '@/core/engine/uci';
import type { OpeningBook } from '@/core/openings/book';
import { explainMove } from '@/core/review/explain';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { openingBook } from '@/workers/services';

/** Shows every rule in order with what it measured. The first rule that passes gives the label. */
export function DebugPanel({ game, review, index }: { game: GameRecord; review: GameReview; index: number }) {
  const [book, setBook] = useState<OpeningBook | null>(null);
  useEffect(() => { openingBook().then(setBook, () => {}); }, []);
  const { facts: f, trace } = useMemo(() => explainMove(game, review, index, book), [game, review, index, book]);
  const first = trace.findIndex((t) => t.passed);
  const given = review.moves[index];
  const numbers: [string, string][] = [
    ['E, best move', f.before.toFixed(3)], ['E, move played', f.after.toFixed(3)], ['L', f.loss.toFixed(3)],
    ['Next best', f.second === null ? 'none' : f.second.toFixed(3)], ['Engine rank', f.rank < 0 ? `outside top ${review.positions[index].lines.length}` : String(f.rank + 1)],
    ['Score', formatScore(f.score)], ['k', f.k.toFixed(5)], ['Rating used', String(f.rating)],
    ['Depth', `${review.positions[index].depth} and ${review.positions[index + 1].depth || 'over'}`], ['Accuracy', given.label === 'forced' ? 'not counted' : given.accuracy.toFixed(1)],
  ];
  return (
    <section aria-label="Why this label" className="text-[0.86rem]">
      <dl className="grid grid-cols-2 gap-x-5 px-4 py-2">
        {numbers.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 border-b border-line py-0.5"><dt className="text-muted">{k}</dt><dd className="num font-semibold">{v}</dd></div>
        ))}
      </dl>
      <ol className="px-2 pb-2">
        {trace.map((t, i) => (
          <li key={t.label} className={`rounded-lg px-2 py-1.5 ${i === first ? 'bg-raised' : i > first ? 'opacity-55' : ''}`}>
            <p className="flex items-center gap-2 font-semibold">
              <LabelIcon id={t.label} size={18} />{LABELS[t.label].name}
              <span className="font-normal text-muted">{i === first ? 'given' : t.passed ? 'would pass, but comes later' : 'no'}</span>
            </p>
            <ul className="mt-0.5 ml-6.5 grid gap-0.5">
              {t.parts.map((p, j) => (
                <li key={j} className="flex gap-1.5">
                  <Icon name={p.ok ? 'check' : 'close'} size={14} className={`mt-[3px] ${p.ok ? '' : 'text-danger'}`} />
                  <span className={p.ok ? '' : 'text-muted'}>{p.any && <span className="text-faint">either: </span>}{p.text}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
