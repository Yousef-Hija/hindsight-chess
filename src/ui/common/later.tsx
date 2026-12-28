/**
 * A part of the app whose code comes when it is first wanted. React's own `lazy` holds back what it has loaded until its
 * placeholder has been up for 300 ms, however soon the code was there. This one shows it at once.
 */
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';

/** `ready` fetches the code ahead of time. */
export function later<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, waiting: ReactNode = null): ComponentType<P> & { ready: () => Promise<void> } {
  let Part: ComponentType<P> | undefined;
  const ready = async (): Promise<void> => { Part ??= (await load()).default; };
  function Later(props: P) {
    const [here, setHere] = useState(Part !== undefined);
    const [error, setError] = useState<Error | null>(null);
    useEffect(() => {
      if (here) return;
      let live = true;
      ready().then(() => live && setHere(true), (e: unknown) => live && setError(e instanceof Error ? e : new Error(String(e))));
      return () => { live = false; };
    }, [here]);
    // The guard around the screen tells the reader.
    if (error) throw error;
    return here && Part ? <Part {...props} /> : waiting;
  }
  return Object.assign(Later, { ready });
}
