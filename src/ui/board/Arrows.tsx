import { memo } from 'react';

export interface Arrow {
  from: string;
  to: string;
  color: string;
  /** From 0 to 1. */
  opacity?: number;
  /** Width of the shaft in squares. */
  width?: number;
}

export const ARROW_OPACITY = 0.8;

export type Orientation = 'w' | 'b';

/** Column and row of a square on the screen, on a board of `n` squares each way. */
export const squareXY = (sq: string, o: Orientation, n = 8): [number, number] => {
  const f = sq.charCodeAt(0) - 97;
  const r = sq.charCodeAt(1) - 49;
  return o === 'w' ? [f, n - 1 - r] : [n - 1 - f, r];
};

/** Outline of an arrow in board units. Knight moves bend, everything else is straight. */
export function arrowPath(a: Arrow, o: Orientation, size = 8): string {
  const [x1, y1] = squareXY(a.from, o, size).map((n) => n + 0.5);
  const [x2, y2] = squareXY(a.to, o, size).map((n) => n + 0.5);
  const w = (a.width ?? 0.22) / 2;
  const head = w * 2.36;
  const length = w * 3.27;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const knight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
  const start = 0.36;
  if (knight) {
    // Long leg first, then the turn.
    const long: [number, number] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    const short: [number, number] = long[0] ? [0, Math.sign(dy)] : [Math.sign(dx), 0];
    const [lx, ly] = long;
    const [sx, sy] = short;
    const cx = x1 + lx * 2;
    const cy = y1 + ly * 2;
    const p = (bx: number, by: number, l: number, s: number) => `${(bx + lx * l + sx * s).toFixed(3)} ${(by + ly * l + sy * s).toFixed(3)}`;
    const tip = 1;
    return [
      `M${p(x1, y1, start, -w)}`, `L${p(cx, cy, w, -w)}`, `L${p(cx, cy, w, tip - length)}`, `L${p(cx, cy, head, tip - length)}`,
      `L${p(cx, cy, 0, tip)}`, `L${p(cx, cy, -head, tip - length)}`, `L${p(cx, cy, -w, tip - length)}`, `L${p(cx, cy, -w, w)}`,
      `L${p(x1, y1, start, w)}`, 'Z',
    ].join('');
  }
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const tip = len;
  const p = (along: number, side: number) => `${(x1 + ux * along - uy * side).toFixed(3)} ${(y1 + uy * along + ux * side).toFixed(3)}`;
  const s = Math.min(start, len / 3);
  return `M${p(s, w)}L${p(tip - length, w)}L${p(tip - length, head)}L${p(tip, 0)}L${p(tip - length, -head)}L${p(tip - length, -w)}L${p(s, -w)}Z`;
}

export const Arrows = memo(function Arrows({ arrows, orientation, size = 8 }: { arrows: Arrow[]; orientation: Orientation; size?: number }) {
  if (!arrows.length) return null;
  return (
    <svg className="board-arrows" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {arrows.map((a, i) => (
        <path key={`${a.from}${a.to}${a.color}${i}`} d={arrowPath(a, orientation, size)} fill={a.color} opacity={a.opacity ?? ARROW_OPACITY} />
      ))}
    </svg>
  );
});
