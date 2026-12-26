/** Reads the coach aloud with the browser's own voices. Nothing is sent anywhere by this app. */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { spokenText } from '@/core/coach/say';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null);
export const canSpeak = (): boolean => synth() !== null;

export const useSpeaking = create<{ speaking: boolean }>(() => ({ speaking: false }));

/** English voices, once the browser has loaded them. */
export function useVoices(): SpeechSynthesisVoice[] {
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

function pickVoice(coach: CoachId): SpeechSynthesisVoice | null {
  const all = synth()?.getVoices() ?? [];
  const chosen = useSettings.getState().speechVoice;
  const named = chosen && all.find((v) => v.voiceURI === chosen);
  if (named) return named;
  const english = all.filter((v) => /^en/i.test(v.lang));
  for (const name of VOICES[coach].speech.prefer) {
    const hit = english.find((v) => v.name.includes(name));
    if (hit) return hit;
  }
  return english.find((v) => v.default) ?? english[0] ?? null;
}

/** Each call replaces the one before, so late events of an old one are ignored. */
let turn = 0;

export function stopSpeaking(): void {
  turn++;
  synth()?.cancel();
  if (useSpeaking.getState().speaking) useSpeaking.setState({ speaking: false });
}

/** Speaks sentence by sentence: some browsers cut off a single long text. */
export function speak(text: string, coach: CoachId): void {
  const s = synth();
  if (!s) return;
  stopSpeaking();
  const parts = spokenText(text).split(/(?<=[.!?])\s+/).filter(Boolean);
  if (!parts.length) return;
  const mine = turn;
  const { speechRate, volume } = useSettings.getState();
  const { rate, pitch } = VOICES[coach].speech;
  const voice = pickVoice(coach);
  useSpeaking.setState({ speaking: true });
  const finish = () => {
    if (mine === turn) useSpeaking.setState({ speaking: false });
  };
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? 'en-US';
    u.rate = Math.min(2, Math.max(0.5, rate * speechRate));
    u.pitch = pitch;
    u.volume = Math.max(0.2, volume);
    if (i === parts.length - 1) u.onend = finish;
    u.onerror = finish;
    s.speak(u);
  });
}
