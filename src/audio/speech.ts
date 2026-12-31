/**
 * Lets the coach talk: with a natural voice that runs on this device, with the voices the device brings along, or with
 * recordings. Nothing is sent anywhere.
 */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { spokenText } from '@/core/coach/say';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { fetchFile } from '@/core/site';
import { lineFor, playRate, SAMPLE_RATE, type Line, type PackId } from '@/core/speech/pack';
import { pauseAfter, pieces, sayable } from '@/core/speech/words';
import { useSettings } from '@/store/settings';
import { closeVoices, dropWaiting, loadVoices, mayFetch, offeredVoices, readyPack, soundOf, stopLoading, useNatural, wantedPack } from './natural';
import { audioContext } from './sound';

export interface Speaking {
  /** A text is being read, or its first words are being prepared. */
  speaking: boolean;
  /** Words can be heard right now. */
  sounding: boolean;
  /** Who talks: one of the ten, or the id of a voiced coach. */
  coach: string | null;
  /** Browsers don't let a page make sound before the first tap or key. */
  blocked: boolean;
}

export const useSpeaking = create<Speaking>(() => ({ speaking: false, sounding: false, coach: null, blocked: false }));

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null);

/** English voices of the device, once the browser has loaded them. */
export function useDeviceVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const read = () => setVoices(s.getVoices().filter((v) => /^en/i.test(v.lang)));
    read();
    s.addEventListener?.('voiceschanged', read);
    return () => s.removeEventListener?.('voiceschanged', read);
  }, []);
  return voices;
}

/**
 * How a text would be read now. `fetch`: with a natural voice that is still on its way. `ask`: with one that is worth
 * a question first, because of its size.
 */
export type Way = 'natural' | 'fetch' | 'ask' | 'device' | 'none';

function wayNow(): Way {
  const { missing, status } = useNatural.getState();
  const pack = wantedPack();
  if (pack && !missing && status !== 'failed') {
    if (readyPack() === pack) return 'natural';
    return status === 'loading' || mayFetch(pack) ? 'fetch' : 'ask';
  }
  return synth() ? 'device' : 'none';
}

export function useWay(): Way {
  // Not the bytes that come in, or every screen with a coach would be drawn again for each of them.
  useNatural((s) => `${s.missing} ${s.status} ${s.pack} ${s.kept.join()}`);
  useSettings((s) => s.voicePack);
  return wayNow();
}

/** Each place the coach talks in has a switch of its own. */
export type Place = 'review' | 'play' | 'puzzles';
export const SWITCH = { review: 'speech', play: 'speechPlay', puzzles: 'speechPuzzles' } as const;
const talks = (s: { speech: boolean; speechPlay: boolean; speechPuzzles: boolean }): boolean => s.speech || s.speechPlay || s.speechPuzzles;

/** Each text replaces the one before, so whatever still arrives for an old one is ignored. */
let turn = 0;
/** Tells whoever asked for the text how it ended. */
let settle: ((whole: boolean) => void) | null = null;
/** Said as soon as the browser allows sound. */
let held: { begin: () => void; turn: number } | null = null;
/** What is sounding, each with a loudness of its own to fade it out. */
const sources = new Map<AudioBufferSourceNode, GainNode>();
/** Cut off in the middle of a wave, a voice would click. This is too short to hear. */
const FADE = 0.01;
/** When the last one that was cut off is silent, on the clock of the audio context. */
let silentAt = 0;
/** Browsers forget an utterance that nobody holds, and with it the news that it is over. */
let utterance: SpeechSynthesisUtterance | null = null;
let silencedAt = -Infinity;

export function stopSpeaking(): void {
  turn++;
  held = null;
  dropWaiting();
  for (const [source, gain] of sources) {
    const now = source.context.currentTime;
    gain.gain.setValueAtTime(1, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE);
    source.stop(now + FADE);
    silentAt = now + FADE;
  }
  sources.clear();
  if (utterance) {
    utterance = null;
    synth()?.cancel();
    silencedAt = performance.now();
  }
  const { speaking, blocked } = useSpeaking.getState();
  if (speaking || blocked) useSpeaking.setState({ speaking: false, sounding: false, coach: null, blocked: false });
  end(false);
}

function end(whole: boolean): void {
  const told = settle;
  settle = null;
  told?.(whole);
}

