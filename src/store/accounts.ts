/**
 * The accounts of this browser. Each has its own games, results and options. A password keeps others out of an account, but it
 * doesn't encrypt anything. An account can be online as well: what the server has to do with it is in "src/online/accounts.ts".
 */
import { create } from 'zustand';
import { dropSpace, leaveIn } from '@/db/db';
import { handOnOptions } from './settings';
import { loadRegistry, REGISTRY_KEY, SPACE, spaced, spaceOf, stored, type Account, type Face, type Lock, type Registry } from '@/db/space';

/** Set for as long as a tab is open, once the password was right. */
const OPEN_KEY = 'hindsight-open';
/** Where a file waits for the account that it belongs to. */
export const ARRIVAL_KEY = 'arrival';
export const MAX_NAME = 24;
export const MIN_PASSWORD = 4;

export class AccountError extends Error {}

interface AccountState extends Registry {
  /** Whoever is signed in on this page. */
  me: Account | null;
  /** The password is still missing. */
  locked: boolean;
  /** Another tab has switched to a different account since this page opened. */
  moved: boolean;
}

function session(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
const openHere = (id: string): void => {
  try {
    sessionStorage.setItem(OPEN_KEY, id);
  } catch {
    /* The password will be asked for again. */
  }
};

const closeHere = (): void => {
  try {
    sessionStorage.removeItem(OPEN_KEY);
  } catch {
    /* Nothing was stored. */
  }
};

function first(): AccountState {
  const r = loadRegistry();
  const me = r.accounts.find((a) => a.id === r.active) ?? null;
  return { ...r, me, locked: !!me?.lock && (me.online?.ended === 'there' || (!me.stay && session(OPEN_KEY) !== me.id)), moved: false };
}

export const useAccounts = create<AccountState>(first);

/** Writes the list. The newest one in the storage counts, because other tabs change it as well. */
function save(change: (r: Registry) => Registry): void {
  const next = change(loadRegistry());
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(next));
  } catch {
    throw new AccountError('This browser blocks storage, so it can\'t keep accounts');
  }
  const { me } = useAccounts.getState();
  useAccounts.setState({ ...next, me: me && (next.accounts.find((a) => a.id === me.id) ?? null) });
}
export const changeAccount = (id: string, patch: (a: Account) => Account): void => save((r) => ({ ...r, accounts: r.accounts.map((a) => (a.id === id ? patch(a) : a)) }));

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== REGISTRY_KEY && e.key !== null) return;
    const r = loadRegistry();
    const { me } = useAccounts.getState();
    const moved = spaceOf(r) !== SPACE;
    // Signing out of a locked account closes it in every tab.
    if (moved && me?.lock) return location.reload();
    // Someone who made an account in another tab has it here, too.
    useAccounts.setState({ ...r, me: r.accounts.find((a) => a.space === SPACE) ?? me, moved });
  });
}

export const randomId = (): string => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(36).padStart(2, '0')).join('');

// ---- passwords ----

/** Browsers offer this only on secure pages. */
export const canLock = (): boolean => typeof crypto !== 'undefined' && !!crypto.subtle;
const ROUNDS = 600_000;
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const text = (b: Uint8Array): string => btoa(String.fromCharCode(...b));

async function stretch(password: string, salt: Uint8Array<ArrayBuffer>, rounds: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return text(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256)));
}
export async function lockFor(password: string): Promise<Lock> {
  if (password.length < MIN_PASSWORD) throw new AccountError(`A password needs at least ${MIN_PASSWORD} characters`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: text(salt), hash: await stretch(password, salt, ROUNDS), rounds: ROUNDS };
}
/** Whether this is the password of the account, as far as this browser knows. */
export const fits = async (a: Account, password: string): Promise<boolean> => !a.lock || (await stretch(password, bytes(a.lock.salt), a.lock.rounds)) === a.lock.hash;
export async function check(a: Account, password: string): Promise<void> {
  if (!(await fits(a, password))) throw new AccountError('That is not the password');
}

// ---- in and out ----

/** Loads the page again, now in another account's part of the storage. */
export const reload = (hash: string): void => {
  location.hash = hash;
  location.reload();
};

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
function goodName(name: string, id?: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new AccountError('The account needs a name');
  if (clean.length > MAX_NAME) throw new AccountError(`A name has up to ${MAX_NAME} characters`);
  if (useAccounts.getState().accounts.some((a) => a.id !== id && same(a.name, clean))) throw new AccountError(`There is already an account named ${clean}`);
  return clean;
}

