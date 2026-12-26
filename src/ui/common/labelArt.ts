/**
 * Label badges, drawn as paths so they look the same in the page, on canvas and in exports.
 * The badge is a disc with one square corner: on the board that corner points at the piece.
 */
import { LABELS, type LabelId } from '@/config/labels';

export const BADGE_PATH = 'M50 3A47 47 0 0 1 50 97H15Q3 97 3 85V50A47 47 0 0 1 50 3Z';

const bang = (x: number): string => `<path d="M${x - 6.5} 23H${x + 6.5}L${x + 4} 58H${x - 4}Z"/><circle cx="${x}" cy="72" r="6.6"/>`;
const quest = (x: number): string =>
  `<path d="M${x - 11} 37C${x - 11} 28 ${x - 6} 23.5 ${x} 23.5C${x + 7} 23.5 ${x + 11.5} 28.5 ${x + 11.5} 35C${x + 11.5} 45 ${x} 45.5 ${x} 57" fill="none" stroke="currentColor" stroke-width="8.6"/><circle cx="${x}" cy="72" r="6.4"/>`;
const stroke = (d: string, w = 9): string =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const GLYPHS: Record<LabelId, string> = {
  brilliant: bang(36) + bang(64),
  great: bang(50),
  tricky: bang(32) + quest(63),
  inaccuracy: quest(37) + bang(70),
  mistake: quest(50),
  blunder: quest(33) + quest(68),
  best: '<path d="M50 18L59.4 38.6L82 41.3L 65.3 56.6L 69.7 78.8L50 67.8L 30.3 78.8L 34.7 56.6L18 41.3L 40.6 38.6Z"/>',
  excellent: stroke('M19 53L33 67L60 36M50 67L82 31', 8.6),
  good: stroke('M26 52L43 69L75 33', 10),
  book: '<path d="M46 34C38 28 28 26.5 18 27.5V69C28 68 38 69.5 46 75Z"/><path d="M54 34C62 28 72 26.5 82 27.5V69C72 68 62 69.5 54 75Z"/>',
  forced: '<path d="M28 28H72V72H28Z" fill="none" stroke="currentColor" stroke-width="10" stroke-linejoin="round"/>',
  miss: '<circle cx="43" cy="57" r="19" fill="none" stroke="currentColor" stroke-width="9"/><circle cx="75" cy="27" r=" 8.5"/>',
};

export const labelGlyph = (id: LabelId): string => GLYPHS[id];

/** Inner markup of a 100 x 100 badge. */
export const labelBadge = (id: LabelId): string =>
  `<path d="${BADGE_PATH}" fill="${LABELS[id].color}"/><g fill="#fff" color="#fff">${GLYPHS[id]}</g>`;

export const labelSvg = (id: LabelId, size = 100): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${labelBadge(id)}</svg>`;
