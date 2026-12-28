/** Decides when to look at the server: soon after a change, when the page comes back, when the network returns, and now and then. */

const MINUTE = 60_000;
/** The quiet that a look waits for after a change, and the longest that it waits. */
const QUIET = 4_000;
const MOST = 30_000;
/** Between the beginnings of two looks that nobody asked for. */
const GAP = 12_000;
const EVERY = 5 * MINUTE;
/** A page that comes back after such a time looks at once. */
const AWAY = 30_000;
/** After the first, the second, ... time that it didn't work. */
const WAITS = [1, 5, 15, 60].map((m) => m * MINUTE);

/** `busy`: another tab is at it. `failed`: worth another try later. `over`: not until somebody does something about it. */
export type Outcome = 'fine' | 'busy' | 'failed' | 'over';

export interface Schedule {
  /** Something has changed here. */
  changed: () => void;
  /** Looks as soon as nothing else is going on, whatever was planned. Resolves when that is done. */
  now: () => Promise<void>;
  stop: () => void;
}

/** `look` never throws. It is told whether somebody has asked for it. */
export function createSchedule(look: (asked: boolean) => Promise<Outcome>): Schedule {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let stopped = false;
  let over = false;
  let began = 0;
  /** The first and the last change that no look has covered. */
  let first = 0;
  let last = 0;
  let fails = 0;

  const visible = (): boolean => document.visibilityState === 'visible';
  const due = (): number => {
    if (fails) return began + WAITS[Math.min(fails, WAITS.length) - 1];
    const change = first ? Math.max(Math.min(last + QUIET, first + MOST), began + GAP) : Infinity;
    return Math.min(change, visible() ? began + EVERY : Infinity);
  };
  const plan = (): void => {
    clearTimeout(timer);
    if (stopped || over || running) return;
    const at = due();
    if (at < Infinity) timer = setTimeout(() => void go(false), Math.max(0, at - Date.now()));
  };
  const go = (asked: boolean): Promise<void> =>
    (running ??= (async () => {
      clearTimeout(timer);
      began = Date.now();
      const before = [first, last];
      first = 0;
      const outcome = await look(asked);
      if (outcome !== 'fine' && before[0]) [first, last] = [before[0], Math.max(last, before[1])];
      fails = outcome === 'failed' ? fails + 1 : outcome === 'fine' ? 0 : fails;
      over = outcome === 'over';
      running = null;
      plan();
    })());

  const onVisible = (): void => {
    if (over) return;
    // Whoever leaves may not come back for a while. Nobody needs news on a page that nobody sees.
    if (!visible()) return first && !fails ? void go(false) : plan();
    if (Date.now() - began > (fails ? MINUTE : AWAY)) void go(false);
    else plan();
  };
  const onNetwork = (): void => {
    if (!over) void go(false);
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onNetwork);

  return {
    changed: () => {
      last = Date.now();
      first ||= last;
      plan();
    },
    now: async () => {
      if (stopped) return;
      // A look that is under way may have missed what happened since it began.
      await running;
      await go(true);
    },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onNetwork);
    },
  };
}
