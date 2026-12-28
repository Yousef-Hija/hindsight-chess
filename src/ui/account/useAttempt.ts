import { useState } from 'react';

/** Does what a form asks for, and keeps the sentence about what went wrong. */
export function useAttempt() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Returns whether it worked. */
  const attempt = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : 'That did not work'}.`);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, attempt };
}
