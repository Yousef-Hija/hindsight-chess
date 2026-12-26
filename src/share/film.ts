/** Paints the storyboard frame by frame and hands each one to the encoder, so only two are ever in memory. */
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import type { GifReply, GifRequest } from '@/workers/gif.worker';
import { loadArt, loadFonts, type Art, type Look } from './art';
import { INKS, paintBoard, Pen } from './paint';
import { storyboard, type FilmPlan, type Frame, type Storyboard } from './storyboard';

export interface FilmOptions extends Omit<FilmPlan, 'colors'> {
  /** Width in pixels, a multiple of 8. */
  size: number;
  theme: 'dark' | 'light';
  look: Look;
}

export interface Film {
  blob: Blob;
  width: number;
  height: number;
  /** Length of one round in milliseconds. */
  ms: number;
}

const bands = (size: number): { top: number; bottom: number } => ({ top: Math.round(size * 0.1), bottom: Math.round(size * 0.14) });

function drawFrame(pen: Pen, art: Art, frame: Frame, board: Storyboard, game: GameRecord, review: GameReview, size: number): void {
  const { ctx, ink } = pen;
  const { top, bottom } = bands(size);
  const pad = size * 0.03;
  ctx.fillStyle = ink.panel;
  ctx.fillRect(0, 0, size, top + size + bottom);
  // Both players with their accuracy.
  const line = top * 0.64;
  (['w', 'b'] as const).forEach((c, i) => {
    const x = i * (size / 2) + pad;
    const text = size * 0.036;
    pen.box(x, line - text * 0.78, text * 0.86, text * 0.86, text * 0.22, c === 'w' ? '#ffffff' : '#403d39', ink.faint);
    const room = size / 2 - pad * 2;
    const score = pen.width(review.sides[c].accuracy.toFixed(1), { size: text, weight: 700 });
    pen.text(review.sides[c].accuracy.toFixed(1), x + room, line, { size: text, weight: 700, align: 'right' });
    pen.text((c === 'w' ? game.white : game.black).name, x + text * 1.25, line, { size: text, weight: 600, max: room - score - text * 1.8 });
  });
  paintBoard(pen, art, 0, top, size, frame.shot, { badge: 0.075 });
  if (frame.title) {
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = ink.ground;
    ctx.fillRect(0, top, size, size);
    ctx.globalAlpha = 1;
    const mid = top + size / 2;
    const heading = { size: size * 0.066, weight: 800, align: 'center' as const };
    const lines = pen.wrap(frame.title.heading, size * 0.84, heading).slice(0, 3);
    const rise = (lines.length - 1) * size * 0.04;
    pen.logo(size / 2 - size * 0.11, mid - size * 0.27 - rise, size * 0.22);
    lines.forEach((l, i) => pen.text(l, size / 2, mid + size * 0.03 - rise + i * size * 0.08, { ...heading, max: size * 0.9 }));
    pen.text(frame.title.line, size / 2, mid + size * 0.115 + rise, { size: size * 0.042, color: ink.muted, align: 'center' });
  }
  // What is happening, and how far along the film is.
  const y = top + size;
  const { caption } = frame;
  const text = { size: size * 0.043, weight: 650 };
  const base = y + bottom * 0.6;
  let x = pad;
  if (caption.label) {
    const icon = size * 0.066;
    ctx.drawImage(art.labels.get(caption.label)!, x, y + bottom * 0.45 - icon / 2, icon, icon);
    x += icon + size * 0.022;
  }
  const dots = board.moments * size * 0.022;
  if (caption.move) x += pen.san(caption.move, x, base, text) + size * 0.014;
  pen.text(caption.text, x, base, { ...text, max: size - x - pad - (caption.label ? 0 : dots + pad) });
  for (let i = 0; i < board.moments; i++) {
    ctx.beginPath();
    ctx.arc(size - pad - (board.moments - i - 0.5) * size * 0.022, y + bottom * 0.87, size * 0.006, 0, Math.PI * 2);
    ctx.fillStyle = i <= frame.step ? ink.text : ink.line;
    ctx.fill();
  }
}

export async function makeFilm(game: GameRecord, review: GameReview, o: FilmOptions, onProgress: (share: number) => void, signal: AbortSignal): Promise<Film> {
  const board = storyboard(game, review, { ...o, colors: o.look.colors });
  const [art] = await Promise.all([loadArt(o.look, o.size, board.labels), loadFonts()]);
  signal.throwIfAborted();
  const { top, bottom } = bands(o.size);
  const [width, height] = [o.size, o.size + top + bottom];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Every frame is read back, which is quicker from a canvas in ordinary memory.
  const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
  if (!ctx) throw new Error('This browser cannot draw pictures');
  const pen = new Pen(ctx, INKS[o.theme]);
  const worker = new Worker(new URL('../workers/gif.worker.ts', import.meta.url), { type: 'module' });
  const send = (m: GifRequest, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
  try {
    return await new Promise<Film>((resolve, reject) => {
      let painted = 0;
      let packed = 0;
      const next = () => {
        const frame = board.frames[painted];
        if (!frame) return;
        painted++;
        drawFrame(pen, art, frame, board, game, review, o.size);
        const { data } = ctx.getImageData(0, 0, width, height);
        send({ type: 'frame', rgba: data.buffer, ms: frame.ms }, [data.buffer]);
      };
      signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      worker.onerror = (e) => reject(new Error(e.message || 'The GIF encoder stopped'));
      worker.onmessage = ({ data }: MessageEvent<GifReply>) => {
        if (data.type === 'failed') reject(new Error(data.message));
        else if (data.type === 'done') resolve({ blob: new Blob([data.bytes], { type: 'image/gif' }), width, height, ms: board.frames.reduce((a, f) => a + f.ms, 0) });
        else {
          packed++;
          onProgress(packed / board.frames.length);
          if (packed === board.frames.length) send({ type: 'finish' });
          else next();
        }
      };
      send({ type: 'start', width, height });
      next();
      next();
    });
  } finally {
    worker.terminate();
  }
}
