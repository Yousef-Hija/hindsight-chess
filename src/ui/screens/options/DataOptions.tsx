import { useCallback, useEffect, useRef, useState } from 'react';
import { ONLINE } from '@/config/online';
import { plural } from '@/core/plural';
import { download, fileSize } from '@/share/deliver';
import { allGamesPgn, clearEvaluations, deleteEverything, keepData, makeBackup, readBackup, restoreBackup, storageFacts, type Backup, type StorageFacts } from '@/store/backup';
import { useAccounts } from '@/store/accounts';
import { useLibrary } from '@/store/library';
import { sendNow } from '@/store/online';
import { usePractice } from '@/store/practice';
import { useTraining } from '@/store/training';
import { Icon } from '@/ui/common/Icon';
import { Dialog, Toggle } from '@/ui/common/bits';

const day = (ms: number): string => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(ms);

function RestoreDialog({ backup, onClose, onDone }: { backup: Backup; onClose: () => void; onDone: (text: string) => void }) {
  const [settings, setSettings] = useState(true);
  const [busy, setBusy] = useState(false);
  const restore = async () => {
    setBusy(true);
    const r = await restoreBackup(backup, settings);
    const parts = [r.games && plural(r.games, 'game'), r.reviews && plural(r.reviews, 'review'), r.puzzles && plural(r.puzzles, 'solved puzzle')].filter(Boolean);
    onDone(parts.length ? `Restored ${parts.join(' and ')}.` : 'Everything in this backup was here already.');
  };
  return (
    <Dialog title="Restore this backup?" onClose={onClose}>
      <p>{backup.made ? `Made on ${day(backup.made)}. ` : ''}It holds {plural(backup.games.length, 'game')}, {plural(backup.reviews.length, 'review')} and the results of {plural(backup.solves.length + backup.answers.length, 'puzzle')}.</p>
      <p className="mt-2 text-muted">Nothing here is overwritten. Only what is missing is added.</p>
      <div className="mt-2"><Toggle id="restore-settings" label="Use its options too" hint="Theme, board, coach and review options" checked={settings} onChange={setSettings} /></div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-solid" disabled={busy} onClick={() => void restore()}>{busy ? 'Restoring' : 'Restore'}</button>
      </div>
    </Dialog>
  );
}

/** Everything about the reader's own data: where it lives, taking it along, and getting rid of it. */
export function DataOptions() {
  const games = useLibrary((s) => s.games.length);
  const puzzles = useTraining((s) => s.puzzles.length);
  const solves = usePractice((s) => s.log.length);
  const online = useAccounts((s) => !!s.me?.online);
  const [facts, setFacts] = useState<StorageFacts | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const refresh = useCallback(() => void storageFacts().then(setFacts), []);
  useEffect(() => void usePractice.getState().load(), []);
  useEffect(refresh, [refresh, games, puzzles, solves]);
  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setNote(null);
    try {
      const text = await work();
      if (text) setNote({ text });
    } catch (e) {
      setNote({ text: `${e instanceof Error ? e.message : 'That did not work'}.`, bad: true });
    }
    setBusy(false);
    refresh();
  };
  const save = () => run(async () => {
    const { blob, name } = await makeBackup();
    download(blob, name);
    return `Saved ${name} (${fileSize(blob.size)}).`;
  });
  const empty = async () => {
    await deleteEverything();
    if (!online || (await sendNow())) return 'Everything was deleted.';
    return 'Everything was deleted here. Your other devices follow as soon as the server can be reached.';
  };
  return (
    <>
      <p className="text-muted">
        {online ? `Your account is online: it is kept on a server in ${ONLINE.place}, and a copy in this browser.` : 'Everything stays in this browser. Nothing is uploaded.'}
        {facts && <> You have <span className="text-ink">{plural(facts.games, 'game')}</span>, {plural(facts.reviews, 'review')}, {plural(facts.puzzles, 'puzzle')} from your games and {plural(facts.solves, 'puzzle result')}{facts.bytes ? <>, using {fileSize(facts.bytes)}</> : ''}.</>}
      </p>
      {facts && !facts.stored && <p className="mt-2 font-semibold text-danger">This browser blocks storage here, so your games are lost when you close the page. Save a backup before you leave.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={busy || !(games || solves)} onClick={() => void save()}><Icon name="download" size={18} />Save a backup</button>
        <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={18} />Restore a backup</button>
        <button type="button" className="btn" disabled={busy || !games} onClick={() => download(allGamesPgn(), 'hindsight-games.pgn')}><Icon name="list" size={18} />All games as PGN</button>
        <input ref={file} id="backup-file" type="file" accept=".json,.gz,application/json,application/gzip" aria-label="Backup file" tabIndex={-1} className="hidden"
          onChange={(e) => {
            const [chosen] = e.target.files ?? [];
            e.target.value = '';
            if (chosen) void run(async () => { setBackup(await readBackup(chosen)); });
          }} />
      </div>
      <p role="status" className={`mt-2 min-h-6 text-sm ${note?.bad ? 'text-danger' : 'text-muted'}`}>{note?.text}</p>
      <ul className="divide-y divide-line border-t border-line">
        {facts?.stored && facts.kept === false && (
          <li className="flex items-center justify-between gap-4 py-3">
            <span>Protect your data<span className="block text-sm text-muted">Browsers may clear a site's data when space runs low. You can ask yours not to.</span></span>
            <button type="button" className="btn shrink-0" disabled={busy} onClick={() => void run(async () => ((await keepData()) ? 'Your browser will keep the data.' : 'Your browser did not agree. It decides by how often you use a site, so try again later, and save a backup now and then.'))}>Protect</button>
          </li>
        )}
        <li className="flex items-center justify-between gap-4 py-3">
          <span>Saved evaluations<span className="block text-sm text-muted">{facts ? plural(facts.evaluations, 'position') : 'Positions'} the engine already knows. Reviews stay when you clear them.</span></span>
          <button type="button" className="btn shrink-0" disabled={busy || !facts?.evaluations} onClick={() => void run(async () => { await clearEvaluations(); return 'Evaluations cleared.'; })}>Clear</button>
        </li>
        <li className="flex items-center justify-between gap-4 pt-3">
          <span>Delete everything<span className="block text-sm text-muted">Games, reviews, puzzle results and usernames</span></span>
          <button type="button" className="btn shrink-0 text-danger" disabled={busy} onClick={() => setAsking(true)}>Delete</button>
        </li>
      </ul>
      {backup && <RestoreDialog backup={backup} onClose={() => setBackup(null)} onDone={(text) => { setBackup(null); setNote({ text }); refresh(); }} />}
      {asking && (
        <Dialog title="Delete everything?" onClose={() => setAsking(false)}>
          <p>This removes {plural(facts?.games ?? games, 'game')}, {plural(facts?.reviews ?? 0, 'review')} and your training history {online ? 'from your account, on all your devices' : 'from this browser'}. It can't be undone.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setAsking(false)}>Keep it</button>
            <button type="button" className="btn btn-solid" onClick={() => { setAsking(false); void run(empty); }}>Delete everything</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
