import { useState, type ReactNode } from 'react';
import { playLabel, playMove } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { claimName, dropName } from '@/store/derived';
import { useSettings, type AnimationSpeed, type ThemeMode } from '@/store/settings';
import { showShortcuts } from '@/store/ui';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { PIECE_SETS, pieceMarkup, type PieceSetId } from '@/ui/board/pieceArt';
import { BOARD_THEMES, type BoardThemeId } from '@/ui/board/themes';
import { Icon } from '@/ui/common/Icon';
import { Pick, Toggle } from '@/ui/common/bits';
import { About } from './options/About';
import { CoachOptions } from './options/CoachOptions';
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
    <div className="mx-auto grid max-w-3xl gap-4 px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">Options</h1>
      <Section title="Look">
        <Pick<ThemeMode> legend="Theme" value={s.theme} onChange={(theme) => s.set({ theme })} options={[['system', 'Match device'], ['dark', 'Dark'], ['light', 'Light']]} />
        <fieldset className="py-2">
          <legend className="label">Board</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const t = BOARD_THEMES[id];
              return (
                <button key={id} type="button" aria-pressed={s.board === id} onClick={() => s.set({ board: id })} className="rounded-lg border-2 border-transparent p-1 text-center text-sm aria-pressed:border-ink">
                  <svg width="64" height="64" viewBox="0 0 2 2" className="rounded" aria-hidden="true"><rect width="2" height="2" fill={t.light} /><path d="M1 0h1v1h-1zM0 1h1v1h-1z" fill={t.hatch ? '#c9c4b8' : t.dark} /></svg>
                  {t.label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="py-2">
          <legend className="label">Pieces</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PIECE_SETS) as PieceSetId[]).map((id) => (
              <button key={id} type="button" aria-pressed={s.pieces === id} onClick={() => s.set({ pieces: id })} className="rounded-lg border-2 border-transparent p-1 text-center text-sm aria-pressed:border-ink">
                <span className="flex rounded" style={{ background: BOARD_THEMES[s.board].dark }}>
                  {(['n', 'q', 'p'] as const).map((t, i) => <svg key={t} width="52" height="52" viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pieceMarkup(id, t, i === 1 ? 'b' : 'w') }} />)}
                </span>
                {PIECE_SETS[id].label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="py-2"><MiniBoard fen={START_FEN} size={200} className="rounded" /></div>
        <Pick<AnimationSpeed> legend="Piece animation" value={s.animation} onChange={(animation) => s.set({ animation })} options={[['off', 'Off'], ['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']]} />
        <Toggle id="coords" label="Coordinates" checked={s.coordinates} onChange={(coordinates) => s.set({ coordinates })} />
        <Toggle id="legal" label="Show legal moves" checked={s.legalHints} onChange={(legalHints) => s.set({ legalHints })} />
      </Section>
      <Section title="Coach"><CoachOptions /></Section>
      <Section title="Review"><ReviewOptions /></Section>
      <Section title="Sound">
        <Toggle id="sound" label="Move and label sounds" checked={s.sound} onChange={(sound) => s.set({ sound })} />
        <label className="label mt-2" htmlFor="volume">Volume</label>
        <input id="volume" type="range" min={0} max={1} step={0.05} value={s.volume} disabled={!s.sound} onChange={(e) => s.set({ volume: Number(e.target.value) })} onPointerUp={() => { playMove('move'); playLabel('best'); }} className="w-full accent-[var(--text)]" />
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
