import { useEffect, useMemo, useRef, useState } from 'react';
import { checkFen, looksLikeFen, parsePgn, readPgn, type ParsedGame } from '@/core/pgn/parse';
import { Shelf } from '@/core/pgn/shelf';
import { describeTimeControl } from '@/core/pgn/time';
import { importGames, ImportError, SITE_NAMES, type ImportFilters, type ResultFilter, type Site } from '@/core/import/online';
import { plural } from '@/core/plural';
import type { ColorChar, GameRecord, SpeedClass } from '@/core/types';
import { addAndOpen, addFound, toRecords } from '@/store/addGames';
import { useLibrary } from '@/store/library';
import { navigate } from '@/store/route';
import { useSettings } from '@/store/settings';
import { Icon } from '@/ui/common/Icon';
import { SampleList } from '@/ui/library/SampleList';
import { openAnalysis } from '@/store/analysis';

type Tab = 'paste' | 'file' | Site;
const TABS: { id: Tab; label: string }[] = [
  { id: 'chesscom', label: 'Chess.com' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'paste', label: 'Paste PGN or FEN' },
  { id: 'file', label: 'Upload files' },
];

export function ImportScreen() {
  const [tab, setTab] = useState<Tab>('paste');
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
      <button type="button" className="btn btn-quiet -ml-3 mb-2" onClick={() => navigate({ screen: 'games' })}><Icon name="back" size={18} />Games</button>
      <h1 className="text-3xl md:text-4xl">Add games</h1>
      <div role="tablist" aria-label="Where from" className="mt-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="chip" onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <div className="mt-5">
        {tab === 'paste' && <PasteTab />}
        {tab === 'file' && <FileTab />}
        {(tab === 'chesscom' || tab === 'lichess') && <OnlineTab key={tab} site={tab} />}
      </div>
      <SampleList title="Or try a famous game" />
    </div>
  );
}

function PasteTab() {
  const [text, setText] = useState('');
  const isFen = looksLikeFen(text);
  const fen = useMemo(() => (isFen ? checkFen(text) : null), [isFen, text]);
  const games = useMemo(() => (text.trim() && !isFen ? parsePgn(text) : []), [text, isFen]);
  const playable = games.filter((g) => g.moves.length);
  const problems = games.filter((g) => g.problem);
  return (
    <div>
      <label className="label" htmlFor="paste">PGN of one or more games, or a FEN position</label>
      <textarea id="paste" className="field min-h-56 font-mono text-[14px]!" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'} />
      {fen && !fen.ok && <p role="alert" className="mt-2 text-danger">That FEN can't be used: {fen.error}.</p>}
      {problems.map((g, i) => (
        <p key={i} role="alert" className="mt-2 text-sm text-danger">{g.headers.White ? `${g.headers.White} vs ${g.headers.Black ?? '?'}: ` : ''}{g.problem}</p>
      ))}
      {text.trim() && !isFen && !playable.length && <p role="alert" className="mt-2 text-danger">No moves found in that text.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {fen?.ok ? (
          <button type="button" className="btn btn-solid" onClick={() => openAnalysis(fen.fen)}>Open position</button>
        ) : (
          <button type="button" className="btn btn-solid" disabled={!playable.length} onClick={() => void addAndOpen(toRecords(playable, 'pgn'))}>
            {playable.length > 1 ? `Add ${plural(playable.length, 'game')}` : 'Review this game'}
          </button>
        )}
      </div>
    </div>
  );
}

function FileTab() {
  const [over, setOver] = useState(false);
  /** What each file held, or nothing when it could not be read. */
  const [found, setFound] = useState<{ file: string; games: ParsedGame[] | null }[]>([]);
  const [progress, setProgress] = useState('');
  const latest = useRef(0);
  const read = async (files: FileList | null) => {
    if (!files?.length) return;
    // Files chosen in the meantime take over.
    const turn = ++latest.current;
    const list = [...files];
    setFound([]);
    setProgress('Reading games');
    const out: typeof found = [];
    for (const file of list) {
      const text = await file.text().catch(() => null);
      const games = text === null ? null : await readPgn(text, (done, total) => { if (turn === latest.current) setProgress(`Read ${done.toLocaleString('en')} of ${plural(total, 'game')}`); });
      out.push({ file: file.name, games });
    }
    if (turn !== latest.current) return;
    setFound(out);
    setProgress('');
  };
  const all = found.flatMap((f) => f.games ?? []);
  const good = all.filter((g) => g.moves.length);
  const bad = all.filter((g) => g.problem);
  return (
    <div>
      <input id="pgn-files" type="file" accept=".pgn,.txt" multiple className="sr-only"
        onChange={(e) => {
          void read(e.target.files);
          // Or choosing the same file again, after a change to it, would do nothing.
          e.target.value = '';
        }} />
      <label htmlFor="pgn-files"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files); }}
        className={`flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center ${over ? 'border-ink bg-raised' : 'border-line bg-panel hover:border-faint'}`}>
        <Icon name="upload" size={30} />
        <span className="text-lg font-semibold">Drop .pgn files here, or choose them</span>
        <span className="text-muted">A file can hold any number of games</span>
      </label>
      {progress && <p className="num mt-3 text-muted">{progress}</p>}
      {found.length > 0 && (
        <div className="mt-4">
          <p className="font-semibold">{plural(good.length, 'game')} found in {plural(found.length, 'file')}</p>
          {found.filter((f) => !f.games).map((f) => <p key={f.file} role="alert" className="mt-1 text-sm text-danger">{f.file} could not be read.</p>)}
          {bad.slice(0, 5).map((g, i) => <p key={i} className="mt-1 text-sm text-danger">{g.headers.White ?? '?'} vs {g.headers.Black ?? '?'}: {g.problem}</p>)}
          {bad.length > 5 && <p className="mt-1 text-sm text-muted">{bad.length - 5} more games have unreadable moves</p>}
          <button type="button" className="btn btn-solid mt-3" disabled={!good.length} onClick={() => void addAndOpen(toRecords(good, 'file'))}>
            Add {plural(good.length, 'game')}
          </button>
        </div>
      )}
    </div>
  );
}

