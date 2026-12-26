/**
 * Original piece artwork. Each set returns SVG markup for a 100 x 100 box, so the same drawing serves
 * the board, move list figurines, coach portraits, the share image and the GIF.
 */
import type { ColorChar, PieceChar } from '@/core/chess/position';

export type PieceSetId = 'club' | 'print' | 'block';

interface Ink {
  /** Body fill, outline, inner detail, shaded side. */
  fill: string;
  line: string;
  detail: string;
  shade: string;
}

const CLUB: Record<ColorChar, Ink> = {
  w: { fill: '#fbf8f1', line: '#2b2724', detail: '#2b2724', shade: '#dcd5c7' },
  b: { fill: '#46403c', line: '#151210', detail: '#d9d0c1', shade: '#2d2826' },
};

const PRINT: Record<ColorChar, Ink> = {
  w: { fill: '#ffffff', line: '#111111', detail: '#111111', shade: '#ffffff' },
  b: { fill: '#111111', line: '#111111', detail: '#ffffff', shade: '#111111' },
};

const BLOCK: Record<ColorChar, Ink> = {
  w: { fill: '#f6f1e6', line: '#38322d', detail: '#38322d', shade: '#d3c9b7' },
  b: { fill: '#2f2b2a', line: '#0f0d0c', detail: '#efe7d8', shade: '#1b1817' },
};

const HORSE =
  'M33 78C33 67 42 62 47 52C42 55 38 54 35 58C31 63 23 61 21 55C19 51 22 47 24 44C27 38 30 34 32 28C34 23 38 20 42 19L43 10L51 16.5C67 18 78 33 77 53C76 63 71 70 70 78Z';
const HORSE_SHADE = 'M54 17.5C68 20 78 34 77 53C76 63 71 70 70 78H58C62 66 67 58 66 46C65 34 61 25 54 17.5Z';

// ---- Club: a turned, slightly shaded tournament set ------------------------------------------

