/** Talks to the server: signing in and out at Supabase Auth, the function that looks after accounts, and the documents. */
import { ONLINE } from '@/config/online';
import type { Doc, Portion, Sent } from './sync';

/** Why something didn't work, in one word. The screens have sentences for it. */
export type Why =
  // The network, the server, or too many requests.
  | 'offline' | 'unreachable' | 'often' | 'broken'
  // This device was signed out, the account is no more, or the password has to be typed once more.
  | 'ended' | 'gone' | 'password'
  // What was typed.
  | 'wrong' | 'code' | 'same' | 'name' | 'short' | 'long' | 'easy' | 'taken' | 'closed';

export class OnlineError extends Error {
  readonly why: Why;
  constructor(why: Why, detail: string = why) {
    super(detail);
    this.why = why;
  }
}

export const whyOf = (e: unknown): Why => (e instanceof OnlineError ? e.why : 'broken');
/** Nobody did anything wrong, and later it may work. */
export const isPassing = (why: Why): boolean => why === 'offline' || why === 'unreachable' || why === 'often' || why === 'broken';

/** What a device needs to be let in. */
export interface Pass {
  /** The id of the account. */
  user: string;
  /** Good for an hour, and `until` when by the clock of this device. */
  access: string;
  until: number;
  /** Good for the next one. */
  refresh: string;
}

/** What a sign-in brings besides: the name as its owner writes it, and when the account was made. */
export interface Entry extends Pass {
  name: string;
  made: number;
}

export interface Server {
  url: string;
  /** Public, like the address. */
  key: string;
  /** Where the function runs. */
  region?: string;
  fetch: typeof fetch;
}

const PATIENCE = 25_000;
/** A new one is asked for a little early. */
const EARLY = 60_000;

const OF_THE_FUNCTION = new Set<string>(['name', 'short', 'long', 'easy', 'ended', 'code', 'password', 'taken', 'gone', 'often', 'closed'] satisfies Why[]);

// Every answer has a shape of its own.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any;
interface Reply {
  status: number;
  data: Data;
}

export function createApi({ url, key, region, fetch: ask }: Server) {
  // The app asks the function once, and the function asks the database several times. So the way between those two should be short.
  const accounts = `/functions/v1/account${region ? `?forceFunctionRegion=${region}` : ''}`;
  const send = async (method: string, path: string, body?: object, pass?: string): Promise<Reply> => {
    try {
      const r = await ask(url + path, {
        method, headers: { apikey: key, 'content-type': 'application/json', ...(pass ? { authorization: `Bearer ${pass}` } : {}) }, body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(PATIENCE), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      });
      const text = await r.text();
      let data: Data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        /* Not from the app's side of the server. The status says enough. */
      }
      return { status: r.status, data };
    } catch {
      // A project that is asleep looks the same as no connection at all.
      throw new OnlineError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable');
    }
  };
  const failed = (r: Reply): never => {
    throw new OnlineError(r.status === 429 ? 'often' : r.status >= 500 ? 'unreachable' : 'broken', `${r.status} ${JSON.stringify(r.data)?.slice(0, 200)}`);
  };
  const passFrom = (r: Reply): Pass => ({ user: r.data.user.id as string, access: r.data.access_token as string, refresh: r.data.refresh_token as string, until: Date.now() + (r.data.expires_in as number) * 1000 - EARLY });

  const account = async (what: object, pass?: string): Promise<Data> => {
    const r = await send('POST', accounts, what, pass);
    if (r.status === 200) return r.data;
    const why = r.data?.error as unknown;
    if (typeof why === 'string' && OF_THE_FUNCTION.has(why)) throw new OnlineError(why as Why);
    return failed(r);
  };
  const rpc = async (name: string, args: object, pass: string): Promise<Data> => {
    const r = await send('POST', `/rest/v1/rpc/hindsight_${name}`, args, pass);
    // Its hour is over, or the clock of this device is wrong.
    if (r.status === 401) throw new OnlineError('ended', 'expired');
    if (r.status !== 200) return failed(r);
    const why = r.data?.error as unknown;
    if (why === 'gone' || why === 'ended' || why === 'password') throw new OnlineError(why);
    return r.data;
  };

  return {
    /** `address` is made from the name. */
    signIn: async (address: string, password: string): Promise<Entry> => {
      const r = await send('POST', '/auth/v1/token?grant_type=password', { email: address, password });
      if (r.status === 200) return { ...passFrom(r), name: String(r.data.user.user_metadata?.name ?? ''), made: Date.parse(r.data.user.created_at as string) || Date.now() };
      if (r.data?.error_code === 'invalid_credentials') throw new OnlineError('wrong');
      return failed(r);
    },
    refresh: async (token: string): Promise<Pass> => {
      const r = await send('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: token });
      if (r.status === 200) return passFrom(r);
      if (r.status >= 400 && r.status < 429) throw new OnlineError('ended');
      return failed(r);
    },
    /** Ends the session of this device. */
    signOut: async (pass: string): Promise<void> => void (await send('POST', '/auth/v1/logout?scope=local', undefined, pass)),
    /** Signs all other devices out. */
    setPassword: async (password: string, pass: string): Promise<void> => {
      const r = await send('PUT', '/auth/v1/user', { password }, pass);
      if (r.status === 200) return;
      const code = r.data?.error_code as unknown;
      if (code === 'same_password') throw new OnlineError('same');
      if (code === 'weak_password') throw new OnlineError('easy');
      if (r.status === 401 || r.status === 403) throw new OnlineError('ended');
      failed(r);
    },
    create: (name: string, password: string, recovery: string): Promise<void> => account({ do: 'create', name, password, recovery }),
    recover: (name: string, code: string, password: string, recovery: string): Promise<void> => account({ do: 'recover', name, code, password, recovery }),
    nameOf: async (id: string): Promise<string> => (await account({ do: 'name', id })).name as string,
    rename: async (name: string, pass: string): Promise<string> => (await account({ do: 'rename', name }, pass)).name as string,
    remove: (pass: string): Promise<void> => account({ do: 'delete' }, pass),
    setRecovery: (recovery: string, pass: string): Promise<void> => rpc('recovery', { recovery }, pass),

    pull: (since: number, pass: string): Promise<Portion> => rpc('pull', { since }, pass),
    fetch: async (kind: string, ids: string[], pass: string): Promise<(Doc & { d: string })[]> => (await rpc('fetch', { kind, ids }, pass)).docs,
    push: async (since: number, changes: object[], pass: string): Promise<Sent | null> => {
      const r = await rpc('push', { since, changes }, pass);
      return r.error === 'behind' ? null : r;
    },
  };
}

export type Api = ReturnType<typeof createApi>;

/** The server of this app. */
export const api: Api = createApi({ ...ONLINE, fetch: (...a) => fetch(...a) });
