import { create } from 'zustand';
import { onDbState, onUnsaved, type DbState } from '@/db/db';

interface Ui {
  /** The list of shortcuts is open. */
  shortcuts: boolean;
  /** Switches to a new version that has been downloaded. Null while there is none. */
  update: (() => void) | null;
  /** The browser refused to store something, so it will be gone when the page closes. */
  unsaved: boolean;
  /** Another tab runs a different version of the app and one of the two has to give way. */
  storage: DbState;
}

/** Things on top of every screen. */
export const useUi = create<Ui>(() => ({ shortcuts: false, update: null, unsaved: false, storage: 'open' }));

let told = false;
onUnsaved(() => {
  if (!told) useUi.setState({ unsaved: true });
  told = true;
});

onDbState((storage) => useUi.setState({ storage }));

export const showShortcuts = (shortcuts: boolean): void => useUi.setState({ shortcuts });