function club(type: PieceChar, c: ColorChar): string {
  const k = CLUB[c];
  const s = `stroke="${k.line}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const shape = (d: string, fill = k.fill) => `<path d="${d}" fill="${fill}" ${s}/>`;
  const flat = (d: string) => `<path d="${d}" fill="${k.shade}"/>`;
  const ring = (y: number, rx: number, ry = 3.6) =>
    `<rect x="${50 - rx}" y="${y - ry}" width="${rx * 2}" height="${ry * 2}" rx="${ry}" fill="${k.fill}" ${s}/>`;
  const line = (d: string, w = 2.6) => `<path d="${d}" fill="none" stroke="${k.detail}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const base = (hw: number, top = 78) =>
    shape(`M${50 - hw} 90V86.5C${50 - hw} 81 ${50 - hw + 5} ${top} ${50 - hw + 10} ${top}H${50 + hw - 10}C${50 + hw - 5} ${top} ${50 + hw} 81 ${50 + hw} 86.5V90Z`) +
    flat(`M${50 + hw - 13} ${top + 1.5}H${50 + hw - 10}C${50 + hw - 6} ${top + 1.5} ${50 + hw - 1.5} 82 ${50 + hw - 1.5} 86.5V88.5H${50 + hw - 8}C${50 + hw - 8} 84 ${50 + hw - 10} 81 ${50 + hw - 13} ${top + 1.5}Z`);
  switch (type) {
    case 'p':
      return (
        shape('M37 78C41 69 44.5 61 44.5 50H55.5C55.5 61 59 69 63 78Z') +
        flat('M52 51.5H54.2C54.4 61 57.4 69 60.8 76.5H54.5C53.5 68 52.6 60 52 51.5Z') +
        base(23) +
        ring(49.5, 11.5, 3.4) +
        `<circle cx="50" cy="34" r="12.5" fill="${k.fill}" ${s}/>` +
        flat('M55 24.4A11 11 0 0 1 55 43.6A15 15 0 0 0 55 24.4Z')
      );
    case 'r':
      return (
        shape('M33 78C36 68 37 58 37 45H63C63 58 64 68 67 78Z') +
        flat('M56 46.5H61.5C61.6 58 62.6 68 65 76.5H58C56.6 67 56 57 56 46.5Z') +
        base(26) +
        shape('M29 20H38V26.5H45V20H55V26.5H62V20H71V35L65.5 42H34.5L29 35Z') +
        flat('M64 21.5H69.5V34.4L64.7 40.5H59C62 37.5 64 34 64 30Z') +
        ring(45, 17.5, 3.2) +
        line('M33 34.5H67', 2.2)
      );
    case 'b':
      return (
        shape('M36 78C41 69 43.5 62 43.5 54H56.5C56.5 62 59 69 64 78Z') +
        flat('M52.5 56H55C55.2 63 57.6 70 61.8 76.5H55.5C54 69.5 53 63 52.5 56Z') +
        base(25) +
        shape('M50 17C60 24 67 33 65.5 42C64.4 48.5 58 51 50 51C42 51 35.6 48.5 34.5 42C33 33 40 24 50 17Z') +
        flat('M55 23C62.5 29.5 65 36 64 42C63.2 46.5 59.5 48.6 55 49.2C59 41 59 32 55 23Z') +
        `<circle cx="50" cy="13.5" r="4.6" fill="${k.fill}" ${s}/>` +
        ring(53, 14, 3.2) +
        line('M54.5 27.5L46 39.5')
      );
    case 'n':
      return (
        shape(HORSE) +
        flat(HORSE_SHADE) +
        `<path d="${HORSE}" fill="none" ${s}/>` +
        base(26) +
        line('M54 23C63 28 68 38 67 52C66.6 59 63.5 65 61.5 71', 2.2) +
        line('M47 52C50.5 49 52 45 52 40', 2.4) +
        `<circle cx="38.5" cy="31" r="2.4" fill="${k.detail}"/>` +
        `<circle cx="26" cy="51" r="1.6" fill="${k.detail}"/>`
      );
    case 'q':
      return (
        shape('M35 78C41 68 43 60 43 50H57C57 60 59 68 65 78Z') +
        flat('M53 52H55.4C55.6 61 57.6 69 62.8 76.5H56C54.2 68.5 53.3 60 53 52Z') +
        base(27) +
        shape('M35 47L26.5 24.5L38 35L42 19L50 33.5L58 19L62 35L73.5 24.5L65 47Z') +
        flat('M58.8 23.5L61.2 37.2L70.4 29L63.9 45.5H56C58.6 38.5 59.3 31 58.8 23.5Z') +
        [[26, 22], [42, 16], [58, 16], [74, 22]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${k.fill}" ${s}/>`).join('') +
        ring(49, 17, 3.4) +
        line('M37.5 41.5H62.5', 2.2)
      );
    case 'k':
      return (
        shape('M35 78C41 68 43 60 43 50H57C57 60 59 68 65 78Z') +
        flat('M53 52H55.4C55.6 61 57.6 69 62.8 76.5H56C54.2 68.5 53.3 60 53 52Z') +
        base(27) +
        shape('M34.5 47L29 29.5C35 24.5 43 23 50 23C57 23 65 24.5 71 29.5L65.5 47Z') +
        flat('M60 25.2C63.5 26 66.7 27.6 69.2 30L64.4 45.5H56.5C59.6 39 60.6 32 60 25.2Z') +
        shape('M46.6 23V17.5H40.5V11H46.6V5H53.4V11H59.5V17.5H53.4V23Z') +
        ring(49, 17, 3.4) +
        line('M35 34.5C44 30.8 56 30.8 65 34.5', 2.2)
      );
  }
}

/** One-ink silhouettes, used for figurines in text and captured pieces. */
export const SILHOUETTES: Record<PieceChar, string> = {
  p: 'M50 21C57.5 21 63 26.5 63 34C63 38.5 61 42 57.8 44.3C58.8 57 64 65 73 74V88H27V74C36 65 41.2 57 42.2 44.3C39 42 37 38.5 37 34C37 26.5 42.5 21 50 21Z',
  r: 'M27 17H38V25H44.5V17H55.5V25H62V17H73V37L65 44V66L75 75V88H25V75L35 66V44L27 37Z',
  b: 'M50 10C53 10 55 12.3 55 15C55 16.4 54.6 17.6 53.8 18.5C64 26 70 35 68 45C67 50 63.5 53.5 59 55.5C61 62 66 69 75 75V88H25V75C34 69 39 62 41 55.5C36.5 53.5 33 50 32 45C30 35 36 26 46.2 18.5C45.4 17.6 45 16.4 45 15C45 12.3 47 10 50 10Z',
  n: 'M30 88V75C34 66 43 61 47.5 52.5C42 55 38.5 55 35.5 59C31 65 22 62 20 55.5C18.5 50 22.5 46 25 42C28 36 29.5 32 32 26.5C34 22 38 19.5 42 18.5L42.5 8.5L52 16C69 18 80 34 79 54C78.4 63 75 70 75 76V88Z',
  q: 'M24 20C27.3 20 29.5 22.3 29.5 25C29.5 26.5 29 27.7 28 28.6L38 38L40.5 22C38.6 21 37.5 19.3 37.5 17.2C37.5 14.2 39.8 12 42.7 12C45.6 12 47.9 14.2 47.9 17.2C47.9 19 47 20.5 45.7 21.5L50 35L54.3 21.5C53 20.5 52.1 19 52.1 17.2C52.1 14.2 54.4 12 57.3 12C60.2 12 62.5 14.2 62.5 17.2C62.5 19.3 61.4 21 59.5 22L62 38L72 28.6C71 27.7 70.5 26.5 70.5 25C70.5 22.3 72.7 20 76 20C79 20 81 22.3 81 25C81 28 78.7 30 75.8 30L68 54C68 62 70 69 76 75V88H24V75C30 69 32 62 32 54L24.2 30C21.3 30 19 28 19 25C19 22.3 21 20 24 20Z',
  k: 'M46 6H54V12H61V20H54V25.5C66 26 77 30 79 39C80.5 46 75 51 69 56C68 63 70 69 76 75V88H24V75C30 69 32 63 31 56C25 51 19.500 46 21 39C23 30 34 26 46 25.5V20H39V12H46Z',
};

// ---- Print: flat book-diagram figurines --------------------------------------------------------

function print(type: PieceChar, c: ColorChar): string {
  const k = PRINT[c];
  const s = `stroke="${k.line}" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"`;
  // White knocks a hairline out around black pieces so they hold up on dark squares.
  const halo = c === 'b' ? `stroke="#ffffff" stroke-opacity=".55" stroke-width="7" stroke-linejoin="round"` : '';
  const body = (d: string) => (halo ? `<path d="${d}" fill="none" ${halo}/>` : '') + `<path d="${d}" fill="${k.fill}" ${s}/>`;
  const cut = (d: string, w = 4) => `<path d="${d}" fill="none" stroke="${k.detail}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (type) {
    case 'p':
      return body(SILHOUETTES.p);
    case 'r':
      return body(SILHOUETTES.r) + cut('M37 45H63M37 65H63');
    case 'b':
      return (
        body(SILHOUETTES.b) +
        cut('M50 27V44M41.5 35.5H58.5') + cut('M39 57H61')
      );
    case 'n':
      return (
        body(SILHOUETTES.n) +
        cut('M52 25C63 30 69 41 68 57C67.7 62 66 66 65 70', 3.6) +
        `<circle cx="38.5" cy="31.5" r="3" fill="${k.detail}"/>`
      );
    case 'q':
      return (
        body(SILHOUETTES.q) +
        cut('M34 53H66M35 67H65')
      );
    case 'k':
      return (
        body(SILHOUETTES.k) +
        cut('M50 34V52M32 55H68M35 67H65')
      );
  }
}

// ---- Block: an abstract set where each shape hints at how the piece moves -------------------------

function block(type: PieceChar, c: ColorChar): string {
  const k = BLOCK[c];
  const s = `stroke="${k.line}" stroke-width="3" stroke-linejoin="round"`;
  const poly = (d: string, fill = k.fill) => `<path d="${d}" fill="${fill}" ${s}/>`;
  const mark = (d: string, w = 3.4) => `<path d="${d}" fill="none" stroke="${k.detail}" stroke-width="${w}" stroke-linecap="square" stroke-linejoin="miter"/>`;
  switch (type) {
    case 'p': // a single step
      return poly('M34 52H66V88H34Z') + poly('M58 52H66V88H58Z', k.shade) + `<circle cx="50" cy="40" r="13" fill="${k.fill}" ${s}/>`;
    case 'r': // straight lines
      return poly('M26 18H74V88H26Z') + poly('M64 18H74V88H64Z', k.shade) + mark('M45 18V34M55 18V34') + mark('M26 74H64');
    case 'b': // diagonals
      return poly('M50 10L76 48V88H24V48Z') + poly('M50 10L76 48V88H64V48Z', k.shade) + mark('M34 72L57 42');
    case 'n': // two steps and a turn
      return poly('M24 22H58L76 40V88H40V58H24Z') + poly('M58 22L76 40V88H64V44Z', k.shade) + `<rect x="35" y="33" width="7" height="7" fill="${k.detail}"/>`;
    case 'q': // every direction
      return (
        poly('M22 24L36 40L50 14L64 40L78 24V88H22Z') + poly('M64 40L78 24V88H66V52Z', k.shade) +
        mark('M44 52V72M34 62H54M37 55L51 69M51 55L37 69', 2.8)
      );
    case 'k': // one step, the most important block
      return poly('M22 32H78V88H22Z') + poly('M66 32H78V88H66Z', k.shade) + poly('M44 32V24H36V14H44V6H56V14H64V24H56V32Z') + mark('M44 50V74M32 62H56', 5);
  }
}

export const PIECE_SETS: Record<PieceSetId, { label: string; draw: (t: PieceChar, c: ColorChar) => string }> = {
  club: { label: 'Club', draw: club },
  print: { label: 'Print', draw: print },
  block: { label: 'Block', draw: block },
};

export const ALL_PIECES: readonly PieceChar[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export const pieceMarkup = (set: PieceSetId, type: PieceChar, color: ColorChar): string => PIECE_SETS[set].draw(type, color);

/** A standalone SVG document, for canvas drawing. */
export const pieceSvg = (set: PieceSetId, type: PieceChar, color: ColorChar, size = 200): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${pieceMarkup(set, type, color)}</svg>`;
