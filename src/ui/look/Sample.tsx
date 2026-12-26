import type { LabelId } from '@/config/labels';
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { pieceSvg, type PieceSetId } from '@/ui/board/pieceArt';
import { boardBackground, type BoardTheme } from '@/ui/board/themes';
import { labelBadge, type LabelStyle } from '@/ui/common/labelArt';

/** Which piece stands where on the four squares. */
const PLACES: [PieceChar, ColorChar][] = [['q', 'b'], ['n', 'w'], ['k', 'w'], ['p', 'b']];

const urls = new Map<string, string>();
/** A piece of any set as a picture. Only the chosen set has symbols in the page. */
function pieceUrl(set: PieceSetId, type: PieceChar, color: ColorChar): string {
  const key = `${set}${color}${type}`;
  const url = urls.get(key) ?? `data:image/svg+xml,${encodeURIComponent(pieceSvg(set, type, color, 100))}`;
  urls.set(key, url);
  return url;
}

/** Four squares of a board, with or without pieces and a badge. */
export function Sample({ theme, pieces, label, labelStyle, size = 100 }: { theme: BoardTheme; pieces?: PieceSetId; label?: LabelId; labelStyle?: LabelStyle; size?: number }) {
  return (
    <span className="relative block overflow-hidden rounded-[5px]" style={{ width: size, height: size, ...boardBackground(theme, 2) }} aria-hidden="true">
      {pieces && PLACES.map(([type, color], i) => (
        <img key={type} src={pieceUrl(pieces, type, color)} alt="" className="absolute size-1/2" style={{ left: `${(i % 2) * 50}%`, top: `${Math.floor(i / 2) * 50}%` }} />
      ))}
      {label && <svg viewBox="0 0 100 100" className="absolute top-[3%] right-[3%] w-[23%]" dangerouslySetInnerHTML={{ __html: labelBadge(label, `var(--label-${label})`, labelStyle) }} />}
    </span>
  );
}
