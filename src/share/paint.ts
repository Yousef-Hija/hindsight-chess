/** Canvas painting shared by the review picture and the GIF. */
import { Chess } from 'chess.js';
import { LABELS, type LabelId } from '@/config/labels';
import type { PieceChar } from '@/core/chess/position';
import { squareXY, arrowPath, type Arrow, type Orientation } from '@/ui/board/Arrows';
import { SILHOUETTES } from '@/ui/board/pieceArt';
import { trackPieces } from '@/ui/board/track';
import { LOGO_EYE, LOGO_PAWN } from '@/ui/common/logoArt';
import { DISPLAY, SANS, type Art } from './art';

export interface Ink {
  ground: string;
  panel: string;
  raised: string;
  line: string;
  text: string;
  muted: string;
  faint: string;
  whiteSide: string;
  blackSide: string;
}

/** The app's two palettes. Pictures can use either, whatever the screen shows. */
export const INKS: Record<'dark' | 'light', Ink> = {
  dark: { ground: '#151413', panel: '#1f1d1c', raised: '#2a2826', line: '#3a3734', text: '#f1ece3', muted: '#b1a99e', faint: '#979086', whiteSide: '#f1ece3', blackSide: '#4a4541' },
  light: { ground: '#e6e4df', panel: '#fbfaf8', raised: '#f0eeea', line: '#d6d2ca', text: '#1d1a18', muted: '#5f5952', faint: '#6a635c', whiteSide: '#ffffff', blackSide: '#3a3532' },
};

export interface TextStyle {
  size: number;
  weight?: number;
  display?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** Widest it may get. Text shrinks a little first, and is cut with an ellipsis after that. */
  max?: number;
}

export class Pen {
  constructor(readonly ctx: CanvasRenderingContext2D, readonly ink: Ink) {}

  private font(s: TextStyle, size = s.size): void {
    this.ctx.font = `${s.weight ?? 500} ${size}px ${s.display ? DISPLAY : SANS}`;
  }

  width(text: string, s: TextStyle): number {
    this.font(s);
    return this.ctx.measureText(text).width;
  }

