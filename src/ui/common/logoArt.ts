/** The Hindsight mark: a knight whose mane is an arrow that points back. */
export const LOGO_MANE = 'M47 5.500A44.500 44.500 0 0 1 86 78A41 41 0 0 0 50 20.500L53 28.500L21 21.500L43 -1.500Z';
/** Head and neck with an open eye, and the foot of a chess piece. */
export const LOGO_KNIGHT = 'M34 29L52 33.500C65 37.500 72.500 49.500 73 62.500C73.300 70 75 75 78.500 81H29.500C30 69.500 43.500 64.500 48 52C43 56.500 38 55.500 33.500 59.500C29.500 63 28.500 67.500 22 67C15 66.500 11.500 61 12.500 55C13.500 49.500 19.500 45.500 22.500 41C26 36 28.500 32.500 30.300 30.200C31.200 29 32.500 28.600 34 29Z'
  + 'M34.400 43a4.600 4.600 0 1 0 9.200 0a4.600 4.600 0 1 0 -9.200 0Z'
  + 'M26.500 86H80.500A4.500 4.500 0 0 1 85 90.500V92.500A4.500 4.500 0 0 1 80.500 97H26.500A4.500 4.500 0 0 1 22 92.500V90.500A4.500 4.500 0 0 1 26.500 86Z';
/** The mane on the icons. In the app it takes the chosen accent. */
export const LOGO_COLOR = '#86c44f';

/** The square of 100 x 100 around the mark, with the mark in its middle. */
export const LOGO_AT: readonly [x: number, y: number] = [4.8, -3];
export const logo = (knight: string, mane: string): string =>
  `<path d="${LOGO_MANE}" fill="${mane}" stroke="${mane}" stroke-width="3" stroke-linejoin="round"/><path d="${LOGO_KNIGHT}" fill="${knight}" fill-rule="evenodd"/>`;

/** The icon of the app. `shape` is the plate behind the mark, `scale` the share the mark fills. */
export const appIcon = (plate: 'rounded' | 'full', scale: number, size = 100): string => {
  const [x, y] = LOGO_AT.map((n) => +(50 - (50 + n) * scale).toFixed(2));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100"${plate === 'rounded' ? ' rx="22"' : ''} fill="#262522"/>`
    + `<g transform="translate(${x} ${y}) scale(${scale})">${logo('#fff', LOGO_COLOR)}</g></svg>`;
};
