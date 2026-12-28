/** Accounts that are online: made, opened, changed and closed at the server, and on the list of this browser. */
import { getDb, setMarking } from '@/db/db';
import { SPACE, type Account, type Face } from '@/db/space';
import { AccountError, admit, changeAccount, check, deleteAccount, fits, lockFor, mine, randomId, reload, setStay, signIn, signOut, spaceForNew, useAccounts } from '@/store/accounts';
import { startOnline, stopOnline, theDriver } from '@/store/online';
import { addressOf, codeHash, nameKey, newCode, passwordProblem, readCode, tidyName } from '../../supabase/functions/account/names';
import { api, isPassing, OnlineError, whyOf, type Entry, type Why } from './api';
import { createSession, readPass, writePass } from './session';
import { markAll } from './sync';

export { MAX_NAME, MIN_PASSWORD } from '../../supabase/functions/account/names';

const SAYS: Record<Why, string> = {
  offline: 'You are offline. Try again once the connection is back',
  unreachable: 'The server doesn\'t answer. Try again in a few minutes',
  often: 'That was tried too often. Wait a while before you try again',
  broken: 'Something went wrong on the server. Try again in a few minutes',
  ended: 'This device was signed out. Type your password again first',
  password: 'Type your password again first',
  gone: 'This account was deleted',
  wrong: 'The name or the password is not right',
  code: 'The name or the recovery code is not right',
  same: 'That is your password already. Choose a new one',
  name: 'This name can\'t be used. Choose another one',
  short: 'The password needs at least 8 characters',
  long: 'This password is too long',
  easy: 'This password is too easy to guess. Choose another one',
  taken: 'Somebody has this name already. Choose another one',
  closed: 'No new accounts can be made at the moment. Try again tomorrow',
};

/** Something that the reader should know, with the reason for the screens that can do something about it. */
export class Told extends AccountError {
  readonly why: Why;
  constructor(why: Why, text = SAYS[why]) {
    super(text);
    this.why = why;
  }
}
/** Turns whatever the server had against it into a sentence. */
async function telling<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    throw e instanceof OnlineError ? new Told(e.why) : e;
  }
}

/** Looks at a name and a password before the server does. Returns the name as it will be shown. */
function goodStart(name: string, password: string): string {
  // Throws in a browser that can't keep accounts, before there is one that nobody can open.
  changeAccount('', (a) => a);
  const clean = tidyName(name);
  if (!nameKey(clean)) throw new OnlineError('name');
  const problem = passwordProblem(password, clean);
  if (problem) throw new OnlineError(problem);
  return clean;
}

const enter = async (name: string, password: string): Promise<Entry> => api.signIn(await addressOf(name), password);

/** Signs in to an account that this browser knows. Its name may have been changed on another device. */
async function enterAgain(a: Account, password: string): Promise<Entry> {
  const user = a.online!.user;
  const tryAs = async (name: string): Promise<Entry | null> => {
    try {
      const pass = await enter(name, password);
      // Somebody else may have the old name by now.
      return pass.user === user ? pass : null;
    } catch (e) {
      if (whyOf(e) === 'wrong') return null;
      throw e;
    }
  };
  const first = await tryAs(a.name);
  if (first) return first;
  const name = await api.nameOf(user);
  const second = nameKey(name) === nameKey(a.name) ? null : await tryAs(name);
  if (!second) throw new OnlineError('wrong');
  return second;
}

/**
 * Something that gives an account a new recovery code, and signs in. If the answer to an earlier try was lost, the server has
 * done it already and refuses to do it twice. Signing in then works all the same.
 */
async function withCode(name: string, password: string, work: (hash: string) => Promise<void>): Promise<{ code: string; pass: Entry }> {
  const code = newCode();
  const hash = await codeHash(code);
  let refusal: unknown = null;
  try {
    await work(hash);
  } catch (e) {
    if (whyOf(e) !== 'taken' && whyOf(e) !== 'code') throw e;
    refusal = e;
  }
  let pass: Entry;
  try {
    pass = await enter(name, password);
  } catch (e) {
    throw refusal && whyOf(e) === 'wrong' ? refusal : e;
  }
  if (refusal) await api.setRecovery(hash, pass.access);
  return { code, pass };
}

/** From now on the server has what is here, and what is new there comes here. */
async function share(): Promise<void> {
  setMarking(true);
  const db = await getDb();
  await db.clear('sync');
  await markAll(db);
  startOnline();
}

