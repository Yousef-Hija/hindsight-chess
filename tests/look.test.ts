// How the app can look: colours that stay readable, boards, pieces, labels, and settings saved by earlier versions.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENTS, BACKDROPS, LABEL_PALETTES, LOOKS } from '@/config/look';
import { ERROR_LABELS, LABEL_ORDER } from '@/config/labels';
import { contrast, isHex, mix, readable } from '@/core/color';
import { DEFAULT_SETTINGS, knownSettings, labelColors, migrateSettings, type SettingsData } from '@/store/settings';
import { badgeEdge, pieceView, showsBadge } from '@/ui/board/metrics';
import { ALL_PIECES, PIECE_SETS, pieceDefs, pieceFlat, pieceMarkup, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, boardBackground, boardTheme, boardTile, CUSTOM_BOARD, OLD_BOARDS, SURFACES, surfaceFile, type BoardThemeId, type SurfaceId } from '@/ui/board/themes';
import { LABEL_STYLES, labelBadge, type LabelStyle } from '@/ui/common/labelArt';
import { lookVariables, ROW } from '@/ui/theme';
import { distance, type Vision } from './helpers/vision';

const SETS = Object.keys(PIECE_SETS) as PieceSetId[];
const BOARDS = Object.keys(BOARD_THEMES) as Exclude<BoardThemeId, 'custom'>[];

