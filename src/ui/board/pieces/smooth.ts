/** Rounded tournament pieces, shaded like turned wood instead of outlined in black. One drawing, many materials. */
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { bar, both, disc, grain } from './kit';

interface Drawing {
  /** From back to front. */
  parts: string[];
  /** Laid over the parts in the shadow colour. */
  shadow?: string;
  /** Lines in the outline colour. */
  lines?: string;
  marks?: string;
  /** Where polished materials catch the light. */
  gleams: string;
}

const FOOT = [bar(23.4, 70, 80.4, 3.8), bar(29.4, 78.4, 90, 5)];
const HEAD =
  'M43.6 10.4L50.4 17.6C66.4 19.4 77 32.4 77.4 51C77.6 60 74.6 66 73 72.6H31.4C31.2 62.6 39 58.6 44 52.4C46 50 47.2 47.6 47.4 45C43.6 48.4 39.6 49.4 36.2 51.4C32.6 53.6 31.2 57.6 27 58C23.4 58.4 19.4 54.6 19.2 50C19 46.4 21.6 43.4 24 39.4C26.4 35.4 27 32 29.4 28.4C32 24.4 35.8 21.2 40.6 19.2C40.6 16 41.6 13 43.6 10.4Z';

const FOOT_GLEAM = 'M25.4 84.4C25.6 83 26.4 82.4 27.8 82.4H34M31.2 74.4H38';

const DRAWINGS: Record<PieceChar, Drawing> = {
  p: { parts: [both([55, 46], [55.8, 58, 61.4, 65.6, 69.6, 72.4]), ...FOOT, bar(14.8, 42.4, 49.6, 3.3), disc(50, 29, 14.8)], gleams: 'M39 27.4A11.4 11.4 0 0 1 46.2 18.4M44.6 55C43.4 60.6 41 64.6 37.4 67.6' },
  r: {
    parts: [
      both([61.4, 38], [61.8, 52, 63.4, 62, 69.6, 72.4]), ...FOOT, bar(16.4, 35.4, 42.4, 3.2),
      'M29.8 14.4H37.4A2 2 0 0 1 39.4 16.4V21.4H45V16.4A2 2 0 0 1 47 14.4H53A2 2 0 0 1 55 16.4V21.4H60.6V16.4A2 2 0 0 1 62.6 14.4H70.2A2.6 2.6 0 0 1 72.8 17V28.6C72.8 33.4 69.8 37 65.4 37H34.6C30.2 37 27.2 33.4 27.2 28.6V17A2.6 2.6 0 0 1 29.8 14.4Z',
    ],
    gleams: 'M30.6 19V28.4C30.6 30.6 31.4 32 33 32.8M41.8 47C41.2 55.6 39.8 61.8 37 67.2',
  },
  b: {
    parts: [
      both([56, 49], [56.8, 60, 61.4, 66.4, 69.6, 72.4]), ...FOOT, bar(14.6, 46.4, 53.4, 3.2),
      both([50, 16.4], [58.6, 23, 65.4, 31, 65.4, 38.8], [65.4, 44, 62, 47.6, 58, 47.8]),
      disc(50, 13.4, 4.8),
    ],
    lines: 'M57.6 23.6L50.6 35.6',
    gleams: 'M38.2 36.4C39.2 31.8 42.6 27 47 23.2M45.6 58C44.6 61.8 42.4 65 39 67.8',
  },
  n: {
    parts: [HEAD, ...FOOT],
    shadow: 'M50.4 17.6C66.4 19.4 77 32.4 77.4 51C77.6 59.4 75 65 73.4 70.4H64.6C67.8 64.4 69.8 58 68.8 50C67.2 36 61 25.2 50.4 17.6Z',
    marks: disc(38.6, 30, 2.3) + disc(24.6, 49.4, 1.6),
    gleams: 'M40.2 22.6C35.8 25 32.6 28.6 30.6 33.2M22.6 47.2C23.2 45.2 24.4 43.4 25.6 41.6',
  },
  q: {
    parts: [
      both([57.6, 51], [58.4, 61, 62.6, 66.6, 70.6, 72.4]), ...FOOT, bar(16.4, 47.4, 54.4, 3.2),
      both([50, 18], [54.4, 34], [62.4, 21], [65, 35.6], [77, 27], [66.6, 48.8]),
      disc(23, 24.2, 4.2), disc(37.6, 17.8, 4.2), disc(50, 14.2, 4.4), disc(62.4, 17.8, 4.2), disc(77, 24.2, 4.2),
    ],
    gleams: 'M35.8 45.6L29 34M44.6 58.2C43.4 62 41.2 65.2 38 67.8',
  },
  k: {
    parts: [
      both([57.6, 51], [58.4, 61, 62.6, 66.6, 70.6, 72.4]), ...FOOT, bar(16.4, 47.4, 54.4, 3.2),
      both([53.2, 5.2], [53.2, 10.8], [59, 10.8], [59, 17.2], [53.2, 17.2], [53.2, 25]),
      both([50, 22.6], [59, 22.6, 67.6, 25, 72.8, 29.6], [66.6, 48.8]),
    ],
    gleams: 'M30.6 19V28.4C30.6 30.6 31.4 32 33 32.8M41.8 47C41.2 55.6 39.8 61.8 37 67.2',
  },
};

interface Material {
  /** From the lit side to the far side. */
  light: string;
  base: string;
  dark: string;
  line: string;
  /** Extra stops of the shading, for polished surfaces: place and colour. */
  bands?: [number, string][];
  /** Lines in the material, clipped to the piece: which, colour, strength and width. */
  pattern?: ['grain' | 'veins', string, number, number];
  /** Strength of the reflections, from 0 to 1. */
  gleam?: number;
  opacity?: number;
}

