import { useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import { playClip, stopSpeaking, useSpeaking } from '@/audio/speech';
import { isCode, WrongCode } from '@/core/coach/voiced/lock';
import { OTHER_MODES, type JokeLevel, type OtherMode } from '@/core/coach/voiced/pack';
import { VOICES } from '@/core/coach/voices';
import { useSettings } from '@/store/settings';
import { listCoaches, loadCoach, lockAgain, openWithCode, sideOf, useVoiced, type VoicedCoach } from '@/store/voiced';
import { CoachFace } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { Pick } from '@/ui/common/bits';
import { CoachCard } from '@/ui/coach/CoachCard';
import { BothFaces } from './VoicedFace';

const JOKES: Record<JokeLevel, [name: string, about: string]> = {
  off: ['Off', 'No jokes, only a word about the move.'],
  friendly: ['Friendly', 'Now and then a clean joke about the move, never about you.'],
  savage: ['Savage', 'About every third remark is a roast, with swearing: your chess, your decisions and your love life.'],
};

/** For a coach with two personalities. The names are the coach's own. */
const OTHER: Record<OtherMode, [name: string, about: (one: string, two: string) => string]> = {
  off: ['Off', (one) => `Only ${one} talks.`],
  on: ['On', (_, two) => `Only ${two} talks.`],
  auto: ['By itself', (one, two) => `${one} starts. ${two} takes over when you blunder, stays for a few moves, and comes back for no reason at all.`],
};

/** What the chosen coach said last, to get to know them by, and which personality said it. */
const useHello = create<{ pack: string; words: string; other: boolean }>(() => ({ pack: '', words: '', other: false }));
function sayHello(coach: VoicedCoach, other = coach.other !== null && useSettings.getState().otherSide === 'on'): void {
  const lines = coach.book.group('intro', 'talk', other);
  const line = lines[Math.floor(Math.random() * lines.length)];
  if (!line) return;
  useHello.setState({ pack: coach.pack, words: line.text, other });
  void playClip(() => coach.clips.sound(line.file), coach.id);
}
/** Somebody was just chosen, and says hello, unless reviews are silent. */
async function meet(pack: string): Promise<void> {
  await loadCoach(pack);
  const coach = useVoiced.getState().coaches[pack];
  if (coach && useSettings.getState().speech) sayHello(coach);
}

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** Everybody who can talk in reviews, side by side: the usual coach first, then the voiced ones. */
function Tiles({ coaches }: { coaches: readonly VoicedCoach[] }) {
  const usual = useSettings((s) => s.coach);
  const chosen = useSettings((s) => s.reviewCoach);
  const mode = useSettings((s) => s.otherSide);
  /** Nobody is chosen as long as the chosen one is still on the way. */
  const at = chosen ? coaches.findIndex((c) => c.pack === chosen) + 1 || -1 : 0;
  const pick = (n: number) => {
    const coach = coaches[n - 1];
    stopSpeaking();
    useSettings.getState().set({ reviewCoach: coach?.pack ?? '' });
    if (coach) void meet(coach.pack);
  };
  const steer = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.key in STEP)) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (Math.max(at, 0) + STEP[e.key] + coaches.length + 1) % (coaches.length + 1);
    pick(next);
    e.currentTarget.querySelectorAll('button')[next].focus();
  };
  /** Six fit in one row or in two of three. With five in a row the sixth would stand alone. */
  const six = coaches.length === 5;
  const tile = (n: number, key: string, name: string, about: string, face: ReactNode) => (
    <button key={key} type="button" role="radio" aria-checked={n === at} tabIndex={n === Math.max(at, 0) ? 0 : -1} aria-label={`${name}, ${about}`} title={about} onClick={() => pick(n)}
      className="choice grid min-w-0 content-start overflow-hidden rounded-lg! text-center">
      {face}
      <span className={`px-0.5 py-1 font-display text-[0.8rem] leading-tight font-bold ${six ? '@min-[46rem]:text-base' : 'sm:text-base'}`}>{name}</span>
    </button>
  );
  const look = 'block h-auto! w-full! rounded-none!';
  return (
    <div className="@container mt-3">
      <div role="radiogroup" aria-label="Who talks in reviews" className={`grid grid-cols-3 gap-1.5 sm:gap-2 ${six ? '@min-[40rem]:grid-cols-6' : 'sm:grid-cols-5'}`} onKeyDown={steer}>
        {tile(0, 'usual', VOICES[usual].name, 'your usual coach', <CoachFace id={usual} size={100} className={look} />)}
        {coaches.map((c, i) => tile(i + 1, c.pack, sideOf(c, mode === 'on').name, sideOf(c, mode === 'on').role.toLowerCase(), <BothFaces coach={c} mode={mode} size={100} className={look} />))}
      </div>
    </div>
  );
}

