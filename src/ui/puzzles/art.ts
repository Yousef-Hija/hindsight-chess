/** Coloured pictures for the kinds of training, each on a 32 x 32 grid. Original drawings in the style of the menu. */
const shape = (d: string, fill: string, rest = ''): string => `<path d="${d}" fill="${fill}"${rest}/>`;
const line = (d: string, stroke: string, width: number): string => shape(d, 'none', ` stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`);
const thick = (d: string, fill: string, edge: string, by = 1.6): string => shape(d, edge, ` transform="translate(0 ${by})"`) + shape(d, fill);
const disc = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const BOLT = 'M18.5 2.5L6.5 18h7.2l-2.4 11.5L25.5 12.6h-7.8l3.6-10.1z';
const HEART = 'M16 27.5C8 21.6 3.5 17.2 3.5 11.6A6.7 6.7 0 0 1 16 8.2a6.7 6.7 0 0 1 12.5 3.4c0 5.6-4.5 10-12.5 15.9z';
const SHEET = 'M5.5 6.5h21a2 2 0 0 1 2 2V25a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 25V8.5a2 2 0 0 1 2-2z';
const KING = 'M14.4 2.5h3.2v2.6h2.6v3h-2.6v2.5c4.4-2.6 10.4-.6 10.4 4.6c0 3.4-2.4 6-4.6 8.2v5.1H8.6v-5.1C6.4 21.2 4 18.6 4 15.2c0-5.2 6-7.2 10.4-4.6V8.1h-2.6v-3h2.6z';
const PAWN = 'M9 6a4 4 0 0 1 2.9 6.8h.3a1.2 1.2 0 0 1 0 2.4h-.6c.3 3.3 1.4 5.5 3.4 7.3v3H3v-3c2-1.8 3.1-4 3.4-7.3h-.6a1.2 1.2 0 0 1 0-2.4h.3A4 4 0 0 1 9 6z';

export const ART = {
  rated: thick(disc(16, 15.2, 12), '#f58a3c', '#b9531c') + shape(disc(16, 15.2, 8.6), '#fff3e4') + shape(disc(16, 15.2, 5.4), '#f58a3c') + shape(disc(16, 15.2, 2.2), '#fff3e4'),
  sprint: thick(BOLT, '#ffc83d', '#c5811a') + shape('M18.5 2.5L6.5 18h3.5L20 5.2z', '#ffe08a'),
  survival: thick(HEART, '#ea5a52', '#a42f2b') + shape('M9.5 8a3.5 3.5 0 0 0-3 3.4', 'none', ' stroke="#ffb7ae" stroke-width="2" stroke-linecap="round"'),
  battle: shape(PAWN, '#f4efe7', ' stroke="#a39a8d" stroke-width="1"') + shape(PAWN, '#55514b', ' transform="translate(32 0) scale(-1 1)" stroke="#23211e" stroke-width="1"') + thick('M17.6 9L12 18h3.6l-1.3 6.5L20.5 15H16.8l2.2-6z', '#ffc83d', '#c5811a', 1),
  daily: thick(SHEET, '#f6f3ee', '#a39a8d') + shape('M5.5 4.5h21a2 2 0 0 1 2 2V12h-25V6.5a2 2 0 0 1 2-2z', '#5b9bd8') + line('M10 2.8v4M22 2.8v4', '#2d5f92', 2.4) + shape('M16 13.7l1.8 3.7l4 .6l-2.9 2.8l.7 4l-3.6-1.9l-3.6 1.9l.7-4l-2.9-2.8l4-.6z', '#f7b13c'),
  mistakes: thick(disc(16, 15.2, 12), '#7fb84c', '#4a7a2c') + line('M10.5 13.5a6.3 6.3 0 1 1 .8 5.5M10 9.2v4.7h4.7', '#fff', 2.6),
  trap: shape('M3 20.5h26v3.8a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 3 24.3z', '#7d756b') + shape('M4 20.5l1.2-9l3.6 5l2.7-8l3 7l1.5-8l1.5 8l3-7l2.7 8l3.6-5l1.2 9z', '#c9c2b8', ' stroke="#7d756b" stroke-width="1"') + shape(disc(16, 22.7, 2.5), '#a855c7'),
  mix: thick('M12.5 3h7v2.5h-1.2v6.2l7.6 12.6a2.6 2.6 0 0 1-2.2 4H8.3a2.6 2.6 0 0 1-2.2-4l7.6-12.6V5.5h-1.2z', '#d9effc', '#4ba3dc', 1) + shape('M10.7 18.3h10.6l3.7 6.1a1.7 1.7 0 0 1-1.5 2.6H8.5a1.7 1.7 0 0 1-1.5-2.6z', '#5cb3e6') + shape(`${disc(13, 23.3, 1.5)}${disc(18, 21.3, 1.2)}`, '#d9effc'),
  missed: thick(disc(16, 15.2, 12), '#8f8c88', '#5c5955') + line('M11.5 10.7l9 9M20.5 10.7l-9 9', '#fff', 3),
  history: thick(disc(16, 15.2, 12), '#b98a5a', '#7d4a22') + shape(disc(16, 15.2, 9), '#fbf3e6') + line('M16 9.5v5.9l4 2.5', '#6d4322', 2.3),
  problems: thick('M10 4.5h12l6 7.5L16 27.5L4 12z', '#8f7ae5', '#5642a8') + shape('M10 4.5l1.7 7.5h8.6L22 4.5zM4 12h7.7L16 27.5z', '#b3a4f3') + shape('M11.7 12h8.6L16 27.5z', '#a18ff0'),
  endgames: shape(KING, '#f4efe7', ' stroke="#a39a8d" stroke-width="1.2"') + shape('M8.6 23.4h14.8v2.2H8.6z', '#cdc5b9'),
  plan: thick('M7 3.5h18a2.5 2.5 0 0 1 2.5 2.5v19a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 25V6A2.5 2.5 0 0 1 7 3.5z', '#f6f3ee', '#a39a8d') + line('M8.5 10l1.7 1.7l3-3.2M8.5 17l1.7 1.7l3-3.2', '#7fb84c', 2.3) + line('M16.5 10.5h7M16.5 17.5h7M9 23.5h14.5', '#a39a8d', 2),
  link: thick('M13 9.5h-3.5a6 6 0 0 0 0 12H13v-3.2H9.5a2.8 2.8 0 0 1 0-5.6H13z', '#4ba3dc', '#22699d', 1.4) + thick('M19 9.5h3.5a6 6 0 0 1 0 12H19v-3.2h3.5a2.8 2.8 0 0 0 0-5.6H19z', '#7fb84c', '#4a7a2c', 1.4) + thick('M11 13.9h10a1.6 1.6 0 0 1 0 3.2H11a1.6 1.6 0 0 1 0-3.2z', '#f6f3ee', '#a39a8d', 1.2),
} as const;
export type ArtId = keyof typeof ART;
