import { useEffect, useState } from 'react';
import { offeredVoices, removeVoices, useNatural, wantedPack } from '@/audio/natural';
import { stopSpeaking, useDeviceVoices, useWay } from '@/audio/speech';
import { useSettings, type SettingsData } from '@/store/settings';
import { megabytes, VoiceStatus } from '@/ui/common/Voice';
import { Slider, Toggle } from '@/ui/common/bits';

/** When the coaches talk, with which voices, how fast and how loud. */
export function VoiceOptions() {
  const s = useSettings();
  const way = useWay();
  const { index, missing, kept, pack } = useNatural();
  const own = useDeviceVoices();
  const [removed, setRemoved] = useState(false);
  useEffect(() => void offeredVoices(), []);
  const wanted = s.speech || s.speechPlay || s.speechPuzzles;
  const natural = wantedPack();
  if (way === 'none') return <p className="mt-3 text-sm text-muted">This browser can't read aloud.</p>;
  const size = (id: 'studio' | 'light') => (index ? `, ${megabytes(index[id].bytes)}` : '');
  const inUse = { studio: 'the studio voices', light: 'the light voices' };
  return (
    <div className="mt-4">
      <Toggle id="speech" label="Read comments aloud" hint="In reviews and in the story of a game" checked={s.speech} onChange={(speech) => { stopSpeaking(); s.set({ speech }); }} />
      <Toggle id="speech-play" label="Talk during a game" hint="What your opponent has to say about your moves" checked={s.speechPlay} onChange={(speechPlay) => { stopSpeaking(); s.set({ speechPlay }); }} />
      <Toggle id="speech-puzzles" label="Talk in puzzles" hint="Hints, and a word when you have solved one" checked={s.speechPuzzles} onChange={(speechPuzzles) => { stopSpeaking(); s.set({ speechPuzzles }); }} />
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {!missing && (
          <label><span className="label">Voices</span>
            <select className="field" value={s.voicePack} onChange={(e) => { stopSpeaking(); s.set({ voicePack: e.target.value as SettingsData['voicePack'] }); }}>
              <option value="auto">Best for this device</option>
              <option value="studio">Studio: natural and lively{size('studio')}</option>
              <option value="light">Light: natural and small{size('light')}</option>
              <option value="device">Built into this device</option>
            </select>
          </label>
        )}
        {(missing || natural === null) && (
          <label><span className="label">Voice of this device</span>
            <select className="field" value={own.some((v) => v.voiceURI === s.speechVoice) ? s.speechVoice : ''} onChange={(e) => s.set({ speechVoice: e.target.value })}>
              <option value="">Match the coach</option>
              {own.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
            </select>
          </label>
        )}
        <label><span className="label">Speed <span className="num font-normal text-muted">{s.speechRate.toFixed(1)}×</span></span>
          <Slider min={0.6} max={1.6} step={0.1} value={s.speechRate} onChange={(e) => s.set({ speechRate: Number(e.target.value) })} className="h-10 w-full" />
        </label>
        <label><span className="label">Loudness</span>
          <Slider min={0.1} max={1} step={0.05} value={s.speechVolume} onChange={(e) => s.set({ speechVolume: Number(e.target.value) })} className="h-10 w-full" />
        </label>
      </div>
      {!missing && natural && (
        <div className="mt-3 text-sm text-muted">
          <p>The natural voices run on this device. What they read is never sent anywhere.{pack && way === 'natural' ? ` You hear ${inUse[pack]}.` : ''}</p>
          <VoiceStatus place="review" wanted={wanted} />
          {kept.length > 0 && <button type="button" className="btn btn-quiet mt-1 -ml-3 min-h-9!" onClick={() => { stopSpeaking(); void removeVoices().then(() => setRemoved(true)); }}>Delete the downloaded voices</button>}
          {removed && !kept.length && <p className="mt-1" role="status">The voices are deleted. They are fetched again when a coach next has something to say.</p>}
        </div>
      )}
    </div>
  );
}
