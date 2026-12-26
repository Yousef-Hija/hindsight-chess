import { memo } from 'react';
import { squareXY, type Orientation } from './Arrows';
import { piecesOf } from './track';
import { useBoardTheme } from './useLook';

const DARK = Array.from({ length: 32 }, (_, i) => `M${(i % 4) * 2 + 1 - (Math.floor(i / 4) % 2)} ${Math.floor(i / 4)}h1v1h-1z`).join('');

/** A small static board drawn as one SVG, with plain colours and simple pieces. */
export const MiniBoard = memo(function MiniBoard({ fen, orientation = 'w', size = 64, className = '' }: { fen: string; orientation?: Orientation; size?: number; className?: string }) {
  const theme = useBoardTheme();
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" className={`shrink-0 rounded-[3px] ${className}`} aria-hidden="true">
      <rect width="8" height="8" fill={theme.light} />
      <path d={DARK} fill={theme.hatch ? '#c9c4b8' : theme.dark} />
      {[...piecesOf(fen)].map(([sq, code]) => {
        const [x, y] = squareXY(sq, orientation);
        return <use key={sq} href={`#flat-${code}`} x={x} y={y} width="1" height="1" />;
      })}
    </svg>
  );
});
