/**
 * The natural voices on the page's side: which pack suits this device, fetching it once, and asking for sentences.
 * The voices run on this device, so what is read aloud never leaves it.
 */
import { create } from 'zustand';
import { fetchFile } from '@/core/site';
import { Dropped, VoiceDesk } from '@/core/speech/desk';
import { packFor, packNow, SAMPLE_RATE, VOICE_STORE, type Line, type PackId, type PackIndex, type VoiceReply, type VoiceRequest } from '@/core/speech/pack';
import { useSettings } from '@/store/settings';
import { claimCores, reviewing } from '@/workers/engine';
import { canThread, tryThreads } from '@/workers/threads';
import { fetchPart, openStore, partsOf } from './parts';

export type NaturalStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface NaturalState {
  /** The packs this site has. Null until asked for, and when there are none. */
  index: PackIndex | null;
  /** The site was asked and has no natural voices. */
  missing: boolean;
  /** Packs whose files are all in this browser. */
  kept: readonly PackId[];
  pack: PackId | null;
  status: NaturalStatus;
  /** Bytes fetched so far. */
  done: number;
  /** What went wrong, or changed by itself. */
  note: string | null;
}

export const useNatural = create<NaturalState>(() => ({ index: null, missing: false, kept: [], pack: null, status: 'idle', done: 0, note: null }));

const base = (): string => new URL('voices/', document.baseURI).href;
const supported = (): boolean => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof AudioContext !== 'undefined';

// ---- what there is ----

let asked: Promise<PackIndex | null> | null = null;

/** The list of packs, or null where the site was built without them. */
export function offeredVoices(): Promise<PackIndex | null> {
  asked ??= (async () => {
    if (!supported()) {
      useNatural.setState({ missing: true });
      return null;
    }
    // Which pack suits this device depends on threads, too.
    const [store] = await Promise.all([openStore(), tryThreads()]);
    const url = `${base()}index.json`;
    try {
      const res = await fetchFile(url);
      // A host that answers every address with its start page has no voices either.
      const index = res.ok ? ((await res.clone().json().catch(() => null)) as PackIndex | null) : null;
      if (index?.studio && index.light) await store?.put(url, res).catch(() => {});
      return await know(index?.studio && index.light ? index : null);
    } catch {
      const kept = await store?.match(url);
      if (!kept) asked = null;
      return know(kept ? ((await kept.json()) as PackIndex) : null, !kept);
    }
  })();
  return asked;
}

async function know(index: PackIndex | null, offline = false): Promise<PackIndex | null> {
  const kept = index ? await lookForKept(index) : [];
  useNatural.setState({ index, kept, missing: !index && !offline });
  return index;
}

/** Finds out which packs are complete here, and throws away parts of older versions. */
async function lookForKept(index: PackIndex): Promise<PackId[]> {
  const store = await openStore();
  if (!store) return [];
  const here = new Set((await store.keys()).map((r) => r.url));
  const urls = (id: PackId) => partsOf(index[id]).map(([name]) => new URL(name, base()).href);
  const wanted = new Set([`${base()}index.json`, ...urls('studio'), ...urls('light')]);
  await Promise.all([...here].filter((url) => !wanted.has(url)).map((url) => store.delete(url)));
  return (['studio', 'light'] as const).filter((id) => urls(id).every((u) => here.has(u)));
}

// ---- which one ----

const TROUBLE = 'hindsight-voice-slow';
/** Days after which something that didn't work gets another try: the device may have been busy with something else. */
const FORGIVE = 30;
const today = (): number => Math.floor(Date.now() / 86_400_000);
/**
 * What didn't work here, and on which day. "studio/3" is a pack that was too slow with three threads, "threads" means that the voices
 * only started without them. It belongs to the device, so accounts share it.
 */
const trouble = (): Record<string, number> => {
  try {
    const days = JSON.parse(localStorage.getItem(TROUBLE) ?? '{}') as Record<string, number>;
    return Object.fromEntries(Object.entries(days).filter(([, day]) => today() - day < FORGIVE));
  } catch {
    return {};
  }
};
function remember(what: string): void {
  try {
    localStorage.setItem(TROUBLE, JSON.stringify({ ...trouble(), [what]: today() }));
  } catch {
    /* it will be noticed again next time */
  }
}