  /** Writes one line with its baseline at `y` and returns its width. */
  text(text: string, x: number, y: number, s: TextStyle): number {
    const { ctx } = this;
    this.font(s);
    let width = ctx.measureText(text).width;
    if (s.max && width > s.max) {
      this.font(s, Math.max(s.size * 0.8, (s.size * s.max) / width));
      width = ctx.measureText(text).width;
      while (width > s.max && text.length > 2) {
        text = `${text.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
        width = ctx.measureText(text).width;
      }
    }
    ctx.fillStyle = s.color ?? this.ink.text;
    ctx.textAlign = s.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
    return width;
  }

  /** A move with its piece as a figurine, such as "14... ♕xb2". Returns its width. */
  san(text: string, x: number, y: number, s: TextStyle): number {
    const { ctx } = this;
    const [, number = '', piece, rest] = /^(\d+\.(?:\.\.)?\s)?([KQRBN])?(.*)$/.exec(text)!;
    let at = x;
    if (number) at += this.text(number.trim(), at, y, s) + s.size * 0.24;
    if (piece) {
      const scale = (s.size * 1.02) / 88;
      ctx.save();
      ctx.translate(at - 12 * scale, y - 88 * scale + s.size * 0.09);
      ctx.scale(scale, scale);
      ctx.fillStyle = s.color ?? this.ink.text;
      ctx.fill(new Path2D(SILHOUETTES[piece.toLowerCase() as PieceChar]));
      ctx.restore();
      at += 78 * scale;
    }
    return at + this.text(rest, at, y, s) - x;
  }

  box(x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!stroke) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  logo(x: number, y: number, size: number, ground: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    ctx.fillStyle = this.ink.text;
    ctx.fill(new Path2D(LOGO_EYE));
    ctx.fillStyle = ground;
    ctx.fill(new Path2D(LOGO_PAWN));
    ctx.restore();
  }

  /** Breaks text into lines no wider than `width`. */
  wrap(text: string, width: number, s: TextStyle): string[] {
    this.font(s);
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && this.ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return line ? [...lines, line] : lines;
  }

  /** As many whole sentences as fit into `rows` lines. Cuts the first one short only when it doesn't fit by itself. */
  sentences(text: string, width: number, rows: number, s: TextStyle): string[] {
    const parts = text.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((p) => p.trim()) ?? [text];
    let best = this.wrap(parts[0], width, s);
    for (let n = 2; n <= parts.length; n++) {
      const lines = this.wrap(parts.slice(0, n).join(' '), width, s);
      if (lines.length > rows) break;
      best = lines;
    }
    if (best.length <= rows) return best;
    const cut = best.slice(0, rows);
    let end = cut[rows - 1];
    this.font(s);
    while (end.includes(' ') && this.ctx.measureText(`${end}…`).width > width) end = end.slice(0, end.lastIndexOf(' '));
    cut[rows - 1] = `${end.replace(/[,;:]$/, '')}…`;
    return cut;
  }
}

export interface Shot {
  fen: string;
  orientation: Orientation;
  lastMove?: { from: string; to: string } | null;
  label?: LabelId | null;
  arrows?: readonly Arrow[];
  /** Pieces on their way from another position, `t` from 0 to 1. */
  flight?: { from: string; t: number };
}

export interface BoardStyle {
  coordinates?: boolean;
  /** Badge size as a share of the board. */
  badge?: number;
  radius?: number;
}

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

/** Paints a board the way the app shows it. */
export function paintBoard(pen: Pen, art: Art, x: number, y: number, size: number, shot: Shot, style: BoardStyle = {}): void {
  const { ctx } = pen;
  const { theme } = art;
  const sq = size / 8;
  const at = (name: string): [number, number] => {
    const [f, r] = squareXY(name, shot.orientation);
    return [x + f * sq, y + r * sq];
  };
  const tint = (name: string, color: string, alpha: number) => {
    const [sx, sy] = at(name);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(sx, sy, sq, sq);
    ctx.globalAlpha = 1;
  };
  ctx.save();
  if (style.radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, style.radius);
    ctx.clip();
  }
  ctx.drawImage(art.board, x, y, size, size);
  if (shot.lastMove) {
    const color = shot.label ? LABELS[shot.label].color : theme.last;
    tint(shot.lastMove.from, color, shot.label ? 0.42 : 1);
    tint(shot.lastMove.to, color, shot.label ? 0.62 : 1);
  }
  if (!shot.flight) {
    const chess = new Chess(shot.fen, { skipValidation: true });
    const king = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : undefined;
    if (king) {
      const [cx, cy] = at(king).map((v) => v + sq / 2);
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, sq * 0.72);
      glow.addColorStop(0, 'rgb(224 50 40 / 0.95)');
      glow.addColorStop(0.45, 'rgb(224 50 40 / 0.55)');
      glow.addColorStop(0.72, 'rgb(224 50 40 / 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - sq / 2, cy - sq / 2, sq, sq);
    }
  }
  if (style.coordinates) coordinates(pen, art, x, y, size, shot.orientation);
  const piece = (code: string, px: number, py: number) => ctx.drawImage(art.pieces.get(code)!, px, py, sq, sq);
  if (shot.flight) {
    const before = trackPieces([], shot.flight.from).next;
    const { next, gone } = trackPieces(before, shot.fen);
    const t = ease(shot.flight.t);
    if (t < 0.8) for (const p of gone) piece(p.code, ...at(p.square));
    const start = new Map(before.map((p) => [p.id, p]));
    const moving = next.filter((p) => start.get(p.id)?.square !== p.square);
    for (const p of next) if (!moving.includes(p)) piece(p.code, ...at(p.square));
    for (const p of moving) {
      const from = start.get(p.id);
      const [bx, by] = at(p.square);
      const [ax, ay] = from ? at(from.square) : [bx, by];
      piece(t < 0.9 && from ? from.code : p.code, ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  } else for (const p of trackPieces([], shot.fen).next) piece(p.code, ...at(p.square));
  for (const a of shot.arrows ?? []) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sq, sq);
    ctx.globalAlpha = a.opacity ?? 0.85;
    ctx.fillStyle = a.color;
    ctx.fill(new Path2D(arrowPath(a, shot.orientation)));
    ctx.restore();
  }
  if (shot.label && shot.lastMove && !shot.flight) {
    const [f, r] = squareXY(shot.lastMove.to, shot.orientation);
    const b = style.badge ?? 0.064;
    const bx = Math.min((f + 1) / 8 - b * 0.61, 0.994 - b);
    const by = Math.max(r / 8 - b * 0.38, 0.004);
    ctx.shadowColor = 'rgb(0 0 0 / 0.45)';
    ctx.shadowBlur = size * 0.005;
    ctx.shadowOffsetY = size * 0.002;
    ctx.drawImage(art.labels.get(shot.label)!, x + bx * size, y + by * size, b * size, b * size);
  }
  ctx.restore();
}

function coordinates(pen: Pen, { theme }: Art, x: number, y: number, size: number, orientation: Orientation): void {
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  const font = Math.max(9, size * 0.021);
  const ink = (onDark: boolean) => (theme.hatch ? '#4b4740' : onDark ? theme.light : theme.dark);
  for (let i = 0; i < 8; i++) {
    pen.text(files[i], x + size * ((i + 1) / 8 - 0.009), y + size * 0.99, { size: font, weight: 700, color: ink(i % 2 === 0), align: 'right' });
    pen.text(String(orientation === 'w' ? 8 - i : i + 1), x + size * 0.007, y + size * (i / 8 + 0.006) + font * 0.8, { size: font, weight: 700, color: ink(i % 2 === 1) });
  }
}

/** White's expected points over the game as an area, with dots on the moments that matter. */
export function paintGraph(pen: Pen, x: number, y: number, w: number, h: number, points: readonly { e: number; color?: string }[], options: { at?: number; radius?: number; dot?: number } = {}): void {
  const { ctx, ink } = pen;
  const { radius = 8, dot = 7, at } = options;
  const last = Math.max(1, points.length - 1);
  const px = (i: number) => x + (i / last) * w;
  const py = (e: number) => y + (1 - e) * h;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = ink.blackSide;
  ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  points.forEach((p, i) => ctx.lineTo(px(i), py(p.e)));
  ctx.lineTo(px(points.length - 1), y + h);
  ctx.fillStyle = ink.whiteSide;
  ctx.fill();
  ctx.fillStyle = ink.faint;
  ctx.fillRect(x, y + h / 2 - 0.75, w, 1.5);
  if (at !== undefined) {
    ctx.fillStyle = '#e0a12e';
    ctx.fillRect(px(at) - 1.5, y, 3, h);
  }
  ctx.restore();
  points.forEach((p, i) => {
    if (!p.color) return;
    ctx.beginPath();
    ctx.arc(Math.min(x + w - dot, Math.max(x + dot, px(i))), Math.min(y + h - dot, Math.max(y + dot, py(p.e))), dot, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = dot * 0.4;
    ctx.strokeStyle = ink.panel;
    ctx.stroke();
  });
}
