/** The voiced coaches for Game Review: which there are, which of them this device may open, and the ones that are loaded. */
import { useEffect } from 'react';
import { openDB, type IDBPDatabase } from 'idb';
import { create } from 'zustand';
import { Clips } from '@/audio/clips';
import { Heard, LineBook, NOTHING_HEARD, type HeardData } from '@/core/coach/voiced/deal';
import { fileKey, openLock, unseal, unzip, WrongCode } from '@/core/coach/voiced/lock';
import { headLines, type CoachHead, type LockInfo, type PackEntry, type PackIndex, type PersonalityHead } from '@/core/coach/voiced/pack';
import { fetchFile } from '@/core/site';
import { spaced } from '@/db/space';
import { useSettings } from './settings';

type Bytes = Uint8Array<ArrayBuffer>;

/** One personality of a coach, as it is shown. */
export interface VoicedSide extends Pick<PersonalityHead, 'name' | 'role' | 'glow'> {
  /** The picture as a link that works on this page. */
  face: (Omit<NonNullable<PersonalityHead['picture']>, 'file' | 'kind'> & { url: string }) | null;
}

export interface VoicedCoach extends VoicedSide {
  id: string;
  pack: string;
  locked: boolean;
  /** The second personality. */
  other: VoicedSide | null;
  book: LineBook;
  heard: Heard;
  clips: Clips;
}

interface Voiced {
  /** What the app has. Null until it was looked up. */
  packs: readonly PackEntry[] | null;
  /** Locked coaches whose code was given on this device. */
  opened: readonly string[];
  coaches: Readonly<Record<string, VoicedCoach>>;
  failed: Readonly<Record<string, Failure>>;
}

/** Why a coach isn't here. `again`: another try may help. Otherwise the coach has to be chosen anew. */
export interface Failure {
  text: string;
  again: boolean;
}

export const useVoiced = create<Voiced>(() => ({ packs: null, opened: [], coaches: {}, failed: {} }));

const without = <T>(all: Readonly<Record<string, T>>, key: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key));

const urlOf = (file: string): string => new URL(`coaches/${file}`, document.baseURI).href;
async function get(file: string): Promise<Response> {
  const res = await fetchFile(urlOf(file));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return res;
}

// ---- keys ------------------------------------------------------------------------------------------

/** The names of the key store and of the store for files. */
const STORE = 'hindsight-coaches';
let base: Promise<IDBPDatabase> | null = null;
/** The key of a coach. Null when the coach was taken off this device, undefined when there never was one. */
type Kept = CryptoKey | null | undefined;
/** For browsers that don't let a page store anything: until the page closes. */
const loose = new Map<string, Kept>();
const keys = async (): Promise<IDBPDatabase> => (base ??= openDB(STORE, 1, { upgrade: (db) => void db.createObjectStore('keys') }));

const keyOf = async (pack: string): Promise<Kept> => (loose.has(pack) ? loose.get(pack) : keys().then((db) => db.get('keys', pack) as Promise<Kept>).catch(() => undefined));

async function keepKey(pack: string, key: CryptoKey | null): Promise<void> {
  loose.set(pack, key);
  await keys().then((db) => db.put('keys', key, pack)).catch(() => {});
}

let listed: Promise<readonly PackEntry[]> | null = null;
/** Reads which coaches there are, once. */
export function listCoaches(): Promise<readonly PackEntry[]> {
  if (!listed) {
    listed = (async () => {
      const { coaches } = (await (await get('index.json')).json()) as PackIndex;
      const kept = new Map<string, Kept>();
      for (const c of coaches) if (c.lock) kept.set(c.id, await keyOf(c.id));
      // A new coach behind a lock that was opened before is let in too.
      for (const { id, lock } of coaches) {
        if (!lock || kept.get(id) !== undefined) continue;
        const key = coaches.filter((c) => c.lock?.key === lock.key).map((c) => kept.get(c.id)).find(Boolean);
        if (key) await keepKey(id, key);
        kept.set(id, key);
      }
      useVoiced.setState({ packs: coaches, opened: coaches.filter((c) => kept.get(c.id)).map((c) => c.id) });
      return coaches;
    })();
    listed.catch(() => (listed = null));
  }
  return listed;
}

