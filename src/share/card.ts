/** The shareable picture of a review: a key position, both accuracies, every label count and the evaluation graph. */
import { ERROR_LABELS, LABEL_ORDER, LABELS } from '@/config/labels';
import { START_FEN } from '@/core/chess/position';
import { coachScript } from '@/core/coach/comment';
import { plainText } from '@/core/coach/say';
import type { CoachId } from '@/core/coach/voices';
import { readable } from '@/core/color';
import { describeTimeControl } from '@/core/pgn/time';
import { expectedPoints } from '@/core/review/expected';
import { keyMoments } from '@/core/review/scores';
import type { GameReview } from '@/core/review/types';
import { graphPoints, moveName } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import type { Arrow, Orientation } from '@/ui/board/Arrows';
import { LINE_COLOR } from '@/ui/board/lineArrows';
import { loadArt, loadFonts, newCanvas, type Art, type Look } from './art';
import { INKS, paintBoard, paintGraph, Pen, type Shot } from './paint';

export type CardFormat = 'wide' | 'tall';

export interface CardOptions {
  format: CardFormat;
  theme: 'dark' | 'light';
  /** The position on the board, counted in half-moves. */
  ply: number;
  orientation: Orientation;
  look: Look;
  coach: CoachId;
}

export const CARD_SIZE: Record<CardFormat, [number, number]> = { wide: [1600, 900], tall: [1080, 1350] };

/** The position to show when nobody chose one: the move that mattered most, or the end of the game. */
export const cardPly = (review: GameReview): number => (keyMoments(review.moves, 1)[0] ?? review.moves.length - 1) + 1;

/** The position after `ply` half-moves with its label, and an arrow for the better move after an error. */
export function shotAt(review: GameReview, ply: number, orientation: Orientation): Shot {
  const m = review.moves[ply - 1];
  const arrows: Arrow[] = m && m.bestUci && m.bestUci !== m.uci && ERROR_LABELS.has(m.label)
    ? [{ from: m.bestUci.slice(0, 2), to: m.bestUci.slice(2, 4), color: LINE_COLOR }] : [];
  return { fen: review.positions[ply].fen, orientation, lastMove: m ? { from: m.uci.slice(0, 2), to: m.uci.slice(2, 4) } : null, label: m?.label ?? null, arrows };
}

const POINTS: Record<string, [string, string]> = { '1-0': ['1', '0'], '0-1': ['0', '1'], '1/2-1/2': ['½', '½'] };
const TILE = {
  w: { fill: '#ffffff', text: '#262421', quiet: '#5e5b57' },
  b: { fill: '#262421', text: '#ffffff', quiet: '#c9c7c4' },
} as const;

function playerTile(pen: Pen, game: GameRecord, review: GameReview, color: ColorChar, x: number, y: number, w: number, h: number): void {
  const p = color === 'w' ? game.white : game.black;
  const side = review.sides[color];
  const t = TILE[color];
  const pad = 22;
  pen.box(x, y, w, h, 10, t.fill, pen.ink.line);
  const points = POINTS[game.result]?.[color === 'w' ? 0 : 1];
  if (points) pen.text(points, x + w - pad, y + 42, { size: 32, weight: 800, color: t.text, align: 'right' });
  const room = w - pad * 2 - (points ? 40 : 0);
  pen.text(p.name, x + pad, y + 38, { size: 25, weight: 700, color: t.text, max: room });
  pen.text(p.rating === null ? (color === 'w' ? 'White' : 'Black') : `${color === 'w' ? 'White' : 'Black'}, rated ${p.rating}`, x + pad, y + 64, { size: 19, color: t.quiet, max: room });
  const big = pen.text(side.accuracy.toFixed(1), x + pad, y + h - 53, { size: 62, weight: 800, color: t.text });
  pen.text('accuracy', x + pad + big + 10, y + h - 53, { size: 20, color: t.quiet });
  if (side.estimatedRating !== null) pen.text(`Played like ${side.estimatedRating} (estimate)`, x + pad, y + h - 20, { size: 19, color: t.quiet, max: w - pad * 2 });
}

