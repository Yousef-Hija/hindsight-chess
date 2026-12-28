/** Keeps the pass that lets this device in, for each account of the browser, and gets a new one when it runs out. */
import { spaced } from '@/db/space';
import { OnlineError, type Api, type Pass } from './api';

const KEY = 'hindsight-session';

/** One tab at a time, where the browser can arrange that. */
export const alone = <T>(name: string, work: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && navigator.locks ? (navigator.locks.request(name, work) as Promise<T>) : work();

/** Somebody who doesn't want to stay signed in has a pass only for as long as the tab is open. */
const places = (): Storage[] => {
  try {
    return [localStorage, sessionStorage];
  } catch {
    return [];
  }
};

export function readPass(space: string): Pass | null {
  for (const place of places()) {
    try {
      const pass = JSON.parse(place.getItem(spaced(KEY, space)) ?? 'null') as Pass | null;
      if (pass?.access && pass.refresh && pass.user) return pass;
    } catch {
      /* Not readable, so it is of no use. */
    }
  }
  return null;
}

export function writePass(space: string, pass: Pass | null, stay = true): void {
  const [lasting, passing] = places();
  if (!lasting) return;
  const text = pass && JSON.stringify({ user: pass.user, access: pass.access, refresh: pass.refresh, until: pass.until } satisfies Pass);
  for (const place of [lasting, passing]) {
    try {
      if (text && place === (stay ? lasting : passing)) place.setItem(spaced(KEY, space), text);
      else place.removeItem(spaced(KEY, space));
    } catch {
      /* No room. The password will be asked for again. */
    }
  }
}

/** Where the pass of an account is kept now. */
const isLasting = (space: string): boolean => {
  try {
    return localStorage.getItem(spaced(KEY, space)) !== null;
  } catch {
    return false;
  }
};

export interface Session {
  /** Does something that needs a pass, with a new one if the old one has run out. Throws 'ended' when there is none any more. */
  with: <T>(work: (pass: string) => Promise<T>) => Promise<T>;
}

export function createSession(api: Pick<Api, 'refresh'>, space: string): Session {
  const renew = (old: Pass): Promise<Pass> =>
    alone(spaced(KEY, space), async () => {
      const now = readPass(space);
      if (!now) throw new OnlineError('ended');
      // Another tab was faster.
      if (now.access !== old.access && now.until > Date.now()) return now;
      const next = await api.refresh(now.refresh);
      writePass(space, next, isLasting(space));
      return next;
    });
  return {
    with: async (work) => {
      let pass = readPass(space);
      if (!pass) throw new OnlineError('ended');
      if (pass.until <= Date.now()) pass = await renew(pass);
      try {
        return await work(pass.access);
      } catch (e) {
        if (!(e instanceof OnlineError) || e.why !== 'ended') throw e;
        // The clock of this device may be wrong. If the session itself is over, this says so.
        return work((await renew(pass)).access);
      }
    },
  };
}
