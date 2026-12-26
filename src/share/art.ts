/** The app's own drawings as bitmaps, ready to be painted on a canvas. */
import type { LabelId } from '@/config/labels';
import type { LabelColors } from '@/config/look';
import type { ColorChar } from '@/core/types';
import type { PieceSize } from '@/store/settings';
import { PIECE_SCALE } from '@/ui/board/metrics';
import { ALL_PIECES, pieceSvg, type PieceSetId } from '@/ui/board/pieceArt';
import { boardTile, surfaceFile, type BoardTheme } from '@/ui/board/themes';
import { labelSvg, type LabelStyle } from '@/ui/common/labelArt';

/** How boards look in pictures: the reader's own choices. */
export interface Look {
  theme: BoardTheme & { last: string };
  pieces: PieceSetId;
  pieceSize: PieceSize;
  labelStyle: LabelStyle;
  colors: LabelColors;
}

export interface Art {
  look: Look;
  /** An empty board. */
  board: HTMLCanvasElement;
  /** By colour then type, such as "wn". */
  pieces: ReadonlyMap<string, HTMLCanvasElement>;
  labels: ReadonlyMap<LabelId, HTMLCanvasElement>;
}

export function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('This browser cannot draw pictures');
  return [canvas, ctx];
}

async function picture(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

async function bitmap(svg: string, size: number): Promise<HTMLCanvasElement> {
  const image = await picture(`data:image/svg+xml,${encodeURIComponent(svg)}`);
  const [canvas, ctx] = newCanvas(size, size);
  ctx.drawImage(image, 0, 0, size, size);
  return canvas;
}

async function emptyBoard(theme: BoardTheme, size: number): Promise<HTMLCanvasElement> {
  const quarter = Math.round(size / 4);
  const tile = await bitmap(boardTile(theme).replace('width="100" height="100" viewBox', `width="${quarter}" height="${quarter}" viewBox`), quarter);
  const [board, ctx] = newCanvas(quarter * 4, quarter * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ctx.drawImage(tile, x * quarter, y * quarter);
  // Without its surface, for example when offline, the board still has its colours.
  const surface = theme.surface && (await picture(surfaceFile(theme.surface)).catch(() => null));
  if (surface) {
    ctx.globalCompositeOperation = 'overlay';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(surface, 0, 0, quarter * 4, quarter * 4);
  }
  return board;
}

/** Everything needed to paint boards of `size` pixels. */
export async function loadArt(look: Look, size: number, labels: readonly LabelId[], labelSize = 96): Promise<Art> {
  const piece = Math.round((size / 8) * PIECE_SCALE[look.pieceSize]);
  const codes = (['w', 'b'] as ColorChar[]).flatMap((c) => ALL_PIECES.map((t) => [c, t] as const));
  const [board, pieces, badges] = await Promise.all([
    emptyBoard(look.theme, size),
    Promise.all(codes.map(async ([c, t]) => [`${c}${t}`, await bitmap(pieceSvg(look.pieces, t, c, piece), piece)] as const)),
    Promise.all([...new Set(labels)].map(async (id) => [id, await bitmap(labelSvg(id, look.colors[id], look.labelStyle, labelSize), labelSize)] as const)),
  ]);
  return { look, board, pieces: new Map(pieces), labels: new Map(badges) };
}

/** The same typeface everywhere, so a picture looks alike whichever device made it. */
export const FONT = '"Figtree Variable", system-ui, sans-serif';

/** Canvas text falls back to a system font unless the web font is in memory first. */
export async function loadFonts(): Promise<void> {
  await Promise.all([500, 700, 800].map((weight) => document.fonts.load(`${weight} 20px ${FONT}`, 'Aa0!'))).catch(() => {});
}
