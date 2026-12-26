/**
 * Label badges, drawn as paths so they look the same in the page, on canvas and in exports.
 * Every symbol fits a disc in a 100 x 100 box. The badge around it comes in several shapes.
 */
import type { LabelId } from '@/config/labels';

export type LabelStyle = 'round' | 'square' | 'tag' | 'plain';

export const LABEL_STYLES: Record<LabelStyle, string> = { round: 'Round', square: 'Square', tag: 'Tag', plain: 'Symbol only' };

/** The tag has one square corner. On the board that corner points at the piece. */
const SHAPES: Record<Exclude<LabelStyle, 'plain'>, string> = {
  round: 'M50 2A48 48 0 1 1 50 98A48 48 0 1 1 50 2Z',
  square: 'M22 3H78Q97 3 97 22V78Q97 97 78 97H22Q3 97 3 78V22Q3 3 22 3Z',
  tag: 'M50 3A47 47 0 0 1 50 97H15Q3 97 3 85V50A47 47 0 0 1 50 3Z',
};

const bang = (x: number, w = 7.4): string => `<path d="M${x - w} 22.5Q${x - w} 19.5 ${x - w + 3} 19.5H${x + w - 3}Q${x + w} 19.5 ${x + w} 22.5L${x + w - 1.6} 58.5H${x - w + 1.6}Z"/><path d="M${x - w + 0.6} 65.5H${x + w - 0.6}V79.5H${x - w + 0.6}Z"/>`;
const quest = (x: number): string =>
  `<path d="M${x - 15.5} 38.5C${x - 15.5} 26.5 ${x - 8.5} 19.5 ${x + 0.5} 19.5C${x + 10.5} 19.5 ${x + 16.5} 25.5 ${x + 16.5} 34.5C${x + 16.5} 47 ${x + 6.5} 48.5 ${x + 6.5} 58.5H${x - 6.8}C${x - 6.8} 45.5 ${x + 3} 43.5 ${x + 3} 35.5C${x + 3} 32.5 ${x + 1.8} 30.8 ${x} 30.8C${x - 2.2} 30.8 ${x - 3.2} 33 ${x - 3.2} 38.5Z"/><path d="M${x - 6.9} 65.5H${x + 6.6}V79.5H${x - 6.9}Z"/>`;

const GLYPHS: Record<LabelId, string> = {
  brilliant: bang(38) + bang(62),
  great: bang(50, 8),
  tricky: bang(33.5) + quest(61.5),
  inaccuracy: quest(37.5) + bang(66.5),
  mistake: quest(49.5),
  blunder: quest(32.5) + quest(67.5),
  best: '<path d="M50 14.5L60 37.3Q60.6 38.7 62.1 38.8L86.5 41L68.3 57.2Q67.2 58.2 67.5 59.7L73 83.5L51.9 71.2Q50 70.2 48.1 71.2L27 83.5L32.5 59.7Q32.8 58.2 31.7 57.2L13.5 41L37.9 38.8Q39.4 38.7 40 37.3Z"/>',
  excellent: '<path d="M20 47.5H31.5V78H20Q17.5 78 17.5 75.5V50Q17.5 47.5 20 47.5ZM36 48.5C43 44 48 36.5 49.5 26C50.2 20.8 53 18.5 56.5 19.5C61 20.8 62.8 26 61.6 32.5L59.8 42H76C80.8 42 83.6 45.4 82.6 50L77.6 72.5C76.6 76.6 73.6 79 69.5 79H48C43.5 79 40.5 78 36 75.5Z"/>',
  good: '<path d="M20 53.5L30.5 43L43 55.5L70.5 27L81 37.5L43 76.5Z" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
  book: '<path d="M47.5 31C39 25.5 28.5 23.8 16.5 25V73.5C28.5 72.3 39 74 47.5 79.5ZM52.5 31C61 25.5 71.5 23.8 83.5 25V73.5C71.5 72.3 61 74 52.5 79.5Z"/>',
  forced: '<path d="M19 41.5H50V27.5L82.5 50L50 72.5V58.5H19Z" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
  miss: '<path d="M30.5 21L50 40.5L69.5 21L79 30.5L59.5 50L79 69.5L69.5 79L50 59.5L30.5 79L21 69.5L40.5 50L21 30.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
};

/** Inner markup of a 100 x 100 badge in the given colour. */
export function labelBadge(id: LabelId, color: string, style: LabelStyle = 'round'): string {
  const glyph = GLYPHS[id];
  // Without a badge the symbol is larger and keeps an edge, so it also shows on a board.
  if (style === 'plain')
    return `<g transform="translate(50 50) scale(1.22) translate(-50 -50)"><g fill="#fff" color="#fff" stroke="#fff" stroke-width="13" stroke-linejoin="round">${glyph.replace(/ stroke(-\w+)?="[^"]*"/g, '')}</g><g fill="${color}" color="${color}">${glyph}</g></g>`;
  return `<path d="${SHAPES[style]}" fill="${color}"/><g fill="#000" color="#000" opacity=".2" transform="translate(0 3)">${glyph}</g><g fill="#fff" color="#fff">${glyph}</g>`;
}

export const labelSvg = (id: LabelId, color: string, style: LabelStyle = 'round', size = 100): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${labelBadge(id, color, style)}</svg>`;
