/** Coloured pictures for the main menu, each on a 32 x 32 grid. Original drawings. */
import type { ScreenName } from '@/store/route';
import { ART } from '@/ui/puzzles/art';

const shape = (d: string, fill: string, rest = ''): string => `<path d="${d}" fill="${fill}"${rest}/>`;
/** The same shape a little lower and darker, for thickness. */
const thick = (d: string, fill: string, edge: string, by = 1.7): string => shape(d, edge, ` transform="translate(0 ${by})"`) + shape(d, fill);

const PAWN = 'M13 3a5 5 0 0 1 3.5 8.6h.4a1.5 1.5 0 0 1 0 3H16c.4 4.1 1.8 6.9 4.3 9.1v3.7H5.7v-3.7C8.2 21.5 9.6 18.7 10 14.6h-.9a1.5 1.5 0 0 1 0-3h.4A5 5 0 0 1 13 3z';
const PAWN_SHADE = 'M13 3a5 5 0 0 1 3.5 8.6h.4a1.5 1.5 0 0 1 0 3H16c.4 4.1 1.8 6.9 4.3 9.1v3.7H14c1.5-3 1.7-7.5.3-12.8c2.3-3.6 1.9-8-1.3-11.6z';
const PUZZLE = 'M7.5 10.5h5c-1.2-1.2-1.7-2.4-1.7-3.6a3.9 3.9 0 0 1 7.8 0c0 1.2-.5 2.4-1.7 3.6h5.6v5.2c1.2-1.2 2.3-1.7 3.4-1.7a3.8 3.8 0 0 1 0 7.6c-1.1 0-2.2-.5-3.4-1.7v6.6h-15v-5.3c.9.8 1.7 1.1 2.5 1.1a3.2 3.2 0 0 0 0-6.4c-.8 0-1.6.3-2.5 1.1z';
const TILE = 'M7 3.5h18a3.5 3.5 0 0 1 3.5 3.5v17a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 24V7A3.5 3.5 0 0 1 7 3.5z';
const COVER = 'M9 3.5h15.5A1.5 1.5 0 0 1 26 5v17.5a1.5 1.5 0 0 1-1.5 1.5H9a3 3 0 0 0-3 3V6.5a3 3 0 0 1 3-3z';

const ROOF = 'M16 3.4L29.300 15.200a1.200 1.200 0 0 1-.8 2.100h-2.700L16 8.700l-9.800 8.600H3.500a1.200 1.200 0 0 1-.8-2.100z';

export const NAV_ART: Partial<Record<ScreenName, string>> = {
  home: shape('M21.500 5h3.500v7h-3.500z', '#a5362e') + thick('M7 14.500L16 7l9 7.500V26a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 7 26z', '#f3e8d4', '#b7a584', 1.4)
    + shape('M13 27.500V21.800a3 3 0 0 1 6 0v5.700z', '#8c5a33') + thick(ROOF, '#e4604f', '#a5362e', 1.4),
  games: thick(TILE, '#eeeed8', '#4d7034')
    + shape('M16 3.5h9A3.5 3.5 0 0 1 28.5 7v8.5H16zM3.5 15.5H16v12H7A3.5 3.5 0 0 1 3.5 24z', '#7fb04f')
    + shape('M16 7.5a3.4 3.4 0 0 1 2.2 6c.3 3.1 1.4 5.2 3.3 7v2.5h-11v-2.5c1.9-1.8 3-3.9 3.3-7a3.4 3.4 0 0 1 2.2-6z', '#fff', ' stroke="#34492a" stroke-width="1.5"'),
  play: shape(PAWN, '#f4efe7', ' stroke="#a39a8d" stroke-width=".9"') + shape(PAWN_SHADE, '#cdc5b9') + thick('M22.5 14.5a7 7 0 1 1 0 14a7 7 0 0 1 0-14z', '#7fb84c', '#4a7a2c', 1.2) + shape('M20.5 17.9v7.2l6-3.6z', '#fff'),
  puzzles: `<g transform="rotate(-14 16 16)">${thick(PUZZLE, '#f58a3c', '#b9531c')}${shape('M9 12h5.2c.9-.9.6-1.7-.6-3.3', 'none', ' stroke="#ffc491" stroke-width="1.3" stroke-linecap="round"')}</g>`,
  plan: ART.plan,
  insights: thick('M4.5 17H10v10H4.5z', '#5cb3e6', '#2d78a8', 1.4) + thick('M13.25 10.5h5.5V27h-5.5z', '#86bd52', '#4d7f2e', 1.4) + thick('M22 4h5.5v23H22z', '#f7b13c', '#b8741a', 1.4),
  openings: thick(COVER, '#c98c56', '#7d4a22', 2.6) + shape('M9 24h15.5v2.4H9a1.2 1.2 0 0 1 0-2.4z', '#f3e8d4') + shape('M9 3.5h1.8V24H9a3 3 0 0 0-3 3V6.5a3 3 0 0 1 3-3z', '#a3693a')
    + shape('M15 8h3.5v3.5H15zM18.5 11.5H22V15h-3.5z', '#f3dcbd') + shape('M18.5 8H22v3.5h-3.5zM15 11.5h3.5V15H15z', '#9a6032'),
  analysis: shape('M20.2 19.2l7.1 7.1', 'none', ' stroke="#8c5a33" stroke-width="5" stroke-linecap="round"') + shape('M20.2 18.7l6.7 6.7', 'none', ' stroke="#b97d4c" stroke-width="2.6" stroke-linecap="round"')
    + shape('M13.2 3.7a9.3 9.3 0 1 1 0 18.6a9.3 9.3 0 0 1 0-18.6z', '#d9effc', ' stroke="#4ba3dc" stroke-width="3"') + shape('M13.2 7.3v5.7H7.5a5.7 5.7 0 0 1 5.7-5.7zM13.2 13h5.7a5.7 5.7 0 0 1-5.7 5.7z', '#7cc0ea'),
};

/** The sign of Game Review: a star under a magnifying glass. */
export const REVIEW_ART = shape('M23.5 23.5l4 4', 'none', ' stroke="#8f8c88" stroke-width="4.5" stroke-linecap="round"')
  + shape('M14.5 2.5a12 12 0 1 1 0 24a12 12 0 0 1 0-24z', '#e9e7e5') + shape('M14.5 5a9.5 9.5 0 1 1 0 19a9.5 9.5 0 0 1 0-19z', '#7fb84c')
  + shape('M14.5 7.8l2.1 4.4l4.8.6l-3.5 3.3l.9 4.8l-4.3-2.3l-4.3 2.3l.9-4.8l-3.5-3.3l4.8-.6z', '#fff');
