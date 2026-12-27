import { useMemo } from 'react';
import type { FairyPiece } from '@/core/problems/catalog';
import { fromOf, toOf } from '@/core/problems/play';
import { Arena } from '@/core/problems/rules';
import { MiniBoard } from '@/ui/board/MiniBoard';

/** Diagrams that show the moves: the piece in the middle, and for a grasshopper something to hop over. */
const SHOWN: Record<string, string> = { g: '8/8/8/1p1P4/8/1P1G1p2/8/3p4 w - - 0 1' };
const middle = (letter: string): string => `8/8/8/8/3${letter.toUpperCase()}4/8/8/8 w - - 0 1`;

/** A fairy piece: its picture, its name, and where it can go. The small one stands beside a board, with no heading above it. */
export function PieceGuide({ piece, small }: { piece: FairyPiece; small?: boolean }) {
  const fen = SHOWN[piece.letter] ?? middle(piece.letter);
  const targets = useMemo(() => {
    const a = new Arena(fen);
    const from = [...a.board].findIndex((c) => c && c < 16 && c > 6);
    return a.legal().filter((m) => fromOf(m) === from).map((m) => [toOf(m) % 8, 7 - Math.floor(toOf(m) / 8), a.board[toOf(m)] !== 0] as const);
  }, [fen]);
  const size = small ? 104 : 148;
  const Name = small ? 'h2' : 'h3';
  return (
    <div className="flex items-start gap-3.5">
      <span className="relative shrink-0" style={{ width: size, height: size }}>
        <MiniBoard fen={fen} size={size} />
        <svg viewBox="0 0 8 8" className="absolute inset-0" aria-hidden="true">
          {targets.map(([x, y, takes]) => (takes ? <circle key={`${x}${y}`} cx={x + 0.5} cy={y + 0.5} r=".42" fill="none" stroke="#e0483a" strokeWidth=".13" /> : <circle key={`${x}${y}`} cx={x + 0.5} cy={y + 0.5} r=".19" fill="#e0483a" />))}
        </svg>
      </span>
      <div>
        <Name className="flex items-center gap-1.5 text-lg"><svg width="26" height="26" viewBox="0 0 100 100" aria-hidden="true"><use href={`#flat-w${piece.letter}`} width="100" height="100" /></svg><span className="capitalize">{piece.name}</span></Name>
        <p className="mt-1 text-[0.97rem]">{piece.text}</p>
      </div>
    </div>
  );
}
