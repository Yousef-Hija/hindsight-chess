import { useMemo } from 'react';
import { useSettings } from '@/store/settings';
import { ALL_PIECES, pieceDefs, pieceFlat, pieceMarkup } from './pieceArt';

/** Symbols for the active piece set. Mounted once per page; boards reference them with <use>. */
export function PieceSprites() {
  const set = useSettings((s) => s.pieces);
  const html = useMemo(() => {
    const symbols = (['w', 'b'] as const).flatMap((c) => ALL_PIECES.flatMap((t) => [
      `<symbol id="${set}-${c}${t}" viewBox="0 0 100 100">${pieceMarkup(set, t, c)}</symbol>`,
      `<symbol id="flat-${c}${t}" viewBox="0 0 100 100">${pieceFlat(set, t, c)}</symbol>`,
    ]));
    return `<defs>${pieceDefs(set)}</defs>${symbols.join('')}`;
  }, [set]);
  // Not hidden with display: none, which would switch the gradients off.
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
