import { useState, type ReactNode } from 'react';
import { playLabel, playMove } from '@/audio/sound';
import { claimName, dropName } from '@/store/derived';
import { useSettings } from '@/store/settings';
import { showShortcuts } from '@/store/ui';
import { Icon } from '@/ui/common/Icon';
import { Slider, Toggle } from '@/ui/common/bits';
import { CoachPicker } from '@/ui/coach/CoachPicker';
import { VoiceOptions } from '@/ui/coach/VoiceOptions';
import { LookOptions } from '@/ui/look/LookOptions';
import { VoicedCoaches } from '@/ui/voiced/VoicedCoaches';
import { About } from './options/About';
import { DataOptions } from './options/DataOptions';
import { ReviewOptions } from './options/ReviewOptions';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel p-5">
      <h2 className="mb-3 text-xl">{title}</h2>
      {children}
    </section>
  );
}

export default function OptionsScreen() {
  const s = useSettings();
  const [name, setName] = useState('');
  const [reset, setReset] = useState(false);
  return (
    <div className="mx-auto grid max-w-4xl gap-4 px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">Options</h1>
      <Section title="Board, pieces and labels"><LookOptions /></Section>
      <Section title="Coach and voice"><CoachPicker /><VoicedCoaches /><VoiceOptions /></Section>
      <Section title="Review"><ReviewOptions /></Section>
      <Section title="Sound">
        <Toggle id="sound" label="Move and label sounds" checked={s.sound} onChange={(sound) => s.set({ sound })} />
        <label className="label mt-2" htmlFor="volume">Volume</label>
        <Slider id="volume" min={0} max={1} step={0.05} value={s.volume} disabled={!s.sound} onChange={(e) => s.set({ volume: Number(e.target.value) })} onPointerUp={() => { playMove('move'); playLabel('best'); }} className="w-full" />
      </Section>
      <Section title="Your usernames">
        <p className="text-muted">Games with these names count as yours in training and insights.</p>
        <ul className="my-3 flex flex-wrap gap-2">
          {s.usernames.map((u) => (
            <li key={u} className="chip">{u}<button type="button" aria-label={`Remove ${u}`} onClick={() => void dropName(u)}><Icon name="close" size={16} /></button></li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void claimName(name); setName(''); }}>
          <input id="new-name" className="field" aria-label="Username" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn" disabled={!name.trim()}>Add</button>
        </form>
      </Section>
      <Section title="Your data"><DataOptions /></Section>
      <Section title="Keyboard">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">Press <kbd className="kbd">?</kbd> on any screen to see what the keys do there.</p>
          <button type="button" className="btn" onClick={() => showShortcuts(true)}><Icon name="keyboard" size={20} />Show the list</button>
        </div>
      </Section>
      <Section title="About"><About /></Section>
      <button type="button" className="btn btn-quiet justify-self-start" onClick={() => { s.reset(); setReset(true); }}>{reset ? 'Options are back to how they were at first' : 'Reset all options'}</button>
    </div>
  );
}
