import { memo, useMemo } from 'react';
import { playUcis } from '@/core/chess/replay';
import { formatScore, scoreValue } from '@/core/engine/uci';
import type { EngineLine } from '@/core/review/types';
import type { LiveState } from '@/ui/common/useLive';
import { San } from './San';

const SHOWN_MOVES = 9;

/** Score of a line, light when White is ahead and dark when Black is. */
export function ScoreChip({ line }: { line: Pick<EngineLine, 'score'> }) {
  const white = scoreValue(line.score, 'w') >= 0;
  return (
    <span className={`num inline-block min-w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-sm font-bold ${white ? 'bg-[var(--white-side)] text-[#26221f] ring-1 ring-line' : 'bg-[var(--black-side)] text-[#f6f3ec]'}`}>
      {formatScore(line.score)}
    </span>
  );
}

const Line = memo(function Line({ fen, line, onPlay }: { fen: string; line: EngineLine; onPlay: (ucis: string[]) => void }) {
  const key = line.pv.slice(0, SHOWN_MOVES).join(' ');
  const moves = useMemo(() => playUcis(fen, key.split(' ')), [fen, key]);
  const first = Number(fen.split(' ')[5] ?? 1);
  const black = fen.split(' ')[1] === 'b' ? 1 : 0;
  return (
    <li className="flex items-center gap-2 border-t border-line px-3 py-1.5 first:border-t-0">
      <ScoreChip line={line} />
      <span className="flex flex-1 items-center overflow-hidden whitespace-nowrap [mask-image:linear-gradient(90deg,#000_88%,transparent)]">
        {moves.map((m, i) => {
          const slot = i + black;
          const number = slot % 2 === 0 ? `${first + slot / 2}.` : i === 0 ? `${first}...` : '';
          return (
            <button key={i} type="button" onClick={() => onPlay(moves.slice(0, i + 1).map((x) => x.uci))} className={`flex shrink-0 items-center rounded px-1 py-0.5 hover:bg-raised ${i === 0 ? 'font-semibold' : 'text-muted'}`}>
              {number && <span className="num mr-0.5 text-xs text-faint">{number}</span>}
              <San san={m.san} size={15} />
            </button>
          );
        })}
      </span>
    </li>
  );
});

/** Live engine output for a position. Clicking a move plays the line up to it. */
export function EngineLines({ fen, live, count, onPlay }: { fen: string; live: LiveState; count: number; onPlay: (ucis: string[]) => void }) {
  if (live.error) return <p role="alert" className="px-3 py-2 text-sm text-danger">The engine could not run: {live.error}</p>;
  if (live.result && !live.result.lines.length) return <p className="px-3 py-2 text-muted">The game is over here: {formatScore(live.result.score)}</p>;
  const lines = live.result?.lines.slice(0, count) ?? [];
  return (
    <ul aria-label="Engine lines" style={{ minHeight: count * 41 }}>
      {lines.map((l, i) => <Line key={i} fen={fen} line={l} onPlay={onPlay} />)}
      {!lines.length && <li className="px-3 py-2 text-sm text-muted">Thinking</li>}
    </ul>
  );
}

export const depthText = (live: LiveState): string =>
  live.result && live.result.depth ? `Depth ${live.result.depth}${live.running && live.nps ? `, ${(live.nps / 1e6).toFixed(1)}M positions/s` : ''}` : '';