function over(mine: number, whole = true): void {
  if (mine !== turn) return;
  useSpeaking.setState({ speaking: false, sounding: false, coach: null });
  end(whole);
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Says a text instead of whatever is being said. Resolves to true when it was heard to the end. */
export function speak(text: string, coach: CoachId): Promise<boolean> {
  stopSpeaking();
  return new Promise((resolve) => {
    settle = resolve;
    begin(text, coach, turn);
  });
}

function begin(text: string, coach: CoachId, mine: number): void {
  const parts = pieces(sayable(spokenText(text)));
  const way = wayNow();
  if (!parts.length || way === 'ask' || way === 'none') over(mine, false);
  else if (way === 'natural') void playNatural(text, parts, coach, mine);
  else if (way === 'device') playDevice(parts, coach, mine);
  // Playing through the game doesn't wait for a download. The words follow if they still fit.
  else void fetchThenSay(text, coach, mine);
}

async function fetchThenSay(text: string, coach: CoachId, mine: number): Promise<void> {
  // Which voices to take depends on those that are here already.
  await offeredVoices();
  if (mine !== turn) return;
  const pack = wantedPack();
  if (pack) await loadVoices(pack);
  if (mine !== turn) return;
  if (wayNow() === 'fetch') over(mine, false);
  else begin(text, coach, mine);
}

/** Has the next texts ready, so they start without a pause. */
export function prepare(texts: readonly string[], coach: CoachId): void {
  const pack = readyPack();
  if (!pack || pack !== wantedPack()) return;
  let urgency = 100;
  for (const text of texts) for (const p of pieces(sayable(spokenText(text)))) void soundOf(lineOf(p, coach, pack), urgency++).catch(() => {});
}

// ---- natural voices ----

const lineOf = (text: string, coach: CoachId, pack: PackId): Line => lineFor(text, VOICES[coach].speech[pack], pack, useSettings.getState().speechRate);

let output: { gain: GainNode; meter: AnalyserNode } | null = null;
function voiceOutput(ac: AudioContext): GainNode {
  if (!output) {
    const gain = ac.createGain();
    const meter = ac.createAnalyser();
    meter.fftSize = 512;
    gain.connect(meter).connect(ac.destination);
    output = { gain, meter };
  }
  output.gain.gain.value = useSettings.getState().speechVolume;
  return output.gain;
}

/** True once sound can be heard. */
async function awake(ac: AudioContext): Promise<boolean> {
  if (ac.state !== 'running') await Promise.race([ac.resume().catch(() => {}), wait(300)]);
  if ((ac.state as string) !== 'running') return false;
  // An iPhone's silent switch mutes pages, unless they say that sound is the point.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session && session.type !== 'playback') session.type = 'playback';
  return true;
}

/** Waits for a tap or a key, and then says it. */
function hold(begin: () => void, mine: number): void {
  if (mine !== turn) return;
  held = { begin, turn: mine };
  useSpeaking.setState({ speaking: false, sounding: false, coach: null, blocked: true });
}

/** Lets a sound begin, never before the last one is silent. */
function sound(ac: AudioContext, buffer: AudioBuffer, { at = 0, rate = 1, ended }: { at?: number; rate?: number; ended?: () => void } = {}): void {
  const source = ac.createBufferSource();
  const gain = ac.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(gain).connect(voiceOutput(ac));
  source.onended = () => {
    sources.delete(source);
    ended?.();
  };
  source.start(Math.max(at, silentAt));
  sources.set(source, gain);
  if (!useSpeaking.getState().sounding) useSpeaking.setState({ sounding: true });
}

async function playNatural(text: string, parts: string[], coach: CoachId, mine: number): Promise<void> {
  const ac = audioContext();
  const pack = readyPack();
  if (!ac || !pack) return over(mine, false);
  useSpeaking.setState({ speaking: true, sounding: false, coach });
  const sounds = parts.map((p, i) => soundOf(lineOf(p, coach, pack), i));
  for (const s of sounds) s.catch(() => {});
  try {
    if (!(await awake(ac))) return hold(() => begin(text, coach, turn), mine);
    const rate = playRate(VOICES[coach].speech[pack]);
    let free = 0;
    for (let i = 0; i < parts.length; i++) {
      const samples = await sounds[i];
      if (mine !== turn) return;
      if (!samples.length) continue;
      const buffer = ac.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      const at = Math.max(ac.currentTime + 0.03, free);
      sound(ac, buffer, { at, rate });
      free = at + buffer.duration / rate + pauseAfter(parts[i]);
    }
    await wait(Math.max(0, free - ac.currentTime) * 1000);
    over(mine);
  } catch {
    // The voice broke off: go on without it.
    over(mine, false);
  }
}

/** How wide the speaker's mouth is open, from 0 to 1. */
export function mouth(): number {
  if (!useSpeaking.getState().sounding) return 0;
  // The device's voices don't tell, so the mouth follows a made-up rhythm.
  if (!sources.size || !output) return utterance ? Math.abs(Math.sin(performance.now() / 95) * Math.sin(performance.now() / 260)) : 0;
  const wave = new Float32Array(output.meter.fftSize);
  output.meter.getFloatTimeDomainData(wave);
  const level = Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
  return Math.min(1, level / Math.max(0.05, 0.23 * useSettings.getState().speechVolume));
}

// ---- the device's voices ----

function pickVoice(coach: CoachId): SpeechSynthesisVoice | null {
  const all = synth()?.getVoices() ?? [];
  const chosen = useSettings.getState().speechVoice;
  const named = chosen && all.find((v) => v.voiceURI === chosen);
  if (named) return named;
  const english = all.filter((v) => /^en/i.test(v.lang));
  for (const name of VOICES[coach].speech.device.prefer) {
    const hit = english.find((v) => v.name.includes(name));
    if (hit) return hit;
  }
  return english.find((v) => v.default) ?? english[0] ?? null;
}

/** A voice that hasn't begun after this long never will. */
const DEAF_MS = 4000;
/** Some browsers lose what is said right after they were told to be quiet. */
const SETTLE_MS = 120;

/** Sentence by sentence: some browsers cut off a long text, and some never say that they are done. */
function playDevice(parts: string[], coach: CoachId, mine: number): void {
  const s = synth()!;
  const { speechRate, speechVolume } = useSettings.getState();
  const { rate, pitch } = VOICES[coach].speech.device;
  useSpeaking.setState({ speaking: true, sounding: false, coach });
  let i = 0;
  const next = () => {
    if (mine !== turn) return;
    if (i >= parts.length) {
      utterance = null;
      return over(mine);
    }
    const part = parts[i++];
    const u = new SpeechSynthesisUtterance(part);
    utterance = u;
    const voice = pickVoice(coach);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? 'en-US';
    u.rate = Math.min(2, Math.max(0.5, rate * speechRate));
    u.pitch = pitch;
    u.volume = Math.min(1, speechVolume);
    let watch = 0;
    let done = false;
    const go = (heard: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(watch);
      if (heard) return next();
      if (mine === turn) stopSpeaking();
    };
    u.onstart = () => {
      if (mine !== turn || done) return;
      useSpeaking.setState({ sounding: true });
      clearTimeout(watch);
      watch = window.setTimeout(() => go(true), 4000 + (part.length * 110) / u.rate);
    };
    u.onend = () => go(true);
    u.onerror = () => go(false);
    watch = window.setTimeout(() => go(false), DEAF_MS);
    s.speak(u);
    s.resume?.();
  };
  setTimeout(next, Math.max(0, silencedAt + SETTLE_MS - performance.now()));
}

// ---- samples ----

const samples = new Map<string, Promise<ArrayBuffer>>();

/** A coach says hello: with a recording as long as the voice itself hasn't been fetched. */
export async function introduce(coach: CoachId): Promise<void> {
  const pack = wantedPack();
  const { intro } = VOICES[coach];
  if (!pack || useNatural.getState().missing || readyPack() === pack) return void speak(intro, coach);
  stopSpeaking();
  const mine = turn;
  const ac = audioContext();
  if (!ac) return;
  useSpeaking.setState({ speaking: true, sounding: false, coach });
  try {
    const file = `samples/${pack}/${coach}.mp3`;
    let sample = samples.get(file);
    if (!sample) {
      sample = fetchFile(new URL(file, document.baseURI)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${file}: ${r.status}`))));
      samples.set(file, sample);
      sample.catch(() => samples.delete(file));
    }
    const heard = await awake(ac);
    const buffer = await ac.decodeAudioData((await sample).slice(0));
    if (mine !== turn || !heard) return over(mine);
    sound(ac, buffer, { ended: () => over(mine) });
  } catch {
    over(mine);
  }
}

// ---- recordings ----

/**
 * Plays a recording instead of whatever is being said. `rest`: while somebody skips through a game, the words wait this many
 * milliseconds for them to stop. `started` is called once it can be heard. Resolves to true when it was heard to the end.
 */
export function playClip(clip: () => Promise<AudioBuffer>, coach: string, { rest = 0, started }: { rest?: number; started?: () => void } = {}): Promise<boolean> {
  stopSpeaking();
  const mine = turn;
  const play = async (): Promise<void> => {
    if (mine !== turn) return;
    const ac = audioContext();
    if (!ac) return over(mine, false);
    useSpeaking.setState({ speaking: true, coach, blocked: false });
    try {
      const coming = clip();
      if (!(await awake(ac))) {
        coming.catch(() => {});
        return hold(() => void play(), mine);
      }
      const buffer = await coming;
      if (mine !== turn) return;
      sound(ac, buffer, { ended: () => over(mine) });
      started?.();
    } catch {
      over(mine, false);
    }
  };
  useSpeaking.setState({ speaking: true, sounding: false, coach });
  return new Promise((resolve) => {
    settle = resolve;
    if (rest) setTimeout(() => void play(), rest);
    else void play();
  });
}

// ---- for the screens ----

/** How many things on top of the page want the page itself to be quiet. */
const useQuiet = create<{ hushed: number }>(() => ({ hushed: 0 }));

export const useHushed = (): boolean => useQuiet((s) => s.hushed > 0);

/** Holds back whatever the page would read, until the returned function is called. */
export function hush(): () => void {
  useQuiet.setState((s) => ({ hushed: s.hushed + 1 }));
  return () => useQuiet.setState((s) => ({ hushed: s.hushed - 1 }));
}

/** Fetches the voice the reader just agreed to. */
export function fetchVoice(): void {
  const pack = wantedPack();
  if (pack) void loadVoices(pack);
}

/**
 * Reads a text as soon as it is on the screen, if the reader wants that, and stops when it is gone. `next` are texts
 * likely to follow. `key` tells two moments apart that have the same words.
 */
export function useReadAloud(text: string | null, place: Place, { key = '', delay = 350, next = [], coach: speaker }: { key?: string | number; delay?: number; next?: readonly (string | undefined)[]; coach?: CoachId } = {}): void {
  const switched = useSettings((s) => s[SWITCH[place]]);
  const hushed = useHushed();
  const on = switched && !hushed;
  const chosen = useSettings((s) => s.coach);
  const coach = speaker ?? chosen;
  const way = useWay();
  const after = next.filter(Boolean).join('\n');
  useEffect(() => {
    if (!on || !text) return;
    prepare([text], coach);
    // The move and the sound of its label get a moment of their own.
    const t = setTimeout(() => {
      void speak(text, coach);
      if (after) prepare(after.split('\n'), coach);
    }, delay);
    return () => {
      clearTimeout(t);
      stopSpeaking();
    };
  }, [on, text, coach, way, key, delay, after]);
}

/** A tap or a key lets the page make sound. Whatever was waiting for that is said now. */
function unlock(): void {
  if (!talks(useSettings.getState()) && !held) return;
  const ac = audioContext();
  if (!ac || ac.state === 'running') return;
  void ac.resume().then(() => {
    if (held?.turn !== turn) return;
    const { begin: again } = held;
    held = null;
    useSpeaking.setState({ blocked: false });
    again();
  }).catch(() => {});
}
if (typeof document !== 'undefined') for (const event of ['pointerup', 'touchend', 'keydown']) document.addEventListener(event, unlock, { capture: true, passive: true });

useSettings.subscribe((s, was) => {
  if (output) output.gain.gain.value = s.speechVolume;
  if (talks(s) === talks(was) && s.voicePack === was.voicePack) return;
  // A silent coach needs no memory, and no download.
  if (!talks(s) || !wantedPack()) {
    stopSpeaking();
    stopLoading();
    closeVoices();
  }
});
