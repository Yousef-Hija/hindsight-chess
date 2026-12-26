import { create } from 'zustand';
import { onUnsaved } from '@/db/db';

interface Ui {
  /** The list of shortcuts is open. */
  shortcuts: boolean;
  /** Switches to a new version that has been downloaded. Null while there is none. */
  update: (() => void) | null;
  /** The browser refused to store something, so it will be gone when the page closes. */
  unsaved: boolean;
}

/** Things on top of every screen. */
export const useUi = create<Ui>(() => ({ shortcuts: false, update: null, unsaved: false }));

let told = false;
onUnsaved(() => {
  if (!told) useUi.setState({ unsaved: true });
  told = true;
});

export const showShortcuts = (shortcuts: boolean): void => useUi.setState({ shortcuts });