export type SmoothId = 'modern' | 'wood' | 'marble' | 'glass' | 'ice' | 'metal' | 'candy';

const MATERIALS: Record<SmoothId, Record<ColorChar, Material>> = {
  modern: {
    w: { light: '#ffffff', base: '#f6f5f3', dark: '#c6c3be', line: '#78746f' },
    b: { light: '#827d78', base: '#5d5956', dark: '#3b3835', line: '#24211f' },
  },
  wood: {
    w: { light: '#fbe3b8', base: '#eac48a', dark: '#bf8d52', line: '#6f4a20', pattern: ['grain', '#9a6330', 0.34, 0.9] },
    b: { light: '#a4653c', base: '#7c4526', dark: '#4a2411', line: '#2a1207', pattern: ['grain', '#2f1407', 0.42, 0.9] },
  },
  marble: {
    w: { light: '#ffffff', base: '#f1f0ee', dark: '#cfcdcb', line: '#6b6966', pattern: ['veins', '#8d8b8c', 0.36, 0.9] },
    b: { light: '#5d5f63', base: '#36383c', dark: '#1d1e21', line: '#0c0c0e', pattern: ['veins', '#d9d6cf', 0.34, 0.9] },
  },
  glass: {
    w: { light: '#ffffff', base: '#dfeef2', dark: '#a9c8d2', line: '#5c7f8c', gleam: 0.95, opacity: 0.82 },
    b: { light: '#5b7482', base: '#2c414e', dark: '#142029', line: '#0a1217', gleam: 0.5, opacity: 0.86 },
  },
  ice: {
    w: { light: '#ffffff', base: '#dff1fb', dark: '#a3cbe2', line: '#4d7d9a', gleam: 0.9 },
    b: { light: '#5fa3cc', base: '#2f6f9d', dark: '#173f63', line: '#0c2740', gleam: 0.5 },
  },
  metal: {
    w: { light: '#ffffff', base: '#c9ccd0', dark: '#8b9096', line: '#43474c', gleam: 0.5, bands: [[0.36, '#a5a9ae'], [0.5, '#f4f5f6'], [0.62, '#c0c4c8']] },
    b: { light: '#d8a868', base: '#8d5f2e', dark: '#4a2e12', line: '#26160a', gleam: 0.25, bands: [[0.36, '#714a20'], [0.5, '#c48f50'], [0.62, '#7f5426']] },
  },
  candy: {
    w: { light: '#ffffff', base: '#ffeaf2', dark: '#f7b3cd', line: '#c2527f', gleam: 0.9 },
    b: { light: '#ff8fbd', base: '#dd4f8d', dark: '#9c2a60', line: '#5f1238', gleam: 0.55 },
  },
};

/** Cracks that wander through stone. */
const VEINS = 'M10 34C26 30 30 44 46 40S66 22 92 28M18 62C30 52 38 66 52 60S72 66 90 52M30 12C36 24 30 34 38 46S36 70 46 92M62 14C56 28 68 36 62 50S74 70 66 92M20 84C36 78 50 88 80 80M46 40L52 60M62 50L74 62';
const PATTERNS = { grain: { w: grain(34, 5, 5), b: grain(34, 5, 17) }, veins: { w: VEINS, b: VEINS } };
const TYPES = Object.keys(DRAWINGS) as PieceChar[];

export const smoothDefs = (id: SmoothId): string =>
  (['w', 'b'] as const).map((c) => {
    const m = MATERIALS[id][c];
    const stops: [number, string][] = [[0, m.base], [0.22, m.light], ...(m.bands ?? [[0.52, m.base]] as [number, string][]), [1, m.dark]];
    return `<linearGradient id="${id}-ink-${c}" x1="0" y1="0" x2="1" y2=".12">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient>`;
  }).join('') + TYPES.map((t) => `<clipPath id="${id}-all-${t}">${DRAWINGS[t].parts.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`).join('');

export function smooth(id: SmoothId, type: PieceChar, c: ColorChar): string {
  const m = MATERIALS[id][c];
  const { parts, shadow, lines, marks, gleams } = DRAWINGS[type];
  const inside = [
    m.pattern ? `<path d="${PATTERNS[m.pattern[0]][c]}" stroke="${m.pattern[1]}" stroke-opacity="${m.pattern[2]}" stroke-width="${m.pattern[3]}"/>` : '',
    m.gleam ? `<path d="${gleams}${FOOT_GLEAM}" stroke="#fff" stroke-opacity="${m.gleam}" stroke-width="2.2"/>` : '',
  ].join('');
  return (
    `<g fill="url(#${id}-ink-${c})" stroke="${m.line}" stroke-width="1.9" stroke-linejoin="round"${m.opacity ? ` fill-opacity="${m.opacity}"` : ''}>${parts.map((d) => `<path d="${d}"/>`).join('')}</g>` +
    (shadow ? `<path d="${shadow}" fill="${m.dark}" fill-opacity=".5"/>` : '') +
    (inside ? `<g clip-path="url(#${id}-all-${type})" fill="none" stroke-linecap="round">${inside}</g>` : '') +
    (lines ? `<path d="${lines}" fill="none" stroke="${m.line}" stroke-width="3" stroke-linecap="round"/>` : '') + (marks ? `<path d="${marks}" fill="${m.line}"/>` : '')
  );
}
