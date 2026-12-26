import type { PieceChar } from '@/core/chess/position';
import { useSettings } from '@/store/settings';
import { Glyph } from '@/ui/common/bits';

/** A move, with or without its number. The piece is a figurine or a letter, as chosen. Screen readers get the plain notation. */
export function San({ san, size = 17 }: { san: string; size?: number }) {
  const [, number = '', piece, rest] = /^(\d+\.(?:\.\.)?\s)?([KQRBN])?(.*)$/.exec(san)!;
  const figurine = useSettings((s) => s.notation === 'figurine');
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden="true">
        {number && <span className="mr-[0.2em]">{number.trim()}</span>}
        {piece && (figurine ? <Glyph type={piece.toLowerCase() as PieceChar} size={size} className="mr-px align-[-0.14em]" /> : piece)}
        {rest}
      </span>
      <span className="sr-only">{san}</span>
    </span>
  );
}