interface Newcomer {
  pass: Entry;
  password: string;
  face: Face;
  stay: boolean;
  space: string;
  codeOpen?: boolean;
  file?: Blob;
}
/** Puts an account on the list of this browser and opens it. Returns what is left to do: nothing, or loading the page again. */
async function moveIn({ pass, password, face, stay, space, codeOpen, file }: Newcomer): Promise<() => void> {
  const lock = await lockFor(password);
  const id = randomId();
  writePass(space, pass, stay);
  const here = await admit({ id, name: pass.name, face, space, made: pass.made, seen: Date.now(), lock, stay, online: { user: pass.user, ...(codeOpen ? { codeOpen: true } : {}) } }, file);
  if (here) await share();
  return () => {
    if (codeOpen) codeIsSafe(id);
    if (!here) reload('account');
  };
}

/** Gives a device a new pass, once the password was right. */
async function renew(a: Account, pass: Entry, password: string, stay = a.stay): Promise<void> {
  const before = readPass(a.space);
  const lock = (await fits(a, password)) && a.lock ? a.lock : await lockFor(password);
  writePass(a.space, pass, stay);
  changeAccount(a.id, (x) => ({ ...x, name: pass.name, stay, lock, online: { user: pass.user, ...(x.online?.codeOpen ? { codeOpen: true } : {}) } }));
  // Nobody needs the old one any more.
  if (before && before.access !== pass.access) void api.signOut(before.access).catch(() => {});
}

// ---- ways in ----

export interface NewOnline {
  name: string;
  password: string;
  face: Face;
  stay: boolean;
  /** A file from another device, to start with. */
  file?: Blob;
}

export interface Made {
  /** To be shown once. Nobody can look it up later. */
  code: string;
  /** Goes on to the account, once the reader has kept the code. */
  open: () => void;
}

/** Makes an account at the server and opens it here. Someone who isn't signed in takes along what they did so far. */
export const createOnline = ({ name, password, face, stay, file }: NewOnline): Promise<Made> => telling(async () => {
  const clean = goodStart(name, password);
  const { code, pass } = await withCode(clean, password, (hash) => api.create(clean, password, hash));
  const known = useAccounts.getState().accounts.find((a) => a.online?.user === pass.user);
  if (known) return { code, open: () => void entranceFor(pass, password, stay).then((e) => e.enter(true)) };
  return { code, open: await moveIn({ pass, password, face, stay, space: spaceForNew(), codeOpen: true, file }) };
});

export interface Entrance {
  name: string;
  /** Somebody without an account has done something here. It can go into this one, or stay where it is. */
  question: boolean;
  enter: (along: boolean) => Promise<void>;
}

/** Whether anything was done here that someone would miss. */
async function isUsed(): Promise<boolean> {
  const db = await getDb();
  const counts = await Promise.all((['games', 'solves', 'attempts', 'runs', 'mixes', 'feats'] as const).map((s) => db.count(s)));
  return counts.some((n) => n > 0);
}

const OWN_FACE: Face = { piece: 'n', color: '#5d8a3a' };

async function entranceFor(pass: Entry, password: string, stay: boolean): Promise<Entrance> {
  const { accounts, me } = useAccounts.getState();
  const known = accounts.find((a) => a.online?.user === pass.user);
  if (known) {
    return { name: pass.name, question: false, enter: async () => {
      await renew(known, pass, password, stay);
      await signIn(known.id, password);
    } };
  }
  const used = !me && (await isUsed());
  // The picture comes with everything else.
  const open = async (along: boolean) => (await moveIn({ pass, password, face: OWN_FACE, stay, space: !me && (along || !used) ? SPACE : randomId() }))();
  return { name: pass.name, question: used, enter: open };
}

/** Signs in with a name and a password. The account opens when `enter` is called on what comes back. */
export const signInOnline = (name: string, password: string, stay: boolean): Promise<Entrance> =>
  telling(async () => entranceFor(await enter(tidyName(name), password), password, stay));

/** Sets a new password with the recovery code. That uses the code up, and a new one comes back. */
export const recover = (name: string, typed: string, password: string, stay: boolean): Promise<{ code: string; entrance: Entrance }> => telling(async () => {
  const clean = goodStart(name, password);
  const old = readCode(typed);
  if (!old) throw new OnlineError('code');
  const { code, pass } = await withCode(clean, password, (hash) => api.recover(clean, old, password, hash));
  return { code, entrance: await entranceFor(pass, password, stay) };
});

/**
 * Whether a password opens an account of this browser. Throws when it doesn't. The server is asked when this device has no
 * pass, or knows another password. Without a connection the password of this browser has to do.
 */
export const letIn = (a: Account, password: string): Promise<void> => telling(async () => {
  const right = !!a.lock && (await fits(a, password));
  if (right && readPass(a.space) && !a.online!.ended) return;
  try {
    await renew(a, await enterAgain(a, password), password);
  } catch (e) {
    const why = whyOf(e);
    // An account that was deleted elsewhere still opens here. The page then says what has become of it.
    if (right && (isPassing(why) || why === 'gone')) return;
    throw why === 'wrong' ? new AccountError('That is not the password') : e;
  }
});

// ---- the own account ----

