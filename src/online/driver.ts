/** Keeps the account that is open on this page in step with the server, and tells the screens how that is going. */
import { getDb, onTouch, setMarking, type Touch } from '@/db/db';
import { spaced } from '@/db/space';
import { changeAccount, useAccounts } from '@/store/accounts';
import { hasLooked, useOnline, type Standing } from '@/store/online';
import { useSettings } from '@/store/settings';
import { api, OnlineError, whyOf } from './api';
import { KINDS } from './docs';
import { TooNew } from './pack';
import { options, optionsNow, picture } from './person';
import { refresh } from './refresh';
import { createSchedule, type Outcome } from './schedule';
import { alone, createSession, readPass, writePass, type Session } from './session';
import { createSync, type Remote, type Round } from './sync';

export interface Driver {
  session: Session;
  /** Looks at once. How that went is in `useOnline`. */
  now: () => Promise<void>;
  /** Fetches reviews. Throws an OnlineError when that doesn't work. */
  bring: (ids: string[]) => Promise<void>;
  /** How many documents haven't been sent yet. */
  unsent: () => Promise<number>;
  stop: () => void;
}

/** A phone on a plan that costs something by the megabyte. */
const isSaving = (): boolean => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Does something unless another tab is at it. */
async function ifFree(name: string, work: () => Promise<Outcome>): Promise<Outcome> {
  if (!navigator.locks) return work();
  return navigator.locks.request(name, { ifAvailable: true }, async (lock) => (lock ? work() : 'busy')) as Promise<Outcome>;
}

const isFull = (e: unknown): boolean => e instanceof Error && e.name === 'QuotaExceededError';
const standingOf = (e: unknown): Standing => (e instanceof TooNew ? 'newer' : isFull(e) ? 'room' : whyOf(e));

export function startDriver(): Driver {
  const { id, space, online } = useAccounts.getState().me!;
  const { user } = online!;
  const name = spaced('hindsight-online', space);
  const session = createSession(api, space);
  const remote: Remote = {
    pull: (since) => session.with((pass) => api.pull(since, pass)),
    fetch: (kind, ids) => session.with((pass) => api.fetch(kind, ids, pass)),
    push: (since, changes) => session.with((pass) => api.push(since, changes, pass)),
  };
  /** Tells the other tabs of this browser which entries to read again. */
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);
  const sync = getDb().then((db) => createSync({
    db, remote, kinds: { ...KINDS, settings: options, me: picture(id) },
    hooks: {
      changed: async (touched) => {
        channel?.postMessage(touched);
        await refresh(touched);
      },
      progress: (progress) => useOnline.setState({ progress }),
    },
  }));

  const wentWell = (r: Round): void => {
    const why = new Set(r.refused.values());
    useOnline.setState({ standing: 'fine', progress: null, at: Date.now(), bytes: r.bytes, most: r.most, full: why.has('full') ? 'full' : why.has('crowded') ? 'crowded' : why.has('large') ? 'large' : null });
    // The name may have been changed on another device.
    if (r.name && r.name !== useAccounts.getState().accounts.find((a) => a.id === id)?.name) changeAccount(id, (a) => ({ ...a, name: r.name }));
  };
  const wentWrong = async (e: unknown): Promise<Outcome> => {
    let standing = standingOf(e);
    // The end of a session looks the same whether the password was changed or the account was deleted.
    if (standing === 'ended') await api.nameOf(user).catch((x: unknown) => { if (whyOf(x) === 'gone') standing = 'gone'; });
    useOnline.setState({ standing, progress: null });
    if (standing === 'ended') writePass(space, null);
    if (standing === 'ended' || standing === 'password') changeAccount(id, (a) => ({ ...a, online: { ...a.online!, ended: standing === 'ended' ? 'there' : a.online!.ended ?? 'here' } }));
    return standing === 'ended' || standing === 'password' || standing === 'gone' || standing === 'newer' ? 'over' : 'failed';
  };

  let stopped = false;
  const goOn = (): boolean => !stopped && document.visibilityState === 'visible' && navigator.onLine !== false;
  /** Has the latest reviews at hand, so that they open at once and without a connection. */
  const stockUp = (): void => {
    if (isSaving()) return;
    void ifFree(`${name}-stock`, async () => {
      await (await sync).bringRecent(goOn).catch(() => {});
      return 'fine';
    });
  };

  const look = async (asked: boolean): Promise<Outcome> => {
    const work = async (): Promise<Outcome> => {
      useOnline.setState({ standing: 'busy', progress: null });
      try {
        wentWell(await (await sync).round());
        stockUp();
        return 'fine';
      } catch (e) {
        return wentWrong(e);
      }
    };
    const outcome = readPass(space) ? await (asked ? alone(name, work) : ifFree(name, work)) : wentWrong(new OnlineError('password'));
    hasLooked();
    return outcome;
  };
  const schedule = createSchedule(look);

  setMarking(true);
  onTouch((touch: Touch) => {
    channel?.postMessage([touch]);
    schedule.changed();
  });
  if (channel) channel.onmessage = (e: MessageEvent<Touch[]>) => void refresh(e.data);
  let before = optionsNow();
  const endOptions = useSettings.subscribe(() => {
    const now = optionsNow();
    if (now !== before) schedule.changed();
    before = now;
  });
  const endAccounts = useAccounts.subscribe((s, old) => {
    if (s.me?.face !== old.me?.face) schedule.changed();
    // The password was typed again, here or in another tab.
    if (old.me?.online?.ended && s.me?.online && !s.me.online.ended) void schedule.now();
  });
  void schedule.now();

  return {
    session,
    now: () => schedule.now(),
    bring: async (ids) => (await sync).bring(ids),
    unsent: async () => (await sync).unsent(),
    stop: () => {
      stopped = true;
      schedule.stop();
      onTouch(() => {});
      endOptions();
      endAccounts();
      channel?.close();
    },
  };
}
