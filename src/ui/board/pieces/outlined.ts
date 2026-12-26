/** Pieces with a firm outline, in the tradition of chess diagrams. One drawing, cut from several materials. */
import type { ColorChar, PieceChar } from '@/core/chess/position';
import { both, disc, grain } from './kit';

interface Drawing {
  /** Filled and outlined, from back to front. */
  parts: string[];
  /** Lines on top, as wide as the outline. */
  lines?: string;
  /** Thinner lines. */
  fine?: string;
  /** Filled in the colour of the lines. */
  marks?: string;
}

const HORSE =
  'M36.2 10.6C39.4 13.4 41.8 16.6 43.2 20.4C62 17.2 77.4 25.6 84.8 42.4C90 54.4 91 70.4 91 88.6H33.4C32.6 77.6 39 71.4 46 64C50.8 58.8 53.4 53.6 53 46.6C48.6 52.6 43.6 55.2 38.8 57.8C34 60.4 32.4 66.8 26.6 67.4C22.6 67.8 21.4 65.2 18.6 65C13.4 64.6 9.4 59.4 10.4 53.8C11.8 46.4 20 39.4 23 30.6C24.4 26.4 27 23.4 30 21.4C30.8 17.2 33 13.4 36.2 10.6Z';

const DRAWINGS: Record<PieceChar, Drawing> = {
  p: {
    parts: [
      both([56, 53], [57.4, 65.6, 77.4, 69, 77.4, 89]),
      both([57, 45], [63, 45.8, 68.4, 49, 68.4, 54.4]),
      disc(50, 31.2, 14.4),
    ],
  },
  r: {
    parts: [
      both([65.6, 39], [65.6, 63]),
      both([65.6, 62], [74.2, 71]),
      both([74.2, 71], [74.2, 79.8]),
      both([80.6, 79.8], [80.6, 89]),
      both([75.8, 31], [65.6, 40]),
      'M24 31.4V15.6H35.6V22H44.2V15.6H55.8V22H64.4V15.6H76V31.4Z',
    ],
  },
  b: {
    parts: [
      'M50 75C48 80.8 42.8 82.4 36.4 81.4C28.4 80 21.4 78.4 11 81.6L15.2 90.8C23 88 29.4 90.2 37 90.6C43.6 90.8 48 88.6 50 84.8C52 88.6 56.4 90.8 63 90.6C70.6 90.2 77 88 84.8 90.8L89 81.6C78.6 78.4 71.6 80 63.6 81.4C57.2 82.4 52 80.8 50 75Z',
      both([60, 59.4], [65, 72.8], [59.6, 76.4, 54, 77, 50, 77]),
      both([50, 20.2], [61.8, 27.2, 71.4, 37, 71.4, 47.2], [71.4, 54.6, 66.4, 59.4, 60.2, 61.4], [56, 62.8, 53, 63, 50, 63]),
      disc(50, 15, 5.4),
    ],
    lines: 'M50 36.6V52.2M42.2 44.4H57.8',
  },
  n: {
    parts: [HORSE],
    fine: 'M53 46.6C54.4 43.6 54.6 40.2 53.8 36.4M43.2 20.4C44.4 23 44.6 25.4 44.2 27.8M36.2 10.6C35.2 14 35.6 17.6 37.6 21M20 59.8C22.4 61 25.2 60 27.2 57.6',
    marks: 'M27.4 37.8C28.6 33.6 32 31.2 36.2 31.6C36.6 35.2 33.4 38.6 29.4 38.2ZM15.2 54.2A2.1 2.1 0 1 1 17.6 56.2C16.6 55 15.8 54.6 15.2 54.2Z',
  },
  q: {
    parts: [
      both([50, 17], [57.4, 46], [70.4, 20], [71.2, 48.6], [88.6, 29.4], [77.4, 62], [77.6, 68, 73, 69.6, 72.8, 74.6], [72.8, 79.6, 75.4, 81.8, 76.4, 87.2], [68, 90.4, 58, 91.2, 50, 91.2]),
      disc(11.4, 27.2, 5.2), disc(29.6, 17.4, 5.2), disc(50, 13.8, 5.2), disc(70.4, 17.4, 5.2), disc(88.6, 27.2, 5.2),
    ],
    fine: 'M23 64C40 58.6 60 58.6 77 64M27.4 73.2C41 69 59 69 72.6 73.2M25.6 81.6C40 77.4 60 77.4 74.4 81.6',
  },
  k: {
    parts: [
      both([50, 22], [56.6, 22, 62, 27, 62, 34.6], [62, 41.4, 57.4, 50.6, 50, 63.4]),
      'M50 64C52.6 50 58 36.4 71 35C84 33.8 91.4 45 88 54.8C85.4 62 78.6 66.2 76.4 72.4C74.8 77 75.4 82 75.8 87.4C60 92.4 40 92.4 24.2 87.4C24.6 82 25.2 77 23.6 72.4C21.4 66.2 14.6 62 12 54.8C8.6 45 16 33.8 29 35C42 36.4 47.4 50 50 64Z',
    ],
    lines: 'M50 21V6M43.2 11.8H56.8',
    fine: 'M50 64V69.6M24 73.4C40 68.6 60 68.6 76 73.4M24.6 81.2C40 76.4 60 76.4 75.4 81.2',
  },
};

