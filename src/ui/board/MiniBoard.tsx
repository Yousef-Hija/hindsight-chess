import { memo } from 'react';
import { useSettings } from '@/store/settings';
import { squareXY, type Orientation } from './Arrows';
import { BOARD_THEMES } from './themes';
import { piecesOf } from './track';

/** A small static board drawn as one SVG. */
export const MiniBoard = memo(function MiniBoard({ fen, orientation = 'w', size = 64, className = '' }: { fen: string; orientation?: Orientation; size?: number; className?: string }) {
  const theme = BOARD_THEMES[useSettings((s) => s.board)];
  const set = useSettings((s) => s.pieces);
  const squares: string[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) squares.push(`M${x} ${y}h1v1h-1z`);
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" className={`shrink-0 rounded-sm ${className}`} aria-hidden="true">
      <rect width="8" height="8" fill={theme.light} />
      <path d={squares.join('')} fill={theme.hatch ? '#c9c4b8' : theme.dark} />
      {[...piecesOf(fen)].map(([sq, code]) => {
        const [x, y] = squareXY(sq, orientation);
        return <use key={sq} href={`#${set}-${code}`} x={x} y={y} width="1" height="1" />;
      })}
    </svg>
  );
});
