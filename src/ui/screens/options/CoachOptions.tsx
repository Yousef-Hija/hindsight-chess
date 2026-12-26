import { useEffect } from 'react';
import { canSpeak, speak, stopSpeaking, useSpeaking, useVoices } from '@/audio/speech';
import { COACH_ORDER, VOICES } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';
import { CoachFace } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { Toggle } from '@/ui/common/bits';

/** Who comments on the games, and whether you hear them. */
export function CoachOptions() {
  const s = useSettings();
  const voices = useVoices();
  const speaking = useSpeaking((x) => x.speaking);
  useEffect(() => stopSpeaking, []);
  return (
    <>
      <div role="radiogroup" aria-label="Coach" className="grid gap-2 sm:grid-cols-2">
        {COACH_ORDER.map((id) => {
          const v = VOICES[id];
          const chosen = s.coach === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={chosen} onClick={() => { stopSpeaking(); s.set({ coach: id }); }}
              className="flex items-center gap-3 rounded-xl border-2 border-line p-3 text-left hover:border-faint aria-checked:border-ink aria-checked:bg-raised">
              <CoachFace id={id} size={64} />
              <span className="flex-1">
                <span className="font-display text-lg leading-tight font-semibold">{v.name}</span>
                <span className="block text-sm text-muted">{v.role}</span>
                <span className="mt-1 block text-sm">{v.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>
      {canSpeak() ? (
        <>
          <div className="mt-3"><Toggle id="speech" label="Read comments aloud" hint="Uses the voices built into this device" checked={s.speech} onChange={(speech) => { stopSpeaking(); s.set({ speech }); }} /></div>
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label><span className="label">Voice</span>
              <select className="field" value={voices.some((v) => v.voiceURI === s.speechVoice) ? s.speechVoice : ''} onChange={(e) => s.set({ speechVoice: e.target.value })}>
                <option value="">Match the coach</option>
                {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
              </select>
            </label>
            <label><span className="label">Speed <span className="num font-normal text-muted">{s.speechRate.toFixed(1)}×</span></span>
              <input type="range" min={0.6} max={1.6} step={0.1} value={s.speechRate} onChange={(e) => s.set({ speechRate: Number(e.target.value) })} className="h-10 w-full accent-[var(--text)]" />
            </label>
            <button type="button" className="btn" onClick={() => (speaking ? stopSpeaking() : speak(`${VOICES[s.coach].hello[0].replace('{moments}', 'three key moments')} [[Nxe5]] was the best move.`, s.coach))}><Icon name={speaking ? 'mute' : 'sound'} size={18} />{speaking ? 'Stop' : 'Listen'}</button>
          </div>
        </>
      ) : <p className="mt-3 text-sm text-muted">This browser has no voices to read comments aloud with.</p>}
    </>
  );
}
