/** How far apart two colours look, also to eyes that lack one kind of cone. Distances in OKLab, times 100. */
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';

type Row = [number, number, number];
/** Machado, Oliveira and Fernandes (2009), full severity, on linear light. */
const SEEN: Record<Exclude<Vision, 'normal'>, [Row, Row, Row]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

const dot = (row: Row, v: Row): number => row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
const linear = (hex: string): Row => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Row;

function lab(hex: string, vision: Vision): Row {
  const light = linear(hex);
  const rgb = vision === 'normal' ? light : (SEEN[vision].map((row) => Math.max(0, Math.min(1, dot(row, light)))) as Row);
  const cones = ([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]] as Row[]).map((row) => Math.cbrt(dot(row, rgb))) as Row;
  return ([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]] as Row[]).map((row) => dot(row, cones)) as Row;
}

export function distance(a: string, b: string, vision: Vision = 'normal'): number {
  const [p, q] = [lab(a, vision), lab(b, vision)];
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