interface Material {
  /** Colours of a part from its light side to its dark side. */
  light: string;
  base: string;
  dark: string;
  line: string;
  /** Light caught by the edges, and the shadow on the far side: colour and strength. */
  rim?: [string, number];
  shade?: [string, number];
  grain?: [string, number];
  /** Shines outward in this colour. */
  glow?: string;
  width?: number;
}

export type OutlinedId = 'classic' | 'neon';

const MATERIALS: Record<OutlinedId, Record<ColorChar, Material>> = {
  classic: {
    w: { light: '#fdf7f0', base: '#f6ebe1', dark: '#e6d6c8', line: '#0f0d0c', rim: ['#ffffff', 0.75], shade: ['#8a5f46', 0.09], grain: ['#b98f78', 0.24] },
    b: { light: '#5f5956', base: '#46413f', dark: '#2b2726', line: '#050404', rim: ['#b9aea7', 0.42], shade: ['#000000', 0.16], grain: ['#c9bcb3', 0.13] },
  },
  neon: {
    w: { light: '#ffffff', base: '#e6fdff', dark: '#a9eef6', line: '#0aa5bd', glow: '#3fe7ff', width: 2.6 },
    b: { light: '#3a1a4d', base: '#26103a', dark: '#160724', line: '#ff5fd2', glow: '#ff2fc0', width: 2.6 },
  },
};

const GRAIN: Record<ColorChar, string> = { w: grain(44, 16, 11), b: grain(44, 16, 29) };
const TYPES = Object.keys(DRAWINGS) as PieceChar[];

export const outlinedDefs = (id: OutlinedId): string =>
  (['w', 'b'] as const).map((c) => {
    const m = MATERIALS[id][c];
    return `<linearGradient id="${id}-ink-${c}" x1="0" y1="0" x2="1" y2=".7"><stop offset=".05" stop-color="${m.light}"/><stop offset=".45" stop-color="${m.base}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>`;
  }).join('') +
  TYPES.map((t) => DRAWINGS[t].parts.map((d, i) => `<clipPath id="${id}-cut-${t}${i}"><path d="${d}"/></clipPath>`).join('') + `<clipPath id="${id}-all-${t}">${DRAWINGS[t].parts.map((d) => `<path d="${d}"/>`).join('')}</clipPath>`).join('');

export function outlined(id: OutlinedId, type: PieceChar, c: ColorChar): string {
  const m = MATERIALS[id][c];
  const { parts, lines, fine, marks } = DRAWINGS[type];
  const w = m.width ?? 2.2;
  const stroke = (d: string, color: string, width: number, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${Math.round(width * 100) / 100}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const part = (d: string, i: number) => {
    const depth = [
      m.shade ? [9, 5.5].map((more) => stroke(d, m.shade![0], w + more, ` stroke-opacity="${m.shade![1]}" transform="translate(-1.6 -1.7)"`)).join('') : '',
      m.rim ? stroke(d, m.rim[0], w + 1.7, ` stroke-opacity="${m.rim[1]}" transform="translate(.35 .4)"`) : '',
    ].join('');
    return `<path d="${d}" fill="url(#${id}-ink-${c})"/>${depth ? `<g clip-path="url(#${id}-cut-${type}${i})">${depth}</g>` : ''}${stroke(d, m.line, w)}`;
  };
  const glow = m.glow;
  return (
    (glow ? [11, 7.5, 4.5].map((more) => `<g stroke-opacity=".17">${[...parts, ...(lines ? [lines] : [])].map((d) => stroke(d, glow, w + more)).join('')}</g>`).join('') : '') +
    parts.map(part).join('') +
    (m.grain ? `<g clip-path="url(#${id}-all-${type})">${stroke(GRAIN[c], m.grain[0], 0.7, ` stroke-opacity="${m.grain[1]}"`)}</g>` : '') +
    (lines ? stroke(lines, m.line, w * 1.6) : '') + (fine ? stroke(fine, m.line, w * 0.9) : '') + (marks ? `<path d="${marks}" fill="${m.line}"/>` : '')
  );
}