describe('colours', () => {
  it('knows a colour when it sees one', () => {
    expect(['#a1b2c3', '#FFFFFF'].every(isHex)).toBe(true);
    expect(['#fff', 'red', '#12345g', '#1234567', '', null, 7].some(isHex)).toBe(false);
  });
  it('mixes and compares them', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#102030', '#ffffff', 0)).toBe('#102030');
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBe(1);
    expect(contrast('#123456', '#fedcba')).toBe(contrast('#fedcba', '#123456'));
  });
  it('moves a colour only as far as it takes to read it', () => {
    expect(readable('#ffffff', '#262522')).toBe('#ffffff');
    for (const ground of [ROW.dark, ROW.light]) for (const color of ['#ffff00', '#000080', '#808080', '#ffffff', '#000000', '#e02020']) {
      const got = readable(color, ground, 4.5);
      expect(contrast(got, ground), `${color} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(readable('#808080', '#808080', 21)).toMatch(/^#(0{6}|f{6})$/);
  });
  it('keeps words, marks and buttons readable with any accent and any palette', () => {
    const accents = [...ACCENTS.map(([, color]) => color), '#ffffff', '#000000', '#ffe600', '#0000ff'];
    const palettes = Object.keys(LABEL_PALETTES) as (keyof typeof LABEL_PALETTES)[];
    for (const accent of accents) for (const labelPalette of palettes) {
      const v = lookVariables({ accent, labelPalette, labelColors: {} });
      // Words on the main buttons are large and heavy.
      for (const face of ['--go-top', '--go-low']) expect(contrast(v[face], v['--go-on']), `${accent} ${face}`).toBeGreaterThanOrEqual(2.6);
      for (const [name, value] of Object.entries(v)) {
        if (!name.endsWith('-text')) continue;
        const [, light, dark] = value.match(/^light-dark\((#\w{6}), (#\w{6})\)$/)!;
        if (!name.startsWith('--label-')) continue;
        // Moves take the colour of their label, on every row of the list.
        expect(contrast(light, ROW.light), `${name} ${light}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(dark, ROW.dark), `${name} ${dark}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('greys of the page', () => {
  const css = readFileSync('src/ui/styles.css', 'utf8');
  /** The plain colours of the rule that starts with `head`. */
  const greys = (head: string): Record<string, string> => {
    const from = css.indexOf(head);
    return Object.fromEntries([...css.slice(from, css.indexOf('}', from)).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
  };
  const light = greys(':root {');
  const dark = greys(":root[data-theme='dark']");

  it('are the same whether the device or the reader asks for a dark page', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(12);
    expect(greys(":root:not([data-theme='light']")).toEqual(dark);
  });
  it('can be read on everything they stand on', () => {
    const grounds = { text: ['ground', 'panel', 'head', 'raised', 'button', 'button-hover', 'chosen', 'input'], muted: ['ground', 'panel', 'head', 'raised', 'button', 'chosen'], faint: ['ground', 'panel', 'raised'] };
    for (const [mode, c] of Object.entries({ light, dark })) for (const [ink, on] of Object.entries(grounds)) for (const ground of on) {
      expect(contrast(c[ink], c[ground]), `--${ink} on --${ground}, ${mode}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('set a button apart from the page and the panels', () => {
    for (const c of [light, dark]) for (const ground of ['ground', 'panel']) expect(contrast(c.button, c[ground])).toBeGreaterThan(1.12);
  });
});

describe('boards', () => {
  it('have two colours that differ, and a surface that exists', () => {
    for (const id of BOARDS) {
      const { light, dark, surface } = BOARD_THEMES[id];
      expect([light, dark].every(isHex), id).toBe(true);
      expect(contrast(light, dark), id).toBeGreaterThan(1.25);
      if (surface) expect(Object.keys(SURFACES), id).toContain(surface);
    }
  });
  it('have a picture for every surface', () => {
    for (const id of Object.keys(SURFACES) as SurfaceId[]) expect(existsSync(new URL(`../public/${surfaceFile(id)}`, import.meta.url)), id).toBe(true);
  });
  it('can be made from two colours of your own', () => {
    expect(boardTheme({ board: 'green', customBoard: CUSTOM_BOARD })).toBe(BOARD_THEMES.green);
    expect(boardTheme({ board: 'custom', customBoard: { light: '#eeeeee', dark: '#334455', surface: 'plain' } })).toEqual({ label: 'Your own', light: '#eeeeee', dark: '#334455', surface: undefined });
    expect(boardTheme({ board: 'custom', customBoard: { light: '#eeeeee', dark: '#334455', surface: 'marble' } }).surface).toBe('marble');
  });
  it('draw the light square first, and lay a surface over the whole board', () => {
    expect(boardTile(BOARD_THEMES.green)).toContain('<rect width="100" height="100" fill="#ebecd0"/><rect x="50" y="0"');
    expect(boardTile(BOARD_THEMES.newspaper)).toContain('stroke="#8b867c"');
    expect(boardBackground(BOARD_THEMES.green)).toMatchObject({ backgroundSize: '25% 25%' });
    // A sample of 4 squares shows half of the board.
    expect(boardBackground(BOARD_THEMES.wood, 4)).toMatchObject({ backgroundSize: '200% 200%, 50% 50%', backgroundBlendMode: 'overlay' });
  });
});

describe('piece sets', () => {
  it('draw all twelve pieces, each of them different', () => {
    for (const set of SETS) {
      const all = (['w', 'b'] as const).flatMap((c) => ALL_PIECES.map((t) => pieceMarkup(set, t, c)));
      expect(new Set(all).size, set).toBe(12);
      expect(new Set((['w', 'b'] as const).flatMap((c) => ALL_PIECES.map((t) => pieceFlat(set, t, c)))).size, set).toBe(12);
      for (const art of all) expect(/NaN|undefined|null/.test(art), set).toBe(false);
    }
  });
  it('refer only to gradients of their own set', () => {
    for (const set of SETS) {
      const defs = pieceDefs(set);
      const ids = [...defs.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, set).toBe(ids.length);
      const used = (['w', 'b'] as const).flatMap((c) => ALL_PIECES.flatMap((t) => [...pieceMarkup(set, t, c).matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2])));
      for (const id of [...used, ...[...defs.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2])]) expect(ids, set).toContain(id);
      for (const id of ids) expect(id.startsWith(`${set}-`), id).toBe(true);
    }
  });
  it('fill more or less of their square', () => {
    expect(pieceView('normal')).toBe('0 0 100 100');
    const [x, , side] = pieceView('small').split(' ').map(Number);
    expect(side).toBeGreaterThan(100);
    expect(2 * x + side).toBeCloseTo(100, 6);
    expect(Number(pieceView('large').split(' ')[2])).toBeLessThan(100);
  });
});

describe('labels', () => {
  it('have a badge in every shape, and a colour in every palette', () => {
    for (const style of Object.keys(LABEL_STYLES) as LabelStyle[]) {
      expect(new Set(LABEL_ORDER.map((id) => labelBadge(id, '#123456', style))).size).toBe(LABEL_ORDER.length);
      for (const id of LABEL_ORDER) expect(labelBadge(id, '#123456', style)).toContain('#123456');
    }
    for (const { colors } of Object.values(LABEL_PALETTES)) expect(LABEL_ORDER.every((id) => isHex(colors[id]))).toBe(true);
  });
  it('take the colours of the palette, except for those you changed', () => {
    const got = labelColors({ labelPalette: 'soft', labelColors: { blunder: '#ff00ff' } });
    expect(got.blunder).toBe('#ff00ff');
    expect(got.best).toBe(LABEL_PALETTES.soft.colors.best);
  });
  it('can be told apart without red and green, if you choose so', () => {
    /** The two that look most alike, over all kinds of vision. */
    const closest = (palette: keyof typeof LABEL_PALETTES, wanted: (a: boolean, b: boolean) => boolean) => {
      const { colors } = LABEL_PALETTES[palette];
      const ids = LABEL_ORDER.filter((id) => id !== 'book' && id !== 'forced');
      return Math.min(...(['normal', 'protan', 'deutan', 'tritan'] as Vision[]).flatMap((v) => ids.flatMap((a, i) => ids.slice(i + 1)
        .filter((b) => wanted(ERROR_LABELS.has(a), ERROR_LABELS.has(b))).map((b) => distance(colors[a], colors[b], v)))));
    };
    // A good move and an error. The usual colours can't do this: green and orange look the same to many.
    expect(closest('clear', (a, b) => a !== b)).toBeGreaterThan(11);
    expect(closest('standard', (a, b) => a !== b)).toBeLessThan(3);
    expect(closest('clear', (a, b) => a && b)).toBeGreaterThan(9);
    expect(closest('clear', (a, b) => !a && !b)).toBeGreaterThan(7);
  });
  it('can be kept to the moves that stand out', () => {
    expect(LABEL_ORDER.filter((id) => showsBadge('key', id))).toEqual(['brilliant', 'great', 'tricky', 'inaccuracy', 'mistake', 'miss', 'blunder']);
    expect(LABEL_ORDER.every((id) => showsBadge('all', id))).toBe(true);
    expect(LABEL_ORDER.some((id) => showsBadge('off', id))).toBe(false);
  });
  it('stay on the board at its edges', () => {
    for (let square = 0; square < 8; square++) for (const middle of [0.07, 0.93]) {
      const edge = badgeEdge(square, middle, 0.05);
      expect(edge).toBeGreaterThanOrEqual(-0.002);
      expect(edge + 0.05).toBeLessThanOrEqual(1.0021);
    }
  });
});

describe('ready-made looks', () => {
  it('use boards, pieces, shapes and backgrounds that exist', () => {
    expect(new Set(LOOKS.map((l) => l.label)).size).toBe(LOOKS.length);
    for (const l of LOOKS) {
      expect(l.board in BOARD_THEMES && l.pieces in PIECE_SETS && l.labelStyle in LABEL_STYLES && l.backdrop in BACKDROPS && isHex(l.accent), l.label).toBe(true);
    }
  });
  it('start with the one the app comes with', () => {
    const { label: _, ...first } = LOOKS[0];
    expect(DEFAULT_SETTINGS).toMatchObject(first);
  });
});

describe('saved options', () => {
  /** What the browser holds, as the store reads it. */
  const read = (saved: Record<string, unknown>, version: number): SettingsData => ({ ...DEFAULT_SETTINGS, ...knownSettings(migrateSettings(saved, version)) });

  it('of the first version take the new look where nothing was chosen', () => {
    const untouched = read({ theme: 'system', board: 'slate', pieces: 'club', coordinates: true, coach: 'sable', usernames: ['anna'] }, 1);
    expect(untouched).toMatchObject({ theme: 'dark', board: 'wood', pieces: 'classic', coordinates: 'inside', coach: 'sable', usernames: ['anna'] });
  });
  it('of the first version keep what was chosen, under its new name', () => {
    expect(read({ theme: 'light', board: 'newsprint', pieces: 'print', coordinates: false }, 1)).toMatchObject({ theme: 'light', board: 'newspaper', pieces: 'print', coordinates: 'off' });
    expect(read({ theme: 'dark', board: 'walnut', pieces: 'club' }, 1)).toMatchObject({ theme: 'dark', board: 'walnut', pieces: 'classic' });
    for (const [old, now] of Object.entries(OLD_BOARDS)) expect(knownSettings({ board: old }).board).toBe(now);
  });
  it('from before the coaches had voices of their own let them talk', () => {
    expect(read({ speech: false, theme: 'system' }, 2)).toMatchObject({ speech: true, speechPlay: true, speechPuzzles: true, theme: 'system' });
    expect(read({ speech: true, speechRate: 1.2 }, 2)).toMatchObject({ speech: true, speechRate: 1.2 });
  });
  it('of this version stay as they are', () => {
    const chosen = { theme: 'system', board: 'slate', pieces: 'club', highlight: '', labelColors: { best: '#112233' }, speech: false, voicePack: 'light' };
    expect(read(chosen, 3)).toMatchObject(chosen);
    expect(knownSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });
  it('that make no sense are left out', () => {
    expect(knownSettings({
      board: 'lava', pieces: 'cats', accent: 'green', arrow: 5, highlight: '#12', backdrop: 'space', labelStyle: 'star', labelPalette: 'x', pieceSize: 'huge',
      coordinates: 'around', badges: 'some', notation: 'morse', labelSquares: 'yes', volume: '1', unknown: 1,
    })).toEqual({});
    expect(knownSettings({ labelColors: { best: '#123456', blunder: 'red', nonsense: '#123456' } })).toEqual({ labelColors: { best: '#123456' } });
    expect(knownSettings({ customBoard: { light: '#010203', dark: 7, surface: 'lava' } })).toEqual({ customBoard: { light: '#010203', dark: CUSTOM_BOARD.dark, surface: 'plain' } });
    for (const nothing of [null, undefined, 'x', 3]) expect(knownSettings(nothing)).toEqual({});
    for (const nothing of [null, undefined]) expect(migrateSettings(nothing, 1)).toBe(nothing);
  });
});
