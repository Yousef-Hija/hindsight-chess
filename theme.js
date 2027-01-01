// Applies the chosen theme before the first paint. The app takes over once it has loaded.
let mode = 'dark';
try {
  // Every account has its own options. src/db/space.ts holds the same rule.
  const { active, guest, accounts } = JSON.parse(localStorage.getItem('hindsight-accounts')) || { accounts: [] };
  const space = (accounts.find((a) => a.id === active) || { space: guest }).space;
  const { state, version } = JSON.parse(localStorage.getItem(space ? `hindsight-settings-${space}` : 'hindsight-settings'));
  // Version 1 followed the device unless told otherwise. src/store/settings.ts holds the same rule.
  if (state.theme && !(version < 2 && state.theme === 'system')) mode = state.theme;
} catch {
  /* nothing saved yet */
}
if (mode !== 'system') document.documentElement.dataset.mode = mode;
