/** The Hindsight mark: an eye whose pupil is a pawn. */
export const LOGO_EYE = 'M4 50C20 22 80 22 96 50C80 78 20 78 4 50Z';
export const LOGO_PAWN = 'M50 28A10.5 10.5 0 0 1 56.4 46.8C57 54 60 59 65 63V69.4H35V63C40 59 43 54 43.6 46.8A10.5 10.5 0 0 1 50 28Z';

export const logoSvg = (ink: string, ground: string, size = 100): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><path d="${LOGO_EYE}" fill="${ink}"/><path d="${LOGO_PAWN}" fill="${ground}"/></svg>`;
