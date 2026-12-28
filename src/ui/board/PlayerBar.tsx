import { useMemo } from 'react';
import { material, parseFen, pieceCount, toSide, other, type ColorChar, type PieceChar } from '@/core/chess/position';
import type { CoachId } from '@/core/coach/voices';
import { formatClock } from '@/core/pgn/time';
import { CoachFace } from '@/ui/common/Coach';
import { Glyph } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';

const NAMES: Record<PieceChar, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' };
const START_COUNT: [PieceChar, number, number][] = [['q', 5, 1], ['r', 4, 2], ['b', 3, 2], ['n', 2, 2], ['p', 1, 8]];

/** Pieces of the other colour this player has won, and the material lead in pawns. */
export function captures(fen: string, color: ColorChar): { taken: { type: PieceChar; n: number }[]; lead: number } {
  const { board } = parseFen(fen);
  const enemy = other(toSide(color));
  const taken = START_COUNT.map(([type, code, n]) => ({ type, n: Math.max(0, n - pieceCount(board, code, enemy)) })).filter((t) => t.n);
  return { taken, lead: material(board, toSide(color)) - material(board, enemy) };
}

/** The portrait of a coach, or a stand-in for one: a pawn on a light or a dark tile, which also tells the side. */
export function Avatar({ color, face, size = 34, className = '' }: { color: ColorChar; face?: CoachId | null; size?: number; className?: string }) {
  const side = color === 'w' ? 'White' : 'Black';
  if (face) return <CoachFace id={face} size={size} label={side} className={`rounded-[4px]! ${className}`} />;
  return (
    <span className={`grid shrink-0 place-items-end overflow-hidden rounded-[4px] ${color === 'w' ? 'bg-[#e4e2e0] text-[#8c8986]' : 'bg-[#55524e] text-[#a9a6a2]'} ${className}`} style={{ width: size, height: size }} role="img" aria-label={side}>
      <Glyph type="p" size={size} className="translate-y-[4%] scale-[.92]" />
    </span>
  );
}

const CLOCK: Record<ColorChar, [active: string, idle: string]> = {
  w: ['bg-white text-[#262421]', 'bg-[#989795] text-[#262421]'],
  b: ['bg-[#262421] text-white ring-1 ring-white/12', 'bg-[#262421]/70 text-[#ececeb] ring-1 ring-white/8'],
};

interface Props {
  name: string;
  /** Set when a coach sits here. */
  face?: CoachId | null;
  rating: number | null;
  title?: string;
  color: ColorChar;
  fen: string;
  clock?: number | null;
  active?: boolean;
  /** Shown right of the name, such as "You". */
  note?: string;
}

export function PlayerBar({ name, face, rating, title, color, fen, clock, active, note }: Props) {
  const { taken, lead } = useMemo(() => captures(fen, color), [fen, color]);
  return (
    <div className="@container flex h-11 items-center gap-2">
      <Avatar color={color} face={face} />
      <div className="flex flex-1 flex-col justify-center leading-tight">
        <div className="flex items-baseline gap-1.5 truncate">
          {title && <span className="rounded-[3px] bg-[#7c2929] px-1 text-[0.72rem] font-bold text-white">{title}</span>}
          <span className="truncate text-[0.9rem] font-bold">{name}</span>
          {rating !== null && <span className="num text-[0.88rem] text-muted">({rating})</span>}
          {note && <span className="text-xs text-muted @max-[18rem]:hidden">{note}</span>}
        </div>
        <div className="flex h-4 items-center" role={taken.length ? 'img' : undefined} aria-label={taken.length ? `Captured ${taken.map((t) => `${t.n} ${NAMES[t.type]}${t.n > 1 ? 's' : ''}`).join(', ')}${lead > 0 ? `, ahead by ${lead}` : ''}` : undefined}>
          {taken.map((t) => (
            <span key={t.type} className="mr-1 flex">
              {Array.from({ length: t.n }, (_, i) => (
                <Glyph key={i} type={t.type} side={color === 'w' ? 'b' : 'w'} size={16} className={i ? '-ml-2' : ''} />
              ))}
            </span>
          ))}
          {lead > 0 && <span className="num ml-0.5 text-xs font-semibold text-muted">+{lead}</span>}
        </div>
      </div>
      {clock !== undefined && clock !== null && (
        <span className={`num flex h-[34px] min-w-28 items-center justify-end gap-3 rounded-[4px] px-2.5 @max-[18rem]:min-w-24 @max-[18rem]:gap-2 text-[1.28rem] leading-none font-semibold ${CLOCK[color][active ? 0 : 1]}`}>
          <span className="sr-only">{color === 'w' ? 'White' : 'Black'} has </span>
          {active && <Icon name="clock" size={18} className="mr-auto" />}
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
}
