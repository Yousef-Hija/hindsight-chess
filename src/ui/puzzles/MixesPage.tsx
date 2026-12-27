import { useMemo, useState } from 'react';
import { plural } from '@/core/plural';
import { rangeText } from '@/core/puzzles/level';
import { countIn, HIGHEST, LOWEST, type PuzzleIndex } from '@/core/puzzles/shelf';
import { GROUPS, themeInfo, themesIn, type GroupId } from '@/core/puzzles/themes';
import { usePractice, type Mix } from '@/store/practice';
import { useRun } from '@/store/run';
import type { Route } from '@/store/route';
import { NavArt, Pick } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { ART } from './art';
import { LevelBars } from './LevelTag';
import { BackTo } from './SetPage';

const HERE: Route = { screen: 'puzzles', id: 'mixes' };
const STEP = 100;
const NAME_MAX = 40;

export const startMix = (m: Mix): void => useRun.getState().start({
  mode: 'mix', title: m.name, back: HERE, query: { themes: m.themes, ...(m.opening ? { opening: m.opening } : {}), from: m.from, to: m.to },
  ...(m.count ? { count: m.count } : {}), ...(m.seconds ? { seconds: m.seconds } : {}), ...(m.themes.length === 1 ? { theme: m.themes[0] } : {}),
});

const fresh = (own: number): Mix => ({
  id: '', name: '', themes: [], opening: null, from: Math.max(LOWEST, Math.round((own - 200) / STEP) * STEP), to: Math.min(HIGHEST, Math.round((own + 200) / STEP) * STEP), count: 20, seconds: 0, at: 0,
});

const about = (m: Mix): string => [
  m.themes.length ? m.themes.slice(0, 3).map((t) => themeInfo(t).name).join(', ') + (m.themes.length > 3 ? ` and ${m.themes.length - 3} more` : '') : 'All themes',
  m.opening, m.count ? plural(m.count, 'puzzle') : 'no end', m.seconds ? `${m.seconds} s each` : null,
].filter(Boolean).join(' · ');

export function MixesPage({ index }: { index: PuzzleIndex }) {
  const mixes = usePractice((s) => s.mixes);
  const own = usePractice((s) => s.rating.value);
  const [edit, setEdit] = useState<Mix | null>(null);
  if (edit) return <Editor key={edit.id} index={index} mix={edit} onClose={() => setEdit(null)} />;
  return (
    <div className="mx-auto max-w-3xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 flex items-center gap-3 text-3xl md:text-4xl"><NavArt svg={ART.mix} size={40} />My mixes</h1>
      <p className="mt-2 text-[1.02rem]">Put a set together: which themes, which opening, how hard, how many, and how much time for each puzzle.</p>
      <button type="button" className="btn btn-solid mt-4" onClick={() => setEdit(fresh(own))}><Icon name="plus" size={18} />New mix</button>
      <ul className="mt-5 grid gap-2.5">
        {mixes.map((m) => (
          <li key={m.id} className="panel flex flex-wrap items-center gap-3 p-3 sm:p-4">
            <div className="min-w-0 flex-1 basis-60">
              <h2 className="truncate text-lg">{m.name}</h2>
              <p className="num flex items-center gap-1.5 text-sm font-semibold"><LevelBars rating={(m.from + m.to) / 2} size={14} />{rangeText([m.from, m.to])} Elo</p>
              <p className="text-sm text-muted">{about(m)}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-solid min-h-10!" onClick={() => startMix(m)}>Start</button>
              <button type="button" className="btn" onClick={() => setEdit(m)}>Edit</button>
              <button type="button" className="btn btn-icon" aria-label={`Delete ${m.name}`} title="Delete" onClick={() => usePractice.getState().dropMix(m.id)}><Icon name="trash" size={18} /></button>
            </div>
          </li>
        ))}
      </ul>
      {!mixes.length && <p className="text-muted">You have no mix yet.</p>}
    </div>
  );
}

