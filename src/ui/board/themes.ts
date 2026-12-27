/** Board colours and surfaces. */
import { isHex } from '@/core/color';

/** Pictures in public/boards, drawn by scripts/make-textures.ts. Grey, so they go over any two colours. */
export type SurfaceId = 'wood' | 'burl' | 'marble' | 'stone' | 'paper' | 'metal' | 'glass' | 'cloth';

export const SURFACES: Record<SurfaceId, string> = { wood: 'Wood', burl: 'Burl', marble: 'Marble', stone: 'Stone', paper: 'Paper', metal: 'Metal', glass: 'Glass', cloth: 'Cloth' };

export type BoardThemeId =
  | 'wood' | 'green' | 'walnut' | 'maple' | 'rosewood' | 'brown' | 'tournament' | 'blue' | 'marble' | 'stone' | 'metal' | 'glass' | 'ice' | 'sky' | 'parchment' | 'sand'
  | 'orange' | 'coral' | 'red' | 'pink' | 'purple' | 'slate' | 'midnight' | 'arcade' | 'checkers' | 'newspaper' | 'contrast' | 'custom';

export interface BoardTheme {
  label: string;
  light: string;
  dark: string;
  surface?: SurfaceId;
  /** Tint for the last move when it carries no label. */
  last?: string;
  /** Diagonal hatching on dark squares, like a printed diagram. */
  hatch?: string;
}

export interface CustomBoard {
  light: string;
  dark: string;
  surface: SurfaceId | 'plain';
}

export const BOARD_THEMES: Record<Exclude<BoardThemeId, 'custom'>, BoardTheme> = {
  wood: { label: 'Dark wood', light: '#c8ab77', dark: '#825d38', surface: 'wood' },
  green: { label: 'Green', light: '#ebecd0', dark: '#739552' },
  walnut: { label: 'Walnut', light: '#c9a27a', dark: '#6b4530', surface: 'burl' },
  maple: { label: 'Maple', light: '#e9d0a2', dark: '#b98a54', surface: 'wood' },
  rosewood: { label: 'Rosewood', light: '#d8b08c', dark: '#7a3b2e', surface: 'wood' },
  brown: { label: 'Brown', light: '#edd6b0', dark: '#b88762' },
  tournament: { label: 'Tournament', light: '#ecebdd', dark: '#3e7a57', surface: 'cloth' },
  blue: { label: 'Blue', light: '#ececd7', dark: '#4d6d92', last: '#00a5ff' },
  marble: { label: 'Marble', light: '#e4ddd0', dark: '#8b8c80', surface: 'marble' },
  stone: { label: 'Stone', light: '#cfcbc4', dark: '#77756f', surface: 'stone' },
  metal: { label: 'Metal', light: '#cdcfd2', dark: '#6f747a', surface: 'metal', last: '#5aa9e6' },
  glass: { label: 'Glass', light: '#76889a', dark: '#2f3b4c', surface: 'glass', last: '#58ace0' },
  ice: { label: 'Ice', light: '#dcebf4', dark: '#84abc6', surface: 'glass', last: '#1f9be8' },
  sky: { label: 'Sky', light: '#f0f3f4', dark: '#bcd5e3', last: '#5fc4f0' },
  parchment: { label: 'Parchment', light: '#f1e2bc', dark: '#c09f62', surface: 'paper' },
  sand: { label: 'Sand', light: '#e6d6c4', dark: '#b5a28c' },
  orange: { label: 'Orange', light: '#fce4b2', dark: '#d08b18' },
  coral: { label: 'Coral', light: '#f6ebd9', dark: '#e08a6b' },
  red: { label: 'Red', light: '#f5dbc3', dark: '#bb5746' },
  pink: { label: 'Bubblegum', light: '#fdf1f4', dark: '#f0a9bf', last: '#e07ad0' },
  purple: { label: 'Purple', light: '#efefef', dark: '#8877b7', last: '#5cb8e6' },
  slate: { label: 'Slate', light: '#dfe2df', dark: '#7b90a1' },
  midnight: { label: 'Midnight', light: '#5d6585', dark: '#262b40', last: '#36c5d6' },
  arcade: { label: 'Arcade', light: '#eeeed5', dark: '#7d945d' },
  checkers: { label: 'Checkers', light: '#c74c51', dark: '#303030' },
  newspaper: { label: 'Newspaper', light: '#fbfaf6', dark: '#e4e1d9', hatch: '#8b867c', surface: 'paper' },
  contrast: { label: 'High contrast', light: '#ffffff', dark: '#5d6470' },
};

/** Names from earlier versions. */
export const OLD_BOARDS: Record<string, BoardThemeId> = { harbor: 'blue', heath: 'green', plum: 'purple', newsprint: 'newspaper' };

export const CUSTOM_BOARD: CustomBoard = { light: '#e8dcc6', dark: '#5f8a8b', surface: 'plain' };

/** The board for a set of options. */
export function boardTheme(o: { board: BoardThemeId; customBoard: CustomBoard }): BoardTheme {
  if (o.board !== 'custom') return BOARD_THEMES[o.board];
  const { light, dark, surface } = o.customBoard;
  return { label: 'Your own', light, dark, surface: surface === 'plain' ? undefined : surface };
}

export const knownCustomBoard = (raw: unknown): CustomBoard => {
  const got = (raw ?? {}) as Partial<CustomBoard>;
  return {
    light: isHex(got.light) ? got.light : CUSTOM_BOARD.light,
    dark: isHex(got.dark) ? got.dark : CUSTOM_BOARD.dark,
    surface: got.surface && got.surface in SURFACES ? got.surface : 'plain',
  };
};

/** Seen on squares through the pieces, so half transparent. */
export const LAST_MOVE = '#ffff33';
export const LAST_MOVE_ALPHA = 0.5;

/** A 2 x 2 square tile, repeated four times each way by CSS and by the canvas exporters. */
export function boardTile(theme: BoardTheme): string {
  const square = (x: number, y: number) => {
    let out = `<rect x="${x}" y="${y}" width="50" height="50" fill="${theme.dark}"/>`;
    if (theme.hatch) {
      const lines = Array.from({ length: 11 }, (_, i) => `M${x + i * 10 - 50} ${y + 50}L${x + i * 10} ${y}`).join('');
      out += `<svg x="${x}" y="${y}" width="50" height="50" viewBox="${x} ${y} 50 50"><path d="${lines}" stroke="${theme.hatch}" stroke-width="1.6"/></svg>`;
    }
    return out;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100" height="100" fill="${theme.light}"/>${square(50, 0)}${square(0, 50)}</svg>`;
}

export const surfaceFile = (id: SurfaceId): string => `boards/${id}.webp`;

/** Background of a board that shows `squares` squares each way. The lower left square is dark on every board. */
export function boardBackground(theme: BoardTheme, squares = 8): { backgroundImage: string; backgroundSize: string; backgroundPosition: string; backgroundBlendMode?: string } {
  const backgroundPosition = 'left bottom';
  const tile = `url("data:image/svg+xml,${encodeURIComponent(boardTile(theme))}")`;
  const step = `${200 / squares}% ${200 / squares}%`;
  if (!theme.surface) return { backgroundImage: tile, backgroundSize: step, backgroundPosition };
  const whole = `${800 / squares}% ${800 / squares}%`;
  return { backgroundImage: `url("${surfaceFile(theme.surface)}"), ${tile}`, backgroundSize: `${whole}, ${step}`, backgroundPosition, backgroundBlendMode: 'overlay' };
}
