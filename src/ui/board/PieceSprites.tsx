import { useMemo } from 'react';
import { useSettings } from '@/store/settings';
import { ALL_PIECES, pieceDefs, pieceFlat, pieceMarkup } from './pieceArt';

const part = (id: string, place: string): string => `<use href="#${id}" ${place}/>`;
const turned = (id: string, by: number): string => part(id, `width="100" height="100" transform="rotate(${by} 50 50)"`);
/** The first piece with a small knight in front of it. */
const mounted = (id: string, knight: string): string => part(id, 'x="-3" y="-3" width="86" height="86"') + part(knight, 'x="43" y="41" width="58" height="58"');
/** Fairy pieces borrow from the usual ones, the way problem books print them: turned over, turned to a side, or two in one. */
const FAIRY: Record<string, (id: (t: string) => string) => string> = {
  g: (id) => turned(id('q'), 180), h: (id) => turned(id('n'), 180), l: (id) => turned(id('n'), 90), z: (id) => turned(id('n'), -90),
  m: (id) => mounted(id('q'), id('n')), c: (id) => mounted(id('r'), id('n')), a: (id) => mounted(id('b'), id('n')),
};

/** Symbols for the active piece set. Mounted once per page; boards reference them with <use>. */
export function PieceSprites() {
  const set = useSettings((s) => s.pieces);
  const html = useMemo(() => {
    const symbols = (['w', 'b'] as const).flatMap((c) => ALL_PIECES.flatMap((t) => [
      `<symbol id="${set}-${c}${t}" viewBox="0 0 100 100">${pieceMarkup(set, t, c)}</symbol>`,
      `<symbol id="flat-${c}${t}" viewBox="0 0 100 100">${pieceFlat(set, t, c)}</symbol>`,
    ]));
    for (const c of ['w', 'b']) for (const [t, draw] of Object.entries(FAIRY)) for (const own of [set, 'flat']) symbols.push(`<symbol id="${own}-${c}${t}" viewBox="0 0 100 100">${draw((x) => `${own}-${c}${x}`)}</symbol>`);
    return `<defs>${pieceDefs(set)}</defs>${symbols.join('')}`;
  }, [set]);
  // Not hidden with display: none, which would switch the gradients off.
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
