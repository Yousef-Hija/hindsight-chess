export type BoardThemeId = 'slate' | 'walnut' | 'harbor' | 'heath' | 'plum' | 'newsprint' | 'contrast';

export interface BoardTheme {
  label: string;
  light: string;
  dark: string;
  /** Tint for the last move when it carries no label. */
  last: string;
  /** Diagonal hatching on dark squares, like a printed diagram. */
  hatch?: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  slate: { label: 'Slate', light: '#dfe2df', dark: '#7b90a1', last: 'rgba(216, 196, 98, .55)' },
  walnut: { label: 'Walnut', light: '#ead7b9', dark: '#a87b56', last: 'rgba(214, 205, 92, .55)' },
  harbor: { label: 'Harbor', light: '#d9e4ec', dark: '#4f7ea4', last: 'rgba(224, 206, 104, .55)' },
  heath: { label: 'Heath', light: '#e6e6d2', dark: '#879a72', last: 'rgba(232, 201, 84, .55)' },
  plum: { label: 'Plum', light: '#e7dde6', dark: '#8d7596', last: 'rgba(226, 206, 110, .55)' },
  newsprint: { label: 'Newsprint', light: '#fbfaf6', dark: '#e4e1d9', last: 'rgba(214, 190, 70, .5)', hatch: '#8b867c' },
  contrast: { label: 'High contrast', light: '#ffffff', dark: '#5d6470', last: 'rgba(255, 214, 10, .6)' },
};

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

export const boardTileUrl = (theme: BoardTheme): string => `url("data:image/svg+xml,${encodeURIComponent(boardTile(theme))}")`;
