import type { PieceChar } from '@/core/chess/position';
import { Glyph } from '@/ui/common/bits';

/** A move with its piece letter drawn as a figurine, with or without a move number. Screen readers get the plain notation. */
export function San({ san, size = 17 }: { san: string; size?: number }) {
  const [, number = '', piece, rest] = /^(\d+\.(?:\.\.)?\s)?([KQRBN])?(.*)$/.exec(san)!;
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden="true">
        {number && <span className="mr-[0.2em]">{number.trim()}</span>}
        {piece && <Glyph type={piece.toLowerCase() as PieceChar} size={size} className="mr-px align-[-0.14em]" />}
        {rest}
      </span>
      <span className="sr-only">{san}</span>
    </span>
  );
}
