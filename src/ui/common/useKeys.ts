import { useEffect, useRef } from 'react';

const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) && !(t instanceof HTMLInputElement && ['checkbox', 'radio', 'button'].includes(t.type));

/** Page-level shortcuts. Ignored while typing, with modifiers held, or when a dialog is open. */
export function useKeys(map: Record<string, () => void>): void {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('dialog[open]')) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const action = ref.current[key];
      if (!action) return;
      // Space and Enter belong to a focused control.
      if ((key === ' ' || key === 'Enter') && e.target instanceof HTMLElement && e.target.closest('button, a, summary')) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
