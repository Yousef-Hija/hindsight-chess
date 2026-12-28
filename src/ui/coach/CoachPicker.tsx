import { useEffect, type KeyboardEvent } from 'react';
import { introduce, stopSpeaking, useSpeaking, useWay } from '@/audio/speech';
import { COACH_ORDER, VOICES, type CoachId } from '@/core/coach/voices';
import { strengthName } from '@/core/play/opponent';
import { usePlay } from '@/store/play';
import { navigate } from '@/store/route';
import { useSettings } from '@/store/settings';
import { CoachFace } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';

const COLUMNS = 5;
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS };

/** All coaches side by side. One of them, or none, is chosen. */
export function CoachGrid({ chosen, onPick, label }: { chosen: CoachId | null; onPick: (id: CoachId) => void; label: string }) {
  const at = chosen ? COACH_ORDER.indexOf(chosen) : 0;
  const steer = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!(e.key in STEP)) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (at + STEP[e.key] + COACH_ORDER.length) % COACH_ORDER.length;
    onPick(COACH_ORDER[next]);
    e.currentTarget.querySelectorAll('button')[next].focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5 sm:gap-2" onKeyDown={steer}>
      {COACH_ORDER.map((id, i) => (
        <button key={id} type="button" role="radio" aria-checked={chosen === id} tabIndex={i === at ? 0 : -1} aria-label={`${VOICES[id].name}, ${VOICES[id].role.toLowerCase()}`} title={VOICES[id].role} onClick={() => onPick(id)}
          className="choice grid min-w-0 overflow-hidden rounded-lg! text-center">
          <CoachFace id={id} size={100} className="block h-auto! w-full! rounded-none!" />
          <span className="truncate px-0.5 py-1 font-display text-[0.8rem] font-bold sm:text-base">{VOICES[id].name}</span>
        </button>
      ))}
    </div>
  );
}

/** Plays a coach's introduction, or stops it. */
export function HearButton({ id, short }: { id: CoachId; short?: boolean }) {
  const way = useWay();
  const talking = useSpeaking((s) => s.speaking && s.coach === id);
  if (way === 'none') return null;
  const label = talking ? 'Stop' : `Hear ${VOICES[id].name}`;
  return (
    <button type="button" className={`btn ${short ? 'btn-icon shrink-0' : ''}`} aria-label={label} title={short ? label : undefined} onClick={() => (talking ? stopSpeaking() : void introduce(id))}>
      <Icon name={talking ? 'pause' : 'sound'} size={18} />{!short && label}
    </button>
  );
}

/** Somebody was just chosen: they say hello, unless the reader wants silence everywhere. */
export function meet(id: CoachId): void {
  const { speech, speechPlay, speechPuzzles } = useSettings.getState();
  if (speech || speechPlay || speechPuzzles) void introduce(id);
}

/** Who comments on the games: ten to choose from, and more about the chosen one. */
export function CoachPicker({ onLeave }: { onLeave?: () => void }) {
  const id = useSettings((s) => s.coach);
  const v = VOICES[id];
  useEffect(() => stopSpeaking, []);
  const choose = (coach: CoachId) => {
    useSettings.getState().set({ coach });
    meet(coach);
  };
  const play = () => {
    onLeave?.();
    usePlay.getState().challenge(id);
    navigate({ screen: 'play' });
  };
  return (
    <>
      <CoachGrid label="Coach" chosen={id} onPick={choose} />
      <div className="mt-3 flex items-start gap-4 rounded-lg bg-raised p-3.5 sm:p-4" aria-live="polite">
        <CoachFace id={id} size={112} className="max-sm:size-20!" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl leading-tight font-bold">{v.name}</h3>
          <p className="text-muted">{v.role}</p>
          <p className="mt-1.5">{v.blurb}</p>
          <p className="mt-1 text-sm text-muted"><span className="font-semibold text-ink">{strengthName(v.rating)}</span> as an opponent. {v.plays}.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <HearButton id={id} />
            <button type="button" className="btn" onClick={play}><Icon name="play" size={16} />Play against {v.name}</button>
          </div>
        </div>
      </div>
    </>
  );
}