/** Threads for the voices. One core is left to the page. */
const threads = (): number => (canThread() && !('threads' in trouble()) ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1);
const attempt = (id: PackId): string => `${id}/${threads()}`;

/** Phones and tablets: less memory for a page, and often a connection that is paid for by the megabyte. */
const isPhone = (): boolean => matchMedia('(pointer: coarse)').matches;

function bestPack(): PackId | null {
  const { deviceMemory: memory = 8, hardwareConcurrency: cores } = navigator as Navigator & { deviceMemory?: number };
  return packFor({ phone: isPhone(), threads: threads() > 1, cores: cores || 4, memory }, (['studio', 'light'] as const).filter((id) => attempt(id) in trouble()));
}

/** The pack to speak with now: the one for this device, or the reader's own choice. Null means the voices of the device. */
export function wantedPack(): PackId | null {
  const { voicePack } = useSettings.getState();
  if (voicePack === 'device') return null;
  return voicePack === 'auto' ? packNow(bestPack(), useNatural.getState().kept) : voicePack;
}

/** Whether a pack may be fetched without asking: not over a connection that is likely to be paid for. */
export function mayFetch(id: PackId): boolean {
  const { connection } = navigator as { connection?: { saveData?: boolean; type?: string } };
  return useNatural.getState().kept.includes(id) || !(isPhone() || connection?.saveData || connection?.type === 'cellular');
}

// ---- the worker ----

interface Running { id: PackId; worker: Worker; desk: VoiceDesk }
let running: Running | null = null;
let loading: { id: PackId; done: Promise<boolean>; stop: () => void } | null = null;

/** Time taken and time spoken since the pack was loaded, to notice a device that can't keep up. Leaves out what was made while games were being reviewed. */
let pace = { ms: 0, spoken: 0, lines: 0 };
const TOO_SLOW = 1.7;

let settle: ReturnType<typeof setTimeout> | undefined;
/** Reviews in the background step back while the voice works. They wait a moment before they return, because one sentence follows another. */
function makeRoom(busy: boolean): void {
  clearTimeout(settle);
  if (busy) claimCores(threads());
  else settle = setTimeout(() => claimCores(0), 1500);
}

function start(id: PackId, threadCount: number, onProgress: (done: number) => void): { ready: Promise<Running>; stop: () => void } {
  const worker = new Worker(new URL('../workers/voice.worker.ts', import.meta.url), { type: 'module' });
  let next = 1;
  const waiting = new Map<number, { resolve: (s: Float32Array<ArrayBuffer>) => void; reject: (e: Error) => void; alone: boolean }>();
  const send = (q: VoiceRequest) => worker.postMessage(q);
  const desk = new VoiceDesk((line: Line) => new Promise((resolve, reject) => {
    waiting.set(next, { resolve, reject, alone: !reviewing() });
    send({ kind: 'say', id: next++, ...line });
  }), makeRoom);
  const ready = new Promise<Running>((resolve, reject) => {
    const fail = (message: string, offline = false) => {
      worker.terminate();
      desk.close();
      makeRoom(false);
      for (const w of waiting.values()) w.reject(new Error(message));
      waiting.clear();
      if (running?.worker === worker) {
        running = null;
        useNatural.setState({ status: 'failed', note: message });
      }
      reject(Object.assign(new Error(message), { offline }));
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail(e.message || 'The voice stopped');
    };
    worker.onmessage = (e: MessageEvent<VoiceReply>) => {
      const m = e.data;
      if (m.kind === 'progress') onProgress(m.done);
      else if (m.kind === 'ready') resolve({ id, worker, desk });
      else if (m.kind === 'failed') fail(m.message, m.offline);
      else {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.kind === 'unsaid') return w?.reject(new Error(m.message));
        const alone = w?.alone && !reviewing();
        if (alone) pace = { ms: pace.ms + m.ms, spoken: pace.spoken + (m.samples.length / SAMPLE_RATE) * 1000, lines: pace.lines + 1 };
        w?.resolve(m.samples);
        if (alone && pace.lines === 4 && pace.ms > pace.spoken * TOO_SLOW) tooSlow(id);
      }
    };
  });
  const { index } = useNatural.getState();
  send({ kind: 'load', id, pack: index![id], base: base(), glue: new URL('engine/ort-wasm-simd-threaded.mjs', document.baseURI).href, threads: threadCount });
  return {
    ready,
    stop: () => {
      worker.terminate();
      desk.close();
      makeRoom(false);
    },
  };
}

