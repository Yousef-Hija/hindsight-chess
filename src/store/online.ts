/**
 * What the app knows about the online account of this page. The work is done in "src/online", which only loads for such an
 * account: everybody else never hears of the server, and it never hears of them.
 */
import { create } from 'zustand';
import type { Why } from '@/online/api';
import type { Driver } from '@/online/driver';
import type { Progress, Refusal } from '@/online/sync';
import { ONLINE } from '@/config/online';
import { getDb } from '@/db/db';
import { awayKey } from '@/db/marks';
import { SHARED } from '@/db/space';
import { canLock, useAccounts } from './accounts';

/**
 * `off` for an account that stays in this browser. `fine`: everything has been sent and fetched. `newer`: another device has a
 * newer version of the app, and this one can't read what it writes. `room`: this device has no space left.
 */
export type Standing = 'off' | 'busy' | 'fine' | 'newer' | 'room' | Why;

interface OnlineState {
  standing: Standing;
  /** For a round that takes a while. */
  progress: Progress | null;
  /** When everything was in step last. 0 when it hasn't been since the page opened. */
  at: number;
  /** What the account takes on the server, and what it may take. */
  bytes: number;
  most: number;
  /** Why something could not be stored there. */
  full: Refusal | null;
}

export const useOnline = create<OnlineState>(() => ({ standing: 'off', progress: null, at: 0, bytes: 0, most: 0, full: null }));

/** Browsers before about 2023 can't pack what is sent. */
function canPack(): boolean {
  try {
    return Boolean(new CompressionStream('deflate-raw') && new DecompressionStream('deflate-raw'));
  } catch {
    return false;
  }
}
/** Whether accounts can be online here at all. */
export const isOffered = (): boolean => Boolean(ONLINE.url) && canLock() && canPack();

/** The account of this page is shared between devices. */
export const isOnline = (): boolean => !!useAccounts.getState().me?.online;

let driver: Promise<Driver> | null = null;
/** Keeps the account in step from now on. Does nothing for one that stays in this browser. */
export function startOnline(): void {
  if (!isOnline() || driver) return;
  driver = import('@/online/driver').then((m) => m.startDriver());
  // Without a connection the part of the app that does this may be missing. The next visit has it.
  driver.catch(() => {
    driver = null;
    looked();
  });
}
/** The one that is running, if there is one. */
export const theDriver = (): Promise<Driver> | null => driver;
export async function stopOnline(): Promise<void> {
  const old = driver;
  driver = null;
  (await old?.catch(() => null))?.stop();
  useOnline.setState({ standing: 'off', progress: null });
}

/** Nobody should have to wait longer for a slow connection. */
const PATIENCE = 20_000;
let looked: () => void = () => {};
const first: Promise<void> = SHARED ? new Promise((done) => { looked = done; }) : Promise.resolve();
let waiting: Promise<void> | null = null;
/** Called when the first look at the server is over, whatever came of it. */
export const hasLooked = (): void => looked();
/** Resolves once it is known what other devices have done, or can't be known for now. At once where there are none. */
export const firstLook = (): Promise<void> => (waiting ??= Promise.race([first, new Promise<void>((done) => { if (SHARED) setTimeout(done, PATIENCE); else done(); })]));

/** Sends at once what has changed here. False when it has to wait for the server. */
export async function sendNow(): Promise<boolean> {
  startOnline();
  await (await driver?.catch(() => null))?.now();
  return useOnline.getState().standing === 'fine';
}
/** How many changes the server hasn't got yet. */
export const unsent = async (): Promise<number> => (await driver?.catch(() => null))?.unsent() ?? 0;

/** Whether another device has a review that isn't here yet, or a newer one. */
export const isAway = async (id: string): Promise<boolean> => isOnline() && (await (await getDb()).get('sync', awayKey(id))) !== undefined;
/** Fetches reviews from the server, if it has them. Throws when it can't be asked. */
export async function bringReviews(ids: string[]): Promise<void> {
  if (!ids.length || !isOnline()) return;
  startOnline();
  await (await driver!).bring(ids);
}
