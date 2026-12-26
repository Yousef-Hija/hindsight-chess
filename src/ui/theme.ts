import { contrast, mix, readable } from '@/core/color';
import { labelColors, type SettingsData, type ThemeMode } from '@/store/settings';

/** The panels in both modes, the same as --panel. Also behind the clock and the battery on phones. */
export const PANEL = { dark: '#262522', light: '#ffffff' };

/**
 * Three voices, the first one that speaks wins: the reader's choice in Options (data-mode),
 * a page that hosts the app (data-theme), the device. styles.css holds the same order.
 */
export const isDark = (): boolean => getComputedStyle(document.documentElement).colorScheme === 'dark';

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === 'system') delete root.dataset.mode;
  else root.dataset.mode = mode;
  const shown = isDark() ? 'dark' : 'light';
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = PANEL[mode !== 'system' ? shown : meta.media.includes('dark') ? 'dark' : 'light'];
  }
}

/** Every other row of the move list, --raised at 60% over the panel. The harder ground of the two for words. */
export const ROW = { dark: '#2e2c29', light: '#f7f5f4' };

/** One colour for both modes, moved towards black or white until it can be read on the panels. */
const onPanels = (color: string, least: number, ground = PANEL): string => `light-dark(${readable(color, ground.light, least)}, ${readable(color, ground.dark, least)})`;

/** Shades of a main button: lit from above, with a darker edge below. Its words are large and heavy, so a contrast of 3 is enough. */
function faces(accent: string): Record<string, string> {
  // Light accents, such as yellow, carry dark words.
  const on = contrast(accent, '#ffffff') >= 2.2 ? '#ffffff' : '#262421';
  const face = readable(accent, on, 3);
  return { '--go-on': on, '--go-top': mix(face, '#ffffff', 0.09), '--go-low': mix(face, '#000000', 0.08), '--go-edge': mix(face, '#000000', 0.34) };
}

/** Hands the chosen colours to the stylesheet. */
export function lookVariables(s: Pick<SettingsData, 'accent' | 'labelPalette' | 'labelColors'>): Record<string, string> {
  return {
    ...faces(s.accent),
    '--accent': onPanels(s.accent, 3),
    ...Object.fromEntries(Object.entries(labelColors(s)).flatMap(([id, color]) => [[`--label-${id}`, color], [`--label-${id}-text`, onPanels(color, 4.55, ROW)]])),
  };
}

export function applyLook(s: Pick<SettingsData, 'accent' | 'labelPalette' | 'labelColors' | 'backdrop'>): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(lookVariables(s))) root.style.setProperty(name, value);
  root.dataset.backdrop = s.backdrop;
}