const SPEEDS: { id: SpeedClass; label: string }[] = [
  { id: 'bullet', label: 'Bullet' }, { id: 'blitz', label: 'Blitz' }, { id: 'rapid', label: 'Rapid' },
  { id: 'classical', label: 'Classical' }, { id: 'correspondence', label: 'Daily' },
];

function Choice<T extends string | number>({ legend, options, value, onChange }: { legend: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, label]) => <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => onChange(v)}>{label}</button>)}
      </div>
    </fieldset>
  );
}

function OnlineTab({ site }: { site: Site }) {
  const usernames = useSettings((s) => s.usernames);
  const [username, setUsername] = useState('');
  const [mine, setMine] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [speeds, setSpeeds] = useState<SpeedClass[]>([]);
  const [color, setColor] = useState<ColorChar | 'any'>('any');
  const [result, setResult] = useState<ResultFilter>('any');
  const [max, setMax] = useState(20);
  /** The last search: whose games, and what came in so far. */
  const [found, setFound] = useState<{ name: string; games: GameRecord[] } | null>(null);
  const games = found?.games;
  const library = useLibrary((s) => s.games);
  const shelf = useMemo(() => new Shelf(library), [library]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    const control = new AbortController();
    abort.current = control;
    setError('');
    setFound({ name, games: [] });
    setNote(`Contacting ${SITE_NAMES[site]}`);
    let list: GameRecord[] = [];
    let problem = '';
    const filters: ImportFilters = { from: from || undefined, to: to || undefined, speeds, color, result, max };
    try {
      await importGames(site, name, filters, { signal: control.signal, onProgress: (g, n) => { list = g; setFound({ name, games: g }); setNote(n); } });
    } catch (err) {
      if (!control.signal.aborted) problem = err instanceof ImportError ? err.message : 'Something went wrong while reading the games. Try again.';
    }
    if (abort.current !== control) return;
    abort.current = null;
    setNote('');
    // A game that is here already only gains from coming again when its side was unknown.
    const useful = (g: GameRecord) => { const old = shelf.find(g); return !old || (mine && !old.userColor); };
    // Games that came in before a stop or a broken connection are still good.
    if (list.length) setPicked(new Set(list.filter(useful).map((g) => g.id)));
    else if (problem || control.signal.aborted) setFound(null);
    setError(problem && list.length ? `${problem} The games that came in before that are listed below.` : problem);
  };
  // On a phone the games are far below the button that asked for them.
  const done = !note && Boolean(games?.length);
  useEffect(() => {
    const list = results.current;
    if (done && list && list.getBoundingClientRect().top > innerHeight * 0.6) list.scrollIntoView();
  }, [done]);

  return (
    <div>
      <form onSubmit={(e) => void search(e)} className="grid gap-4">
        <div>
          <label className="label" htmlFor="username">{SITE_NAMES[site]} username</label>
          <div className="flex gap-2">
            <input id="username" className="field" list="known-names" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <datalist id="known-names">{usernames.map((u) => <option key={u} value={u} />)}</datalist>
            {/* With one key for both, a click on "Stop" would end on the button that submits. */}
            {note ? (
              <button key="stop" type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
            ) : (
              <button key="find" type="submit" className="btn btn-solid" disabled={!username.trim()}><Icon name="search" size={18} />Find games</button>
            )}
          </div>
          <div aria-live="polite">
            {note && <p className="mt-2">{note}</p>}
            {games && !note && !games.length && <p className="mt-2">No games match those filters.</p>}
          </div>
          {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
          <label className="mt-2 flex w-fit items-center gap-2 text-sm text-muted" htmlFor="mine">
            <input id="mine" type="checkbox" className="size-4 accent-[var(--text)]" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            This is me: use these games for training and insights
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="from">Played from</label><input id="from" type="date" className="field" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label" htmlFor="to">Played until</label><input id="to" type="date" className="field" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
        </div>
        <fieldset>
          <legend className="label">Time control</legend>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="chip" aria-pressed={!speeds.length} onClick={() => setSpeeds([])}>Any</button>
            {SPEEDS.map((s) => (
              <button key={s.id} type="button" className="chip" aria-pressed={speeds.includes(s.id)}
                onClick={() => setSpeeds((v) => (v.includes(s.id) ? v.filter((x) => x !== s.id) : [...v, s.id]))}>{s.label}</button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <Choice legend="Playing as" value={color} onChange={setColor} options={[['any', 'Either'], ['w', 'White'], ['b', 'Black']]} />
          <Choice legend="Result" value={result} onChange={setResult} options={[['any', 'Any'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Drew']]} />
          <Choice legend="How many" value={max} onChange={setMax} options={[[20, '20'], [50, '50'], [100, '100'], [200, '200']]} />
        </div>
      </form>
      {found && games && games.length > 0 && (
        <div ref={results} className="mt-5">
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-ground py-2">
            <label className="flex items-center gap-2 font-semibold" htmlFor="pick-all">
              <input id="pick-all" type="checkbox" className="size-4 accent-[var(--text)]" checked={picked.size === games.length} onChange={(e) => setPicked(new Set(e.target.checked ? games.map((g) => g.id) : []))} />
              {picked.size} of {games.length} selected
            </label>
            <button type="button" className="btn btn-solid" disabled={!picked.size || Boolean(note)} onClick={() => void addFound(found.name, games.filter((g) => picked.has(g.id)), mine)}>
              Add {plural(picked.size, 'game')}
            </button>
          </div>
          <ul className="panel divide-y divide-line">
            {games.map((g) => (
              <li key={g.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-raised" htmlFor={`pick-${g.id}`}>
                  <input id={`pick-${g.id}`} type="checkbox" className="size-4 shrink-0 accent-[var(--text)]" checked={picked.has(g.id)}
                    onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(g.id)) n.add(g.id); return n; })} />
                  <span className="flex-1">
                    <span className="block truncate font-semibold">{g.white.name} <span className="num font-normal text-muted">{g.white.rating}</span> vs {g.black.name} <span className="num font-normal text-muted">{g.black.rating}</span></span>
                    <span className="block truncate text-sm text-muted">{[shelf.find(g) && 'Already added', g.date, describeTimeControl(g.timeControl), g.opening].filter(Boolean).join(', ')}</span>
                  </span>
                  <span className="num font-semibold">{g.result === '1/2-1/2' ? '½-½' : g.result}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
