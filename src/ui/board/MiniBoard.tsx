import { memo } from 'react';
import { squareXY, type Orientation } from './Arrows';
import { piecesOf, sizeOf } from './track';
import { useBoardTheme } from './useLook';

/** Dark squares of a board, the lower left one among them. */
const dark = (n: number): string => Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)]).filter(([x, y]) => (x + n - 1 - y) % 2 === 0).map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('');
const DARK = new Map([5, 6, 8].map((n) => [n, dark(n)]));

/** A small static board drawn as one SVG, with plain colours and simple pieces. */
export const MiniBoard = memo(function MiniBoard({ fen, orientation = 'w', size = 64, className = '' }: { fen: string; orientation?: Orientation; size?: number; className?: string }) {
  const theme = useBoardTheme();
  const n = sizeOf(fen);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} className={`shrink-0 rounded-[3px] ${className}`} aria-hidden="true">
      <rect width={n} height={n} fill={theme.light} />
      <path d={DARK.get(n)} fill={theme.hatch ? '#c9c4b8' : theme.dark} />
      {[...piecesOf(fen)].map(([sq, code]) => {
        const [x, y] = squareXY(sq, orientation, n);
        return <use key={sq} href={`#flat-${code}`} x={x} y={y} width="1" height="1" />;
      })}
    </svg>
  );
});
