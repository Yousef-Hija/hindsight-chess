import type { ThemeMode } from '@/store/settings';

/** Behind the clock and the battery on phones. The same as --panel. */
const BAR = { dark: '#1f1d1c', light: '#fbfaf8' };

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
    meta.content = BAR[mode !== 'system' ? shown : meta.media.includes('dark') ? 'dark' : 'light'];
  }
}
