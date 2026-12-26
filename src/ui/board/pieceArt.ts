/**
 * Original piece artwork. Each set returns SVG markup for a 100 x 100 box, so the same drawing serves
 * the board, the option previews, the share image and the GIF.
 */
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { block, club, print } from './pieces/earlier';
import { outlined, outlinedDefs, type OutlinedId } from './pieces/outlined';
import { pixel } from './pieces/pixel';
import { SILHOUETTES } from './pieces/silhouettes';
import { smooth, smoothDefs, type SmoothId } from './pieces/smooth';

export type PieceSetId = OutlinedId | SmoothId | 'pixel' | 'club' | 'print' | 'block';

interface PieceSet {
  label: string;
  draw: (t: PieceChar, c: ColorChar) => string;
  /** Gradients and clip paths the drawings refer to. Their ids start with the id of the set. */
  defs?: () => string;
  /** Fill and outline of White and of Black where pieces are only a few pixels wide. */
  flat: Record<ColorChar, [fill: string, line: string]>;
}

type Flat = PieceSet['flat'];
const inOutline = (id: OutlinedId, label: string, flat: Flat): PieceSet => ({ label, draw: (t, c) => outlined(id, t, c), defs: () => outlinedDefs(id), flat });
const inShade = (id: SmoothId, label: string, flat: Flat): PieceSet => ({ label, draw: (t, c) => smooth(id, t, c), defs: () => smoothDefs(id), flat });

export const PIECE_SETS: Record<PieceSetId, PieceSet> = {
  classic: inOutline('classic', 'Classic', { w: ['#f8ede5', '#1b1715'], b: ['#3d3a38', '#0f0e0d'] }),
  modern: inShade('modern', 'Modern', { w: ['#f8f7f5', '#6d6964'], b: ['#5d5956', '#24211f'] }),
  wood: inShade('wood', 'Wood', { w: ['#f0cf9a', '#6f4a20'], b: ['#7c4526', '#2a1207'] }),
  marble: inShade('marble', 'Marble', { w: ['#f4f3f1', '#6b6966'], b: ['#3a3c40', '#0c0c0e'] }),
  glass: inShade('glass', 'Glass', { w: ['#e6f1f4', '#5c7f8c'], b: ['#30454f', '#0a1217'] }),
  ice: inShade('ice', 'Ice', { w: ['#e8f5fc', '#4d7d9a'], b: ['#2f6f9d', '#0c2740'] }),
  metal: inShade('metal', 'Metal', { w: ['#d6d8db', '#43474c'], b: ['#8d5f2e', '#26160a'] }),
  candy: inShade('candy', 'Candy', { w: ['#fff0f6', '#c2527f'], b: ['#dd4f8d', '#5f1238'] }),
  neon: inOutline('neon', 'Neon', { w: ['#e6fdff', '#0aa5bd'], b: ['#26103a', '#ff5fd2'] }),
  pixel: { label: '8-bit', draw: pixel, flat: { w: ['#f7f3e8', '#2b2a33'], b: ['#5b5573', '#0c0b12'] } },
  club: { label: 'Club', draw: club, flat: { w: ['#f7f1e6', '#3a322b'], b: ['#4a423c', '#171310'] } },
  print: { label: 'Newspaper', draw: print, flat: { w: ['#ffffff', '#1c1917'], b: ['#1c1917', '#1c1917'] } },
  block: { label: 'Blocks', draw: block, flat: { w: ['#f7f1e6', '#5a5048'], b: ['#3c3632', '#171310'] } },
};

export const ALL_PIECES: readonly PieceChar[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export const pieceMarkup = (set: PieceSetId, type: PieceChar, color: ColorChar): string => PIECE_SETS[set].draw(type, color);
/** For small boards in lists: one shape in two colours. */
export const pieceFlat = (set: PieceSetId, type: PieceChar, color: ColorChar): string => {
  const [fill, line] = PIECE_SETS[set].flat[color];
  return `<path d="${SILHOUETTES[type]}" fill="${fill}" stroke="${line}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>`;
};
export const pieceDefs = (set: PieceSetId): string => PIECE_SETS[set].defs?.() ?? '';

/** A standalone SVG document, for canvas drawing and previews. */
export const pieceSvg = (set: PieceSetId, type: PieceChar, color: ColorChar, size = 200): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs>${pieceDefs(set)}</defs>${pieceMarkup(set, type, color)}</svg>`;