function header(pen: Pen, game: GameRecord, review: GameReview, x: number, y: number, w: number): void {
  pen.logo(x - 2, y - 3, 50);
  pen.text('Hindsight', x + 58, y + 32, { size: 28, weight: 800 });
  const date = game.date ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${game.date}T12:00`)) : '';
  const about = [game.timeControl.base === null ? '' : describeTimeControl(game.timeControl), date].filter(Boolean).join(', ');
  pen.text(about, x + w, y + 31, { size: 20, color: pen.ink.muted, align: 'right', max: w - 230 });
  const title = review.opening?.name ?? game.opening ?? (game.initialFen === START_FEN ? 'Chess game' : 'From a set position');
  pen.text(title, x, y + 98, { size: 38, weight: 800, max: w });
}

/** The two sides of the table, as small squares in their own colour. */
function sideChip(pen: Pen, color: ColorChar, x: number, y: number, size: number): void {
  pen.box(x, y, size, size, size * 0.24, TILE[color].fill, pen.ink.faint);
}

const countStyle = (n: number, pen: Pen, size: number, color: string) => ({ size, weight: n ? 800 : 500, color: n ? readable(color, pen.ink.ground, 3) : pen.ink.faint, align: 'center' as const });

/** Every label in one row, with White's count above it and Black's below. */
function countStrip(pen: Pen, art: Art, review: GameReview, x: number, y: number, w: number): void {
  const head = 34;
  const cell = (w - head) / LABEL_ORDER.length;
  sideChip(pen, 'w', x, y + 5, 20);
  sideChip(pen, 'b', x, y + 85, 20);
  LABEL_ORDER.forEach((id, i) => {
    const cx = x + head + cell * (i + 0.5);
    const [white, black] = [review.sides.w.counts[id], review.sides.b.counts[id]];
    pen.text(String(white), cx, y + 24, countStyle(white, pen, 26, art.look.colors[id]));
    pen.ctx.drawImage(art.labels.get(id)!, cx - 19, y + 36, 38, 38);
    pen.text(String(black), cx, y + 104, countStyle(black, pen, 26, art.look.colors[id]));
  });
}

/** The same counts as a table with names, for the tall format. */
function countTable(pen: Pen, art: Art, review: GameReview, x: number, y: number, w: number, h: number): void {
  const head = 40;
  const row = (h - head) / LABEL_ORDER.length;
  const [left, right] = [x + 24, x + w - 24];
  sideChip(pen, 'w', left - 11, y + 4, 22);
  sideChip(pen, 'b', right - 11, y + 4, 22);
  LABEL_ORDER.forEach((id, i) => {
    const top = y + head + row * i;
    pen.ctx.fillStyle = pen.ink.line;
    pen.ctx.fillRect(x, top - 0.75, w, 1.5);
    const mid = top + row / 2;
    const [white, black] = [review.sides.w.counts[id], review.sides.b.counts[id]];
    pen.text(String(white), left, mid + 9, countStyle(white, pen, 27, art.look.colors[id]));
    pen.ctx.drawImage(art.labels.get(id)!, x + 52, mid - 15, 30, 30);
    pen.text(LABELS[id].name, x + 91, mid + 7, { size: 20, weight: 600, max: w - 91 - 48 });
    pen.text(String(black), right, mid + 9, countStyle(black, pen, 27, art.look.colors[id]));
  });
}

/** What happened on the board: the label, the move, and what the coach has to say. */
function caption(pen: Pen, art: Art, review: GameReview, text: string, ply: number, x: number, y: number, w: number, rows: number): void {
  const m = review.moves[ply - 1];
  if (!m) return;
  pen.ctx.drawImage(art.labels.get(m.label)!, x, y, 46, 46);
  const style = { size: 27, weight: 700 };
  const used = pen.san(moveName(review, ply - 1), x + 60, y + 33, style);
  pen.text(LABELS[m.label].phrase, x + 60 + used + 8, y + 33, { ...style, max: w - 68 - used });
  pen.sentences(text, w, rows, { size: 21 }).forEach((line, i) => pen.text(line, x, y + 78 + i * 29, { size: 21, color: pen.ink.muted }));
}

export async function drawCard(game: GameRecord, review: GameReview, o: CardOptions): Promise<HTMLCanvasElement> {
  const [width, height] = CARD_SIZE[o.format];
  // Whole pixels per square, or thin lines would show between them.
  const size = o.format === 'wide' ? 784 : 696;
  const [art] = await Promise.all([loadArt(o.look, size, LABEL_ORDER), loadFonts()]);
  const [canvas, ctx] = newCanvas(width, height);
  const pen = new Pen(ctx, INKS[o.theme]);
  ctx.fillStyle = pen.ink.ground;
  ctx.fillRect(0, 0, width, height);
  const shot = shotAt(review, o.ply, o.orientation);
  const points = graphPoints(review).map((p) => ({ e: expectedPoints(p.score, 'w'), color: p.key && p.label ? o.look.colors[p.label] : undefined }));
  const words = plainText(coachScript(game, review, o.coach)[o.ply] ?? '');
  const board = { coordinates: true, badge: 0.062, radius: 6 };
  if (o.format === 'wide') {
    paintBoard(pen, art, 58, 58, size, shot, board);
    const [x, w] = [892, 652];
    header(pen, game, review, x, 56, w);
    playerTile(pen, game, review, 'w', x, 178, (w - 16) / 2, 184);
    playerTile(pen, game, review, 'b', x + (w + 16) / 2, 178, (w - 16) / 2, 184);
    countStrip(pen, art, review, x, 388, w);
    paintGraph(pen, x, 518, w, 126, points, { at: o.ply });
    caption(pen, art, review, words, o.ply, x, 672, w, 4);
  } else {
    const [x, w] = [48, 984];
    header(pen, game, review, x, 44, w);
    playerTile(pen, game, review, 'w', x, 164, (w - 16) / 2, 176);
    playerTile(pen, game, review, 'b', x + (w + 16) / 2, 164, (w - 16) / 2, 176);
    paintBoard(pen, art, x, 362, size, shot, board);
    countTable(pen, art, review, x + size + 24, 362, w - size - 24, size);
    paintGraph(pen, x, 1078, w, 84, points, { at: o.ply });
    caption(pen, art, review, words, o.ply, x, 1182, w, 3);
  }
  return canvas;
}

export const toBlob = (canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> =>
  new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The picture could not be saved'))), type));