async function keyFrom(lock: LockInfo, code: string): Promise<CryptoKey | null> {
  try {
    const raw = await openLock(lock, code);
    const key = await fileKey(raw);
    raw.fill(0);
    return key;
  } catch (e) {
    if (e instanceof WrongCode) return null;
    throw e;
  }
}

/**
 * Opens every coach a code belongs to, for good on this device. The first new one talks in the reviews from now on, unless
 * one of them does already. Returns who was let in, or the first of several.
 */
export async function openWithCode(code: string): Promise<string> {
  const found: string[] = [];
  // Trying a code is slow, and coaches with the same code share a lock.
  const tried = new Map<string, CryptoKey | null>();
  for (const { id, lock } of await listCoaches()) {
    if (!lock) continue;
    if (!tried.has(lock.key)) tried.set(lock.key, await keyFrom(lock, code));
    const key = tried.get(lock.key);
    if (!key) continue;
    await keepKey(id, key);
    found.push(id);
  }
  if (!found.length) throw new WrongCode('This code doesn’t open a coach. Check it and try again.');
  const { opened } = useVoiced.getState();
  const first = found.find((id) => !opened.includes(id)) ?? found[0];
  useVoiced.setState((s) => ({ opened: [...new Set([...s.opened, ...found])], failed: found.reduce(without, s.failed) }));
  if (!found.includes(useSettings.getState().reviewCoach)) useSettings.getState().set({ reviewCoach: first });
  return first;
}

/** Takes a locked coach off this device: the key, the clips, and the choice. The code brings them back. */
export async function lockAgain(pack: string): Promise<void> {
  if (useSettings.getState().reviewCoach === pack) useSettings.getState().set({ reviewCoach: '' });
  const { coaches } = useVoiced.getState();
  coaches[pack]?.clips.close();
  for (const face of [coaches[pack]?.face, coaches[pack]?.other?.face]) if (face) URL.revokeObjectURL(face.url);
  loads.delete(pack);
  useVoiced.setState((s) => ({ opened: s.opened.filter((p) => p !== pack), coaches: without(s.coaches, pack), failed: without(s.failed, pack) }));
  await keepKey(pack, null);
  const store = await openStore();
  for (const r of (await store?.keys()) ?? []) if (r.url.startsWith(urlOf(`${pack}/`))) await store!.delete(r);
}

// ---- files -----------------------------------------------------------------------------------------

const openStore = (): Promise<Cache | null> => (typeof caches === 'undefined' ? Promise.resolve(null) : caches.open(STORE).catch(() => null));

/** The files of one coach: from this device if they are here, or from the website. A new version of a file has a new name, so whatever has arrived is kept. */
async function filesOf(pack: string, key: CryptoKey | null) {
  const store = await openStore();
  const folder = urlOf(`${pack}/`);
  const here = new Set((await store?.keys())?.map((r) => r.url));
  /** On their way: what is asked for twice comes once. */
  const coming = new Map<string, Promise<Bytes>>();
  const bring = async (file: string): Promise<Bytes> => {
    const url = folder + file;
    if (here.has(url)) {
      const kept = await store!.match(url);
      if (kept) return new Uint8Array(await kept.arrayBuffer());
      here.delete(url);
    }
    const bytes = new Uint8Array(await (await get(`${pack}/${file}`)).arrayBuffer());
    // A full disk is no reason to stay silent.
    if (store) void store.put(url, new Response(bytes)).then(() => here.add(url), () => {});
    return bytes;
  };
  const load = (file: string): Promise<Bytes> => {
    let bytes = coming.get(file);
    if (!bytes) coming.set(file, (bytes = bring(file).finally(() => coming.delete(file))));
    return bytes;
  };
  return {
    has: (file: string) => here.has(folder + file),
    store: async (file: string) => void (await load(file)),
    get: async (file: string): Promise<Bytes> => (key ? unseal(key, await load(file)) : load(file)),
    /** Lets go of what the present version doesn't use any more. */
    tidy: async (used: ReadonlySet<string>) => {
      for (const url of here) if (url.startsWith(folder) && !used.has(url.slice(folder.length))) await store!.delete(url);
    },
  };
}

// ---- which lines were heard ------------------------------------------------------------------------

const HEARD_KEY = spaced('hindsight-heard');
function readHeard(): Record<string, HeardData> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(HEARD_KEY) ?? '{}');
    return all && typeof all === 'object' ? (all as Record<string, HeardData>) : {};
  } catch {
    return {};
  }
}