/** More about the one who was chosen. */
function Card({ coach }: { coach: VoicedCoach }) {
  const talking = useSpeaking((s) => s.speaking && s.coach === coach.id);
  const hello = useHello();
  const mine = hello.pack === coach.pack;
  const mode = useSettings((s) => s.otherSide);
  const [leaving, setLeaving] = useState(false);
  const { name, role } = sideOf(coach, mode === 'on');
  const hear = (other: boolean) => {
    const on = talking && mine && hello.other === other;
    return <button key={String(other)} type="button" className="btn" onClick={() => (on ? stopSpeaking() : sayHello(coach, other))}><Icon name={on ? 'pause' : 'sound'} size={18} />{on ? 'Stop' : `Hear ${sideOf(coach, other).name}`}</button>;
  };
  return (
    <CoachCard face={<BothFaces coach={coach} mode={mode} size={112} className="max-sm:size-20!" />} name={coach.other && mode === 'auto' ? `${coach.name} and ${coach.other.name}` : name} role={role} heading="h4">
      {coach.other && (
        <div className="mt-1">
          <Pick legend={coach.other.name} value={mode} options={OTHER_MODES.map((k) => [k, OTHER[k][0]])} onChange={(v) => { stopSpeaking(); useSettings.getState().set({ otherSide: v }); }} />
          <p className="text-sm text-muted" aria-live="polite">{OTHER[mode][1](coach.name, coach.other.name)}</p>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {(coach.other ? [false, true] : [false]).map(hear)}
        {coach.locked && <button type="button" className="btn btn-quiet -ml-1.5 px-1.5! text-left whitespace-normal!" onClick={() => (leaving ? void lockAgain(coach.pack) : setLeaving(true))}>{leaving ? 'Yes, remove. The code brings them back' : 'Remove from this device'}</button>}
      </div>
      <p className="mt-2 min-h-6 text-sm" aria-live="polite">{mine ? hello.words : ''}</p>
    </CoachCard>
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
  const reviewCoach = useSettings((s) => s.reviewCoach);
  useEffect(() => {
    void listCoaches().catch(() => {});
    return () => useHello.setState({ pack: '', words: '', other: false });
  }, []);
  const mine = (packs ?? []).filter((p) => !p.lock || opened.includes(p.id));
  const names = mine.map((p) => p.id).join();
  useEffect(() => { for (const id of names.split(',')) if (id) void loadCoach(id); }, [names]);
  if (!packs?.length) return null;
  const here = mine.flatMap((p) => coaches[p.id] ?? []);
  return (
    <section className="mt-5 border-t border-line pt-4 first:mt-0 first:border-t-0 first:pt-0" aria-labelledby="voiced-title">
      <h3 id="voiced-title" className="text-lg">Voiced coaches for Game Review</h3>
      <p className="text-muted">They talk with a voice of their own, recorded for every line.{mine.length > 0 && ' Pick who talks in the report, the moves and the story. Everywhere else your usual coach stays.'}</p>
      {here.length > 0 && <Tiles coaches={here} />}
      {coaches[reviewCoach] && <Card key={reviewCoach} coach={coaches[reviewCoach]} />}
      {mine.map(({ id }) => !coaches[id] && (
        <p key={id} className="mt-3 flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3" role="status">
          <span className="flex-1 text-muted">{failed[id]?.text ?? 'Loading the coach'}</span>
          {failed[id]?.again && <button type="button" className="btn min-h-9!" onClick={() => void loadCoach(id)}>Try again</button>}
        </p>
      ))}
      {mine.length > 0 && (
        <div className="mt-3">
          <Pick legend="Jokes" value={jokes} options={(Object.keys(JOKES) as JokeLevel[]).map((k) => [k, JOKES[k][0]])} onChange={(v) => useSettings.getState().set({ jokes: v })} />
          <p className="text-sm text-muted" aria-live="polite">{JOKES[jokes][1]}{jokes !== 'savage' && coaches[reviewCoach]?.book.swears && ` ${coaches[reviewCoach].name} swears only on Savage.`}</p>
        </div>
      )}
      {packs.some((p) => p.lock && !opened.includes(p.id)) && <CodeField />}
    </section>
  );
}
