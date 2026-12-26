/** Small helpers for drawing pieces as SVG paths in a 100 x 100 box. */

type Point = readonly [x: number, y: number];
/** A straight line to a point, or a curve with two control points. */
export type Segment = Point | readonly [x1: number, y1: number, x2: number, y2: number, x: number, y: number];

const n = (v: number): string => String(Math.round(v * 100) / 100);
const at = (x: number, y: number): string => `${n(x)} ${n(y)}`;

/** A closed outline given by its right half, from top to bottom. The left half is the mirror image around x = 50. */
export function both(start: Point, ...half: Segment[]): string {
  const ends: Point[] = [start, ...half.map((s) => s.slice(-2) as unknown as Point)];
  let d = `M${at(...start)}`;
  for (const s of half) d += s.length === 2 ? `L${at(s[0], s[1])}` : `C${at(s[0], s[1])} ${at(s[2], s[3])} ${at(s[4], s[5])}`;
  const [x, y] = ends[half.length];
  if (x !== 50) d += `L${at(100 - x, y)}`;
  for (let i = half.length - 1; i >= 0; i--) {
    const s = half[i];
    const [tx, ty] = ends[i];
    d += s.length === 2 ? `L${at(100 - tx, ty)}` : `C${at(100 - s[2], s[3])} ${at(100 - s[0], s[1])} ${at(100 - tx, ty)}`;
  }
  return `${d}Z`;
}

export const disc = (x: number, y: number, r: number): string => `M${at(x - r, y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`;

/** Fine, slightly wavy lines from side to side, like the grain of cut wood. Always the same ones. */
export function grain(rows: number, slope: number, seed: number): string {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let d = '';
  for (let i = 0; i < rows; i++) {
    const y = (i + 0.2 + next() * 0.6) * ((100 + Math.abs(slope)) / rows) + Math.min(0, -slope) + slope;
    const [from, length] = [next() * 45 - 5, 45 + next() * 60];
    const [a, b] = [next() * 3 - 1.5, next() * 3 - 1.5];
    const rise = (x: number) => (slope * x) / 100;
    d += `M${at(from, y - rise(from))}C${at(from + length / 3, y + a - rise(from + length / 3))} ${at(from + (length * 2) / 3, y + b - rise(from + (length * 2) / 3))} ${at(from + length, y - rise(from + length))}`;
  }
  return d;
}

/** A bar centred on x = 50 with rounded corners. */
export const bar = (halfWidth: number, top: number, bottom: number, r: number): string =>
  both([50 + halfWidth - r, top], [50 + halfWidth - r * 0.45, top, 50 + halfWidth, top + r * 0.45, 50 + halfWidth, top + r], [50 + halfWidth, bottom - r], [50 + halfWidth, bottom - r * 0.45, 50 + halfWidth - r * 0.45, bottom, 50 + halfWidth - r, bottom]);