/** What a coach has said on this device, for the next game. */
function heardOf(id: string): Heard {
  const was = readHeard()[id];
  return new Heard(was && typeof was.count === 'number' && was.groups && typeof was.groups === 'object' ? was : NOTHING_HEARD, (now) => {
    try {
      localStorage.setItem(HEARD_KEY, JSON.stringify({ ...readHeard(), [id]: now }));
    } catch {
      // Nothing can be stored here. Before the page closes no line repeats all the same.
    }
  });
}

/** Every line counts as new again. */
export function forgetHeard(): void {
  try {
    localStorage.removeItem(HEARD_KEY);
  } catch {
    // Nothing was stored.
  }
  useVoiced.setState((s) => ({ coaches: Object.fromEntries(Object.entries(s.coaches).map(([pack, c]) => [pack, { ...c, heard: heardOf(c.id) }])) }));
}

// ---- loading ---------------------------------------------------------------------------------------

const TYPES: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };
const loads = new Map<string, Promise<void>>();

/** Something the reader can do something about. */
class NotHere extends Error {}

async function fetchCoach(pack: string): Promise<VoicedCoach> {
  const entry = (await listCoaches()).find((c) => c.id === pack);
  if (!entry) throw new NotHere('This coach isn’t in the app any more.');
  const key = (entry.lock && (await keyOf(pack))) ?? null;
  if (entry.lock && !key) throw new NotHere('The coach for your reviews needs its code on this device.');
  const files = await filesOf(pack, key);
  const raw = await files.get(entry.head);
  const head = JSON.parse(new TextDecoder().decode(key ? await unzip(raw) : raw)) as CoachHead;
  const { id, other } = head;
  const lines = headLines(head);
  const pictures: string[] = [];
  const side = async ({ name, role, glow, picture }: PersonalityHead): Promise<VoicedSide> => {
    if (!picture) return { name, role, glow, face: null };
    const { file, kind, ...rest } = picture;
    pictures.push(file);
    return { name, role, glow, face: { ...rest, url: URL.createObjectURL(new Blob([await files.get(file)], { type: TYPES[kind] })) } };
  };
  const [one, two] = await Promise.all([side(head), other ? side(other) : null]);
  void files.tidy(new Set([entry.head, ...pictures, ...lines.map((l) => l.file)])).catch(() => {});
  return { ...one, pack, id, other: two, locked: key !== null, book: new LineBook(lines), heard: heardOf(id), clips: new Clips(files) };
}

/** Whoever of the two is talking. */
export const sideOf = (coach: VoicedCoach, other: boolean): VoicedSide => (other && coach.other) || coach;

/** Loads a coach, unless they are here. */
export function loadCoach(pack: string): Promise<void> {
  let load = loads.get(pack);
  if (!load) {
    load = fetchCoach(pack).then(
      (coach) => {
        if (loads.get(pack) === load) useVoiced.setState((s) => ({ coaches: { ...s.coaches, [pack]: coach }, failed: without(s.failed, pack) }));
      },
      (e) => {
        if (loads.get(pack) !== load) return;
        loads.delete(pack);
        const again = !(e instanceof NotHere);
        const text = e instanceof NotHere ? e.message : navigator.onLine === false ? 'The coach for your reviews can’t be loaded without a connection.' : 'The coach for your reviews could not be loaded.';
        useVoiced.setState((s) => ({ failed: { ...s.failed, [pack]: { text, again } } }));
      },
    );
    loads.set(pack, load);
  }
  return load;
}

/** Has the coach for reviews ready before the first review is opened. */
export function loadReviewCoach(): void {
  const { reviewCoach } = useSettings.getState();
  if (reviewCoach) void loadCoach(reviewCoach);
}

/** The voiced coach for reviews, if one is chosen. `waiting`: they will be here in a moment. `failed` says why they won't. */
export function useReviewCoach(): { pack: string; coach: VoicedCoach | null; waiting: boolean; failed: Failure | null } {
  const pack = useSettings((s) => s.reviewCoach);
  const coach = useVoiced((s) => s.coaches[pack] ?? null);
  const failed = useVoiced((s) => s.failed[pack] ?? null);
  useEffect(() => {
    if (pack) void loadCoach(pack);
  }, [pack]);
  return { pack, coach, waiting: pack !== '' && !coach && !failed, failed };
}
