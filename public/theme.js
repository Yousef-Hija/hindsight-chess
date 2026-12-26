// Applies the chosen theme before the first paint. The app takes over once it has loaded.
let mode = 'dark';
try {
  const { state, version } = JSON.parse(localStorage.getItem('hindsight-settings'));
  // Version 1 followed the device unless told otherwise. src/store/settings.ts holds the same rule.
  if (state.theme && !(version < 2 && state.theme === 'system')) mode = state.theme;
} catch {
  /* nothing saved yet */
}
if (mode !== 'system') document.documentElement.dataset.mode = mode;
