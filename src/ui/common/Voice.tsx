/** Everything on the screen that has to do with the coach's voice: its switch, and a line that says where the voice is. */
import { useEffect } from 'react';
import { offeredVoices, stopLoading, useNatural, wantedPack } from '@/audio/natural';
import { fetchVoice, introduce, stopSpeaking, SWITCH, useSpeaking, useWay, type Place } from '@/audio/speech';
import { VOICES, type CoachId } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';
import { Icon } from './Icon';
import { Progress } from './bits';

export const megabytes = (bytes: number): string => `${Math.round(bytes / 1e6)} MB`;

const LABEL: Record<Place, [on: string, off: string]> = {
  review: ['Read comments aloud', 'Stop reading comments aloud'], play: ['Let the coach talk', 'Mute the coach'], puzzles: ['Let the coach talk', 'Mute the coach'],
};

/** No voice anywhere, and no more questions about it. */
function silence(): void {
  stopSpeaking();
  stopLoading();
  useSettings.getState().set({ speech: false, speechPlay: false, speechPuzzles: false });
}

/** Turns the coach's voice on and off in one place. */
export function SpeechButton({ place }: { place: Place }) {
  const on = useSettings((s) => s[SWITCH[place]]);
  const way = useWay();
  if (way === 'none') return null;
  const label = LABEL[place][on ? 1 : 0];
  const flip = () => {
    if (on) stopSpeaking();
    useSettings.getState().set({ [SWITCH[place]]: !on });
  };
  return <button type="button" className="btn btn-quiet btn-icon" aria-label={label} title={label} onClick={flip}><Icon name={on ? 'sound' : 'mute'} size={21} /></button>;
}

/** Where the voice is when it isn't ready: worth a question, on its way, or waiting for a tap. Nothing while all is well. `wanted` stands in for the switch of the place. */
export function VoiceStatus({ place, id, wanted }: { place: Place; id?: CoachId; wanted?: boolean }) {
  const allowed = useSettings((s) => s[SWITCH[place]]);
  const on = wanted ?? allowed;
  const chosen = useSettings((s) => s.coach);
  const way = useWay();
  const { index, status, done, note } = useNatural();
  const blocked = useSpeaking((s) => s.blocked);
  useEffect(() => { if (on) void offeredVoices(); }, [on]);
  if (!on) return null;
  const coach = id ?? chosen;
  const { name } = VOICES[coach];
  const pack = wantedPack();
  const size = pack && index ? index[pack].bytes : 0;
  const box = 'mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-raised px-3 py-2 text-sm';
  if (way === 'ask' && size > 0)
    return (
      <div className={box}>
        <button type="button" className="btn min-h-9! px-3!" onClick={() => { fetchVoice(); void introduce(coach); }}><Icon name="sound" size={17} />Hear {name}, {megabytes(size)}</button>
        <button type="button" className="btn btn-quiet min-h-9! px-2!" onClick={silence}>No, thanks</button>
        <span className="text-muted">A natural voice for every coach. It is fetched once and stays on this device.</span>
      </div>
    );
  if (way === 'fetch' && status === 'loading' && size > 0)
    return (
      <div className={box} role="status">
        <span className="whitespace-nowrap">{name}'s voice is {done < size ? 'on its way' : 'nearly ready'}</span>
        <span className="min-w-16 flex-1"><Progress value={done / size} label="Voice download" /></span>
        <span className="num text-muted">{Math.floor((100 * done) / size)}% of {megabytes(size)}</span>
        <button type="button" className="btn btn-quiet btn-icon min-h-8! w-8!" aria-label="Stop the download" title="Stop the download" onClick={silence}><Icon name="close" size={16} /></button>
      </div>
    );
  if (blocked) return <button type="button" className="btn mt-2.5 w-full"><Icon name="sound" size={18} />Tap to hear {name}</button>;
  if (note)
    return (
      <div className={box} role="status">
        <span className="min-w-40 flex-1">{note}{/[.!?]$/.test(note) ? '' : '.'}</span>
        {status === 'failed' && <button type="button" className="btn min-h-9! px-3!" onClick={() => { useNatural.setState({ status: 'idle', note: null }); fetchVoice(); }}>Try again</button>}
        <button type="button" className="btn btn-quiet btn-icon min-h-8! w-8!" aria-label="Hide this" onClick={() => useNatural.setState({ note: null })}><Icon name="close" size={16} /></button>
      </div>
    );
  return null;
}
