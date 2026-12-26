/** The app's own drawings as bitmaps, ready to be painted on a canvas. */
import type { LabelId } from '@/config/labels';
import type { ColorChar } from '@/core/types';
import { ALL_PIECES, pieceSvg, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, boardTile, type BoardTheme, type BoardThemeId } from '@/ui/board/themes';
import { labelSvg } from '@/ui/common/labelArt';

export interface Look {
  board: BoardThemeId;
  pieces: PieceSetId;
}

export interface Art {
  theme: BoardTheme;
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

async function bitmap(svg: string, size: number): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await image.decode();
  const [canvas, ctx] = newCanvas(size, size);
  ctx.drawImage(image, 0, 0, size, size);
  return canvas;
}

/** Everything needed to paint boards of `size` pixels. */
export async function loadArt(look: Look, size: number, labels: readonly LabelId[], labelSize = 96): Promise<Art> {
  const theme = BOARD_THEMES[look.board];
  const square = Math.round(size / 8);
  const quarter = Math.round(size / 4);
  const codes = (['w', 'b'] as ColorChar[]).flatMap((c) => ALL_PIECES.map((t) => [c, t] as const));
  const [tile, pieces, badges] = await Promise.all([
    bitmap(boardTile(theme).replace('width="100" height="100" viewBox', `width="${quarter}" height="${quarter}" viewBox`), quarter),
    Promise.all(codes.map(async ([c, t]) => [`${c}${t}`, await bitmap(pieceSvg(look.pieces, t, c, square), square)] as const)),
    Promise.all([...new Set(labels)].map(async (id) => [id, await bitmap(labelSvg(id, labelSize), labelSize)] as const)),
  ]);
  const [board, ctx] = newCanvas(quarter * 4, quarter * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ctx.drawImage(tile, x * quarter, y * quarter);
  return { theme, board, pieces: new Map(pieces), labels: new Map(badges) };
}

export const SANS = '"Hanken Grotesk Variable", system-ui, sans-serif';
export const DISPLAY = '"Besley Variable", Georgia, serif';

/** Canvas text falls back to a system font unless the web fonts are in memory first. */
export async function loadFonts(): Promise<void> {
  const sample = 'Aa0!';
  await Promise.all([`500 20px ${SANS}`, `700 20px ${SANS}`, `650 20px ${DISPLAY}`].map((f) => document.fonts.load(f, sample))).catch(() => {});
}
