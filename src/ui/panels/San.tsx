import type { PieceChar } from '@/core/chess/position';
import { useSettings } from '@/store/settings';
import { Glyph } from '@/ui/common/bits';

/** Fairy pieces, as the usual piece they are turned from. */
const TURNED: Record<string, [PieceChar, number]> = { G: ['q', 180], H: ['n', 180], L: ['n', 90], Z: ['n', -90] };

/** A move, with or without its number. The piece is a figurine or a letter, as chosen. Screen readers get the plain notation. */
export function San({ san, size = 17 }: { san: string; size?: number }) {
  const [, number = '', piece, rest] = /^(\d+\.(?:\.\.)?\s)?([KQRBNGHLZ])?(.*)$/.exec(san)!;
  const figurine = useSettings((s) => s.notation === 'figurine');
  const [type, turn] = (piece && TURNED[piece]) || [piece?.toLowerCase() as PieceChar, undefined];
  return (
    <span className="whitespace-nowrap" data-san={san}>
      <span aria-hidden="true">
        {number && <span className="mr-[0.2em]">{number.trim()}</span>}
        {piece && (figurine ? <Glyph type={type} turn={turn} size={size} className="mr-px align-[-0.14em]" /> : piece)}
        {rest}
      </span>
      <span className="sr-only">{san}</span>
    </span>
  );
}
