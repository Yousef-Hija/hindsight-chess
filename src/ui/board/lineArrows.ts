import type { Arrow } from './Arrows';

export const LINE_COLOR = '#5f8f4e';

/** Arrows for the engine's choices, the best one strongest. */
export const lineArrows = (lines: { pv: string[] }[]): Arrow[] =>
  lines.map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: LINE_COLOR, opacity: [0.85, 0.45, 0.3, 0.22, 0.16][i] ?? 0.15, width: i ? 0.13 : 0.18 })).reverse();
