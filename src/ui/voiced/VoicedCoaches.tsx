import { useEffect, useState, type FormEvent } from 'react';
import { create } from 'zustand';
import { playClip, stopSpeaking, useSpeaking } from '@/audio/speech';
import { isCode, WrongCode } from '@/core/coach/voiced/lock';
import type { JokeLevel } from '@/core/coach/voiced/pack';
import { useSettings } from '@/store/settings';
import { listCoaches, loadCoach, lockAgain, openWithCode, useVoiced, type VoicedCoach } from '@/store/voiced';
import { Icon } from '@/ui/common/Icon';
import { Pick, Toggle } from '@/ui/common/bits';
import { VoicedFace } from './VoicedFace';

const JOKES: Record<JokeLevel, [name: string, about: string]> = {
  off: ['Off', 'No jokes, only a word about the move.'],
  friendly: ['Friendly', 'Now and then a clean joke about the move, never about you.'],
  savage: ['Savage', 'About every third remark is a roast, with swearing: your chess, your decisions and your love life.'],
};

/** What a coach said last, to get to know them by. */
const useHello = create<{ pack: string; words: string }>(() => ({ pack: '', words: '' }));
function sayHello(coach: VoicedCoach): void {
  const lines = coach.book.group('intro', 'talk');
  const line = lines[Math.floor(Math.random() * lines.length)];
  if (!line) return;
  useHello.setState({ pack: coach.pack, words: line.text });
  void playClip(() => coach.clips.sound(line.file), coach.id);
}
/** Somebody was just chosen, and says hello, unless reviews are silent. */
async function meet(pack: string): Promise<void> {
  await loadCoach(pack);
  const coach = useVoiced.getState().coaches[pack];
  if (coach && useSettings.getState().speech) sayHello(coach);
}

function Card({ coach }: { coach: VoicedCoach }) {
  const chosen = useSettings((s) => s.reviewCoach === coach.pack);
  const talking = useSpeaking((s) => s.speaking && s.coach === coach.id);
  const words = useHello((s) => (s.pack === coach.pack ? s.words : ''));
  const [leaving, setLeaving] = useState(false);
  const choose = (on: boolean) => {
    stopSpeaking();
    useSettings.getState().set({ reviewCoach: on ? coach.pack : '' });
    if (on) void meet(coach.pack);
  };
  return (
    <div className="mt-3 flex items-start gap-4 rounded-lg bg-raised p-3.5 sm:p-4">
      <VoicedFace coach={coach} size={112} className="max-sm:size-20!" />
      <div className="min-w-0 flex-1">
        <h4 className="font-display text-xl leading-tight font-bold">{coach.name}</h4>
        <p className="text-muted">{coach.role}</p>
        <Toggle id={`voiced-${coach.pack}`} label="Talks in reviews" checked={chosen} onChange={choose} />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <button type="button" className="btn" onClick={() => (talking ? stopSpeaking() : sayHello(coach))}><Icon name={talking ? 'pause' : 'sound'} size={18} />{talking ? 'Stop' : `Hear ${coach.name}`}</button>
          {coach.locked && <button type="button" className="btn btn-quiet" onClick={() => (leaving ? void lockAgain(coach.pack) : setLeaving(true))}>{leaving ? 'Yes, remove. The code brings them back' : 'Remove from this device'}</button>}
        </div>
        <p className="mt-2 min-h-6 text-sm" aria-live="polite">{words}</p>
      </div>
    </div>
  );
}

/** Lets in a coach that is locked. */
function CodeField() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const open = async (e: FormEvent) => {
    e.preventDefault();
    if (!isCode(code)) return setWrong('A code has twelve letters and digits, like XXXX-XXXX-XXXX.');
    setBusy(true);
    setWrong(null);
    try {
      const pack = await openWithCode(code);
      setCode('');
      void meet(pack);
    } catch (err) {
      setWrong(err instanceof WrongCode ? err.message : 'That didn’t work. Check your connection and try again.');
    }
    setBusy(false);
  };
  return (
    <form className="mt-3" onSubmit={(e) => void open(e)}>
      <label className="label" htmlFor="coach-code">Coach with a code</label>
      <div className="flex gap-2">
        <input id="coach-code" className="field uppercase placeholder:normal-case" value={code} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="The code from your friend" aria-invalid={wrong !== null} aria-describedby="coach-code-note" onChange={(e) => { setCode(e.target.value); setWrong(null); }} />
        <button type="submit" className="btn btn-solid shrink-0" disabled={busy || !code.trim()}>{busy ? 'Opening' : 'Open'}</button>
      </div>
      <p id="coach-code-note" className={`mt-1.5 text-sm ${wrong ? 'font-semibold text-danger' : 'text-muted'}`} role={wrong ? 'alert' : undefined}>{wrong ?? 'Some coaches are only for friends. You type the code once on each device.'}</p>
    </form>
  );
}

/** Coaches with recorded voices, for Game Review: choosing one, letting one in with a code, and how far the jokes go. */
export function VoicedCoaches() {
  const { packs, opened, coaches, failed } = useVoiced();
  const jokes = useSettings((s) => s.jokes);
  useEffect(() => {
    void listCoaches().catch(() => {});
    return () => useHello.setState({ pack: '', words: '' });
  }, []);
  const mine = (packs ?? []).filter((p) => !p.lock || opened.includes(p.id));
  const names = mine.map((p) => p.id).join();
  useEffect(() => { for (const id of names.split(',')) if (id) void loadCoach(id); }, [names]);
  if (!packs?.length) return null;
  return (
    <section className="mt-5 border-t border-line pt-4" aria-labelledby="voiced-title">
      <h3 id="voiced-title" className="text-lg">Voiced coaches for Game Review</h3>
      <p className="text-muted">They talk with a voice of their own, recorded for every line, and start the moment a move appears.{mine.length > 0 && ' Whoever you switch on talks in the report, the moves and the story. Everywhere else your coach from above stays.'}</p>
      {mine.map(({ id }) => (coaches[id] ? <Card key={id} coach={coaches[id]} /> : (
        <p key={id} className="mt-3 flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3" role="status">
          <span className="flex-1 text-muted">{failed[id]?.text ?? 'Loading the coach'}</span>
          {failed[id]?.again && <button type="button" className="btn min-h-9!" onClick={() => void loadCoach(id)}>Try again</button>}
        </p>
      )))}
      {mine.length > 0 && (
        <div className="mt-3">
          <Pick legend="Jokes" value={jokes} options={(Object.keys(JOKES) as JokeLevel[]).map((k) => [k, JOKES[k][0]])} onChange={(v) => useSettings.getState().set({ jokes: v })} />
          <p className="text-sm text-muted" aria-live="polite">{JOKES[jokes][1]}</p>
        </div>
      )}
      {packs.some((p) => p.lock && !opened.includes(p.id)) && <CodeField />}
    </section>
  );
}