export interface NewAccount {
  name: string;
  face: Face;
  password?: string;
  stay?: boolean;
  /** A file from another device, to start with. */
  file?: Blob;
}

/**
 * Puts an account on the list and signs in to it. Someone who isn't signed in leaves their part of the storage to it, if that
 * is the one it is made for. Returns false when the page has to load again for that.
 */
export async function admit(made: Account, file?: Blob): Promise<boolean> {
  // Its bytes, because some browsers lose files that they are asked to keep.
  if (file) await leaveIn(made.space, 'meta', ARRIVAL_KEY, await file.arrayBuffer());
  const left = made.space === SPACE ? randomId() : null;
  save((r) => ({ active: made.id, guest: left ?? r.guest, accounts: [...r.accounts, made] }));
  handOnOptions(left ?? made.space);
  openHere(made.id);
  if (!left || file) return false;
  useAccounts.setState({ me: made, locked: false });
  return true;
}
/** Where a new account keeps its things: whatever was done here without an account goes along. */
export const spaceForNew = (): string => (useAccounts.getState().me ? randomId() : SPACE);

/** Makes an account that stays in this browser, and signs in to it. Returns false if the page loads again. */
export async function createAccount({ name, face, password, stay = true, file }: NewAccount): Promise<boolean> {
  const clean = goodName(name);
  const lock = password ? await lockFor(password) : undefined;
  const now = Date.now();
  if (await admit({ id: randomId(), name: clean, face, space: spaceForNew(), made: now, seen: now, stay, ...(lock ? { lock } : {}) }, file)) return true;
  reload('account');
  return false;
}

/** Opens an account of this browser. One that is online asks the server when it has to. */
export async function signIn(id: string, password = ''): Promise<void> {
  const a = useAccounts.getState().accounts.find((x) => x.id === id);
  if (!a) throw new AccountError('This account is no longer here');
  // Without a connection that part of the app may be missing. Then the password of this browser has to do.
  const online = a.online && (await import('@/online/accounts').catch(() => null));
  await (online ? online.letIn(a, password) : check(a, password));
  openHere(id);
  save((r) => ({ ...r, active: id, accounts: r.accounts.map((x) => (x.id === id ? { ...x, seen: Date.now() } : x)) }));
  if (a.space !== SPACE) return reload('');
  useAccounts.setState((s) => ({ me: s.accounts.find((x) => x.id === id) ?? null, locked: false, moved: false }));
}

export function signOut(): void {
  save((r) => ({ ...r, active: null }));
  closeHere();
  reload('account');
}

/** What an account keeps outside its storage: its options, a game against the computer, what lets it in at the server, and which lines it has heard. */
const LOOSE = ['hindsight-settings', 'hindsight-play', 'hindsight-session', 'hindsight-heard'];

/** Deletes an account from this browser, with everything in it. A locked one needs its password, unless it is the one that is open. */
export async function deleteAccount(id: string, password = ''): Promise<void> {
  const { accounts, me } = useAccounts.getState();
  const a = accounts.find((x) => x.id === id);
  if (!a) return;
  if (me?.id !== id) await check(a, password);
  await dropSpace(a.space);
  for (const name of LOOSE) if (stored(spaced(name, a.space)) !== null) localStorage.removeItem(spaced(name, a.space));
  save((r) => ({ ...r, active: r.active === id ? null : r.active, accounts: r.accounts.filter((x) => x.id !== id) }));
  if (a.space !== SPACE) return;
  closeHere();
  reload('account');
}

// ---- changing one's own ----

export const mine = (): Account => {
  const { me } = useAccounts.getState();
  if (!me) throw new AccountError('Nobody is signed in');
  return me;
};
export function rename(name: string): void {
  const { id } = mine();
  const clean = goodName(name, id);
  changeAccount(id, (a) => ({ ...a, name: clean }));
}
export const setFace = (face: Face): void => changeAccount(mine().id, (a) => ({ ...a, face }));
export const setStay = (stay: boolean): void => changeAccount(mine().id, (a) => ({ ...a, stay }));

/** Sets a password, or takes it away with an empty one. The old one has to be right. */
export async function setPassword(old: string, next: string): Promise<void> {
  const me = mine();
  await check(me, old);
  const lock = next ? await lockFor(next) : undefined;
  openHere(me.id);
  changeAccount(me.id, ({ lock: _, ...a }) => ({ ...a, ...(lock ? { lock } : {}) }));
}
