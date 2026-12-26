/** The Hindsight mark: an eye whose pupil is a pawn. */
export const LOGO_EYE = 'M4 50C20 22 80 22 96 50C80 78 20 78 4 50Z';
export const LOGO_PAWN = 'M50 28A10.5 10.5 0 0 1 56.4 46.8C57 54 60 59 65 63V69.4H35V63C40 59 43 54 43.6 46.8A10.5 10.5 0 0 1 50 28Z';
/** Its usual colour. In the app the eye takes the chosen accent. */
export const LOGO_COLOR = '#69a345';

/** The icon of the app. `shape` is the plate behind the mark, `scale` the share the mark fills. */
export const appIcon = (plate: 'rounded' | 'full', scale: number, size = 100): string => {
  const at = 50 - 50 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><rect width="100" height="100"${plate === 'rounded' ? ' rx="22"' : ''} fill="#262522"/>`
    + `<g transform="translate(${at} ${at}) scale(${scale})"><path d="${LOGO_EYE}" fill="${LOGO_COLOR}"/><path d="${LOGO_PAWN}" fill="#fff"/></g></svg>`;
};