/** Types the password once more, after the server has signed this device out. */
export const typeAgain = (password: string): Promise<void> => telling(async () => {
  const me = mine();
  try {
    await renew(me, await enterAgain(me, password), password);
  } catch (e) {
    throw whyOf(e) === 'wrong' ? new AccountError('That is not the password') : e;
  }
  startOnline();
});

/** Makes an account that has been in this browser only into one that is online. Returns its recovery code. */
export const putOnline = (name: string, old: string, password: string): Promise<string> => telling(async () => {
  const me = mine();
  await check(me, old);
  const clean = goodStart(name, password);
  const { code, pass } = await withCode(clean, password, (hash) => api.create(clean, password, hash));
  if (useAccounts.getState().accounts.some((a) => a.online?.user === pass.user)) throw new AccountError('That account is in this browser already. Sign in to it instead');
  const lock = await lockFor(password);
  writePass(me.space, pass, me.stay);
  changeAccount(me.id, (a) => ({ ...a, name: pass.name, lock, online: { user: pass.user, codeOpen: true } }));
  await share();
  return code;
});

/** The reader has kept the recovery code. */
export const codeIsSafe = (id = mine().id): void => changeAccount(id, (a) => {
  if (!a.online) return a;
  const { codeOpen: _, ...online } = a.online;
  return { ...a, online };
});

/** Renames the account on all devices. */
export const renameOnline = (name: string): Promise<void> => telling(async () => {
  const me = mine();
  const clean = tidyName(name);
  if (clean === me.name) return;
  if (!nameKey(clean)) throw new OnlineError('name');
  const shown = await createSession(api, me.space).with((pass) => api.rename(clean, pass));
  changeAccount(me.id, (a) => ({ ...a, name: shown }));
});

/** The old password proves who is asking. All other devices have to sign in again. */
export const changePassword = (old: string, next: string): Promise<void> => telling(async () => {
  const me = mine();
  const problem = passwordProblem(next, me.name);
  if (problem) throw new OnlineError(problem);
  const pass = await enterAgain(me, old).catch((e: unknown) => { throw whyOf(e) === 'wrong' ? new AccountError('That is not the password') : e; });
  await api.setPassword(next, pass.access);
  await renew(me, pass, next);
});

/** Makes a new recovery code. The one before is of no use any more. */
export const renewCode = (password: string): Promise<string> => telling(async () => {
  const me = mine();
  const pass = await enterAgain(me, password).catch((e: unknown) => { throw whyOf(e) === 'wrong' ? new AccountError('That is not the password') : e; });
  const code = newCode();
  await api.setRecovery(await codeHash(code), pass.access);
  await renew(me, pass, password);
  changeAccount(me.id, (a) => ({ ...a, online: { ...a.online!, codeOpen: true } }));
  return code;
});

/** Keeps the pass for good, or only as long as the tab is open. */
export function setStayOnline(stay: boolean): void {
  const { space } = mine();
  writePass(space, readPass(space), stay);
  setStay(stay);
}

// ---- ways out ----

const GOODBYE = 12_000;
/** Sends what is left. Returns how many documents could not be sent. */
export async function sendLast(): Promise<number> {
  const driver = await theDriver()?.catch(() => null);
  if (!driver) return (await getDb()).count('marks');
  if (await driver.unsent()) await Promise.race([driver.now(), new Promise((done) => setTimeout(done, GOODBYE))]);
  return driver.unsent();
}

/** Ends the session of this device at the server, if that works. */
async function giveBack(a: Account): Promise<void> {
  await stopOnline();
  const pass = readPass(a.space);
  writePass(a.space, null);
  if (pass) await Promise.race([api.signOut(pass.access).catch(() => {}), new Promise((done) => setTimeout(done, GOODBYE / 4))]);
}

/** Signs out. What is here stays, behind the password. */
export async function leave(): Promise<void> {
  await giveBack(mine());
  signOut();
}

/** Takes the account off this browser. On the server and on other devices it stays. */
export async function removeHere(): Promise<void> {
  const me = mine();
  await giveBack(me);
  await deleteAccount(me.id);
}

/** Deletes the account at the server and here. */
export const deleteEverywhere = (password: string): Promise<void> => telling(async () => {
  const me = mine();
  try {
    const pass = await enterAgain(me, password);
    await api.remove(pass.access);
  } catch (e) {
    const why = whyOf(e);
    if (why === 'wrong') throw new AccountError('That is not the password');
    // Another device was faster.
    if (why !== 'gone') throw e;
  }
  await stopOnline();
  await deleteAccount(me.id);
});

/** Goes on with what is here, without the server. */
export async function keepHere(): Promise<void> {
  const me = mine();
  await giveBack(me);
  setMarking(false);
  const db = await getDb();
  await db.clear('marks');
  await db.clear('sync');
  changeAccount(me.id, ({ online: _, ...a }) => a);
}
