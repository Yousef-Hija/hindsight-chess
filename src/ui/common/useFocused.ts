import { useEffect, useRef, type RefObject } from 'react';

/** For something that takes the place of a form: whoever goes by keyboard, or listens to the page, carries on there. */
export function useFocused<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
}
