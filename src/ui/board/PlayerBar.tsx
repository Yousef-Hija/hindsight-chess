import { useMemo } from 'react';
import { material, parseFen, pieceCount, toSide, other, type ColorChar, type PieceChar } from '@/core/chess/position';
import { formatClock } from '@/core/pgn/time';
import { Figure, Glyph } from '@/ui/common/bits';

const NAMES: Record<PieceChar, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' };
const START_COUNT: [PieceChar, number, number][] = [['q', 5, 1], ['r', 4, 2], ['b', 3, 2], ['n', 2, 2], ['p', 1, 8]];

/** Pieces of the other colour this player has won, and the material lead in pawns. */
export function captures(fen: string, color: ColorChar): { taken: { type: PieceChar; n: number }[]; lead: number } {
  const { board } = parseFen(fen);
  const enemy = other(toSide(color));
  const taken = START_COUNT.map(([type, code, n]) => ({ type, n: Math.max(0, n - pieceCount(board, code, enemy)) })).filter((t) => t.n);
  return { taken, lead: material(board, toSide(color)) - material(board, enemy) };
}

interface Props {
  name: string;
  rating: number | null;
  title?: string;
  color: ColorChar;
  fen: string;
  clock?: number | null;
  active?: boolean;
  /** Shown right of the name, such as "You". */
  note?: string;
}

export function PlayerBar({ name, rating, title, color, fen, clock, active, note }: Props) {
  const { taken, lead } = useMemo(() => captures(fen, color), [fen, color]);
  return (
    <div className="flex h-11 items-center gap-2.5 px-0.5">
      <span className={`grid size-8 shrink-0 place-items-center rounded-md border border-line ${color === 'w' ? 'bg-[#f6f3ec]' : 'bg-[#3a3532]'}`} role="img" aria-label={color === 'w' ? 'White' : 'Black'}>
        <Figure type="p" color={color} size={24} />
      </span>
      <div className="flex flex-1 flex-col justify-center leading-tight">
        <div className="flex items-baseline gap-1.5 truncate">
          {title && <span className="rounded bg-ink px-1 text-xs font-bold text-panel">{title}</span>}
          <span className="truncate font-semibold">{name}</span>
          {rating !== null && <span className="num text-sm text-muted">{rating}</span>}
          {note && <span className="text-xs text-faint">{note}</span>}
        </div>
        <div className="flex h-4 items-center" role={taken.length ? 'img' : undefined} aria-label={taken.length ? `Captured ${taken.map((t) => `${t.n} ${NAMES[t.type]}${t.n > 1 ? 's' : ''}`).join(', ')}${lead > 0 ? `, ahead by ${lead}` : ''}` : undefined}>
          {taken.map((t) => (
            <span key={t.type} className="mr-1.5 flex">
              {Array.from({ length: t.n }, (_, i) => (
                <Glyph key={i} type={t.type} side={color === 'w' ? 'b' : 'w'} size={15} className={i ? '-ml-1.5' : ''} />
              ))}
            </span>
          ))}
          {lead > 0 && <span className="num text-xs font-semibold text-muted">+{lead}</span>}
        </div>
      </div>
      {clock !== undefined && clock !== null && (
        <span className={`num rounded-md px-2.5 py-1 text-[1.05rem] font-semibold ${active ? 'bg-solid text-on-solid' : 'border border-line bg-panel text-muted'}`}>
          <span className="sr-only">{color === 'w' ? 'White' : 'Black'} has </span>
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
}
