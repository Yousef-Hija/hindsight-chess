import type { Arrow } from './Arrows';

export const LINE_COLOR = '#8fbf4d';

/** Arrows for the engine's choices, the best one strongest. */
export const lineArrows = (lines: { pv: string[] }[]): Arrow[] =>
  lines.map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: LINE_COLOR, opacity: [0.85, 0.5, 0.36, 0.28, 0.22][i] ?? 0.2, width: i ? 0.15 : 0.22 })).reverse();