/** This device can't keep up with a pack it was given. One the reader picked stays. */
function tooSlow(id: PackId): void {
  if (useSettings.getState().voicePack !== 'auto') return;
  remember(attempt(id));
  useNatural.setState({ note: id === 'studio' ? 'The studio voices were too slow here, so the light ones take over.' : 'The natural voices are too slow here, so the ones of this device take over.' });
  const next = wantedPack();
  if (next) void loadVoices(next);
  else closeVoices();
}

/** Gets a pack ready to speak. Resolves to false when that didn't work. */
export function loadVoices(id: PackId): Promise<boolean> {
  if (running?.id === id) return Promise.resolve(true);
  if (loading?.id === id) return loading.done;
  loading?.stop();
  let stopped = false;
  let stop = () => {};
  const mine = { id, done: Promise.resolve(false), stop: () => { stopped = true; stop(); } };
  loading = mine;
  mine.done = (async () => {
    useNatural.setState({ pack: id, status: 'loading', done: 0 });
    let problem: Error & { offline?: boolean } = new Error('This site has no natural voices');
    if (await offeredVoices()) {
      // Threads fail in some browsers that promise them.
      const many = threads();
      for (const count of new Set([many, 1])) {
        if (stopped) return false;
        try {
          const attempt = start(id, count, (done) => { if (!stopped) useNatural.setState({ done }); });
          stop = attempt.stop;
          const ready = await attempt.ready;
          if (stopped) return false;
          if (count < many) remember('threads');
          closeVoices();
          running = ready;
          pace = { ms: 0, spoken: 0, lines: 0 };
          loading = null;
          const { index } = useNatural.getState();
          useNatural.setState({ pack: id, status: 'ready', kept: index ? await lookForKept(index) : [] });
          comingNext(id);
          return true;
        } catch (e) {
          problem = e as Error;
          if (problem.offline) break;
        }
      }
    }
    if (stopped) return false;
    loading = null;
    useNatural.setState({ status: 'failed', note: problem.message });
    return false;
  })();
  return mine.done;
}

/** The small voices have spoken for this long before the large ones are fetched. */
const SETTLED_MS = 12_000;
let ahead = 0;

/** This device could do better than the pack that speaks. The better one is fetched quietly, and takes over on the next visit. */
function comingNext(id: PackId): void {
  const mine = ++ahead;
  const next = bestPack();
  if (useSettings.getState().voicePack !== 'auto' || !next || next === id) return;
  setTimeout(() => void (async () => {
    const { index } = useNatural.getState();
    const store = await openStore();
    if (!index || !store) return;
    for (const [name, size] of partsOf(index[next])) {
      if (mine !== ahead || !running || !mayFetch(next)) return;
      const url = new URL(name, base()).href;
      if (await store.match(url)) continue;
      const part = await fetchPart(url, size);
      if (mine === ahead) await store.put(url, new Response(part));
    }
  })().catch(() => {}), SETTLED_MS);
}

/** Breaks off a download. What has arrived is kept for the next try. */
export function stopLoading(): void {
  loading?.stop();
  loading = null;
  useNatural.setState(running ? { pack: running.id, status: 'ready' } : { pack: null, status: 'idle', done: 0 });
}

/** Frees the memory the voices take. */
export function closeVoices(): void {
  if (!running) return;
  running.worker.terminate();
  running.desk.close();
  makeRoom(false);
  running = null;
  useNatural.setState({ pack: null, status: 'idle', done: 0 });
}

export async function removeVoices(): Promise<void> {
  ahead++;
  stopLoading();
  closeVoices();
  if (typeof caches !== 'undefined') await caches.delete(VOICE_STORE).catch(() => false);
  asked = null;
  useNatural.setState({ kept: [], note: null });
}

/** The pack that can speak right now. */
export const readyPack = (): PackId | null => running?.id ?? null;

export const soundOf = (line: Line, urgency: number): Promise<Float32Array<ArrayBuffer>> => running?.desk.want(line, urgency) ?? Promise.reject(new Dropped());
export const dropWaiting = (): void => running?.desk.drop();
