// Applies the chosen theme before the first paint. The app takes over once it has loaded.
try {
  const { theme } = JSON.parse(localStorage.getItem('hindsight-settings')).state;
  if (theme === 'dark' || theme === 'light') document.documentElement.dataset.mode = theme;
} catch {
  /* nothing saved yet */
}