function Editor({ index, mix, onClose }: { index: PuzzleIndex; mix: Mix; onClose: () => void }) {
  const [m, setM] = useState(mix);
  const change = (part: Partial<Mix>) => setM((x) => ({ ...x, ...part }));
  const toggle = (id: string) => change({ themes: m.themes.includes(id) ? m.themes.filter((t) => t !== id) : [...m.themes, id] });
  const steps = useMemo(() => Array.from({ length: (HIGHEST - LOWEST) / STEP + 1 }, (_, i) => LOWEST + i * STEP), []);
  const opening = m.opening ? index.openings.indexOf(m.opening) : -1;
  // One theme or one opening has an exact count. With several themes the largest of them is a safe lower limit.
  const byTheme = m.themes.length ? Math.max(...m.themes.map((t) => countIn(index.themes[t] ?? [], m.from, m.to))) : null;
  const byOpening = opening >= 0 ? countIn(index.byOpening[opening], m.from, m.to, 400) : null;
  const both = byTheme !== null && byOpening !== null;
  const count = both ? Math.min(byTheme, byOpening) : byTheme ?? byOpening;
  const name = m.name.trim() || (m.themes.length === 1 ? themeInfo(m.themes[0]).name : m.opening ?? 'My mix');
  const save = (start: boolean) => {
    const done: Mix = { ...m, name, id: m.id || `mix-${Date.now()}`, at: m.at || Date.now() };
    usePractice.getState().saveMix(done);
    onClose();
    if (start) startMix(done);
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-4 md:py-7">
      <button type="button" className="btn btn-quiet -ml-3" onClick={onClose}><Icon name="back" size={18} />My mixes</button>
      <h1 className="mt-1 text-3xl">{mix.id ? 'Change this mix' : 'New mix'}</h1>
      <div className="panel mt-4 grid gap-4 p-4 sm:p-5">
        <div><label className="label" htmlFor="mix-name">Name</label><input id="mix-name" className="field" maxLength={NAME_MAX} placeholder={name} value={m.name} onChange={(e) => change({ name: e.target.value })} /></div>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="label">Difficulty</legend>
          <label className="grid gap-1"><span className="flex items-center gap-2 text-sm text-muted"><LevelBars rating={m.from} size={14} />From</span>
            <select id="mix-from" className="field num" value={m.from} onChange={(e) => { const from = Number(e.target.value); change({ from, to: Math.max(m.to, from + STEP) }); }}>{steps.slice(0, -1).map((s) => <option key={s} value={s}>{s} Elo</option>)}</select></label>
          <label className="grid gap-1"><span className="flex items-center gap-2 text-sm text-muted"><LevelBars rating={m.to} size={14} />To</span>
            <select id="mix-to" className="field num" value={m.to} onChange={(e) => { const to = Number(e.target.value); change({ to, from: Math.min(m.from, to - STEP) }); }}>{steps.slice(1).map((s) => <option key={s} value={s}>{s} Elo</option>)}</select></label>
        </fieldset>
        <div><label className="label" htmlFor="mix-opening">Opening</label>
          <select id="mix-opening" className="field" value={m.opening ?? ''} onChange={(e) => change({ opening: e.target.value || null })}><option value="">Any opening</option>{[...index.openings].sort().map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        <div className="grid sm:grid-cols-2 sm:gap-4">
          <Pick legend="How many" value={String(m.count)} options={[['10', '10'], ['20', '20'], ['50', '50'], ['0', 'No end']]} onChange={(v) => change({ count: Number(v) })} />
          <Pick legend="Time for each" value={String(m.seconds)} options={[['0', 'No limit'], ['15', '15 s'], ['30', '30 s'], ['60', '1 min']]} onChange={(v) => change({ seconds: Number(v) })} />
        </div>
        <fieldset>
          <legend className="label">Themes {m.themes.length ? <span className="font-normal text-muted">({m.themes.length} chosen, a puzzle needs one of them)</span> : <span className="font-normal text-muted">(none chosen means all)</span>}</legend>
          <div className="grid gap-3">
            {(Object.keys(GROUPS) as GroupId[]).map((g) => (
              <div key={g}><p className="text-sm font-semibold text-muted">{GROUPS[g].name}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">{themesIn(g).map((t) => <button key={t.id} type="button" className="chip" aria-pressed={m.themes.includes(t.id)} onClick={() => toggle(t.id)}>{t.name}</button>)}</div></div>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-ground py-3">
        <p className="num flex-1 basis-40 text-sm text-muted" role="status">{count === null ? 'All puzzles in this range' : count === 0 ? 'No puzzle fits. Widen the range.' : `${both ? 'Up to' : m.themes.length > 1 ? 'At least' : 'About'} ${plural(count, 'puzzle')}`}</p>
        <button type="button" className="btn" disabled={count === 0} onClick={() => save(false)}>Save</button>
        <button type="button" className="btn btn-solid min-h-10!" disabled={count === 0} onClick={() => save(true)}>Save and start</button>
      </div>
    </div>
  );
}
