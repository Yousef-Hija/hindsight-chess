import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playClip, stopSpeaking, useHushed } from '@/audio/speech';
import { gameStory } from '@/core/coach/story';
import type { ReviewTalk } from '@/core/coach/voiced/review';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { sideOf, type VoicedCoach } from '@/store/voiced';
import { useDocked, Words } from '@/ui/common/BoardLayout';
import { calm } from '@/ui/common/calm';
import { CoachText, Says } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';
import { MoveChips } from '@/ui/review/MoveChips';
import { ClipStatus } from './VoicedCard';
import { VoicedFace, VoicedFaceButton } from './VoicedFace';

type Step = ReturnType<ReviewTalk['summary']>[number];

/** The sound of a move on the board gets out of the way of the words. */
const MOVE_MS = 300;
/** A breath between two clips. */
const BREATH_MS = 260;
/** A clip counts as heard after this long, and the page as read. */
const [HEARD_MS, READ_MS] = [700, 2500];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const filesOf = (steps: readonly Step[]): string[] => steps.flatMap(({ remark }) => (remark ? [remark.comment.line.file] : []));

/**
 * Tells the summary from top to bottom, and shows the moves it is about on the board. It starts by itself the first time, and
 * stops as soon as the reader goes to a move of their own choice.
 */
function useTelling(coach: VoicedCoach, steps: readonly Step[]): { at: number | null; toggle: () => void; broken: boolean } {
  const on = useSettings((s) => s.speech);
  const hushed = useHushed();
  const [at, setAt] = useState<number | null>(null);
  const [broken, setBroken] = useState(false);
  const run = useRef(0);
  /** The move on the board that belongs to the telling. */
  const shown = useRef<number | null>(null);

  const stop = useCallback(() => {
    run.current++;
    shown.current = null;
    setAt(null);
    stopSpeaking();
  }, []);

  const start = useCallback(async () => {
    const mine = ++run.current;
    const going = () => mine === run.current;
    shown.current = useSession.getState().ply;
    setBroken(false);
    coach.clips.ready(filesOf(steps.slice(0, 3)));
    for (const [i, { ply, remark }] of steps.entries()) {
      if (!remark) continue;
      setAt(i);
      if (ply !== undefined && ply !== useSession.getState().ply) {
        shown.current = ply;
        useSession.getState().goto(ply);
        await wait(MOVE_MS);
        if (!going()) return;
      }
      const sound = () => coach.clips.sound(remark.comment.line.file).catch((e) => {
        setBroken(true);
        throw e;
      });
      const whole = playClip(sound, coach.id, { started: () => void setTimeout(() => going() && remark.said(), HEARD_MS) });
      coach.clips.ready(filesOf(steps.slice(i + 1, i + 3)));
      if (!(await whole) || !going()) break;
      await wait(BREATH_MS);
      if (!going()) return;
    }
    if (!going()) return;
    shown.current = null;
    setAt(null);
  }, [coach, steps]);

  useEffect(() => {
    if (hushed) return;
    if (!on) {
      const t = setTimeout(() => steps.forEach((s) => s.remark?.said()), READ_MS);
      return () => clearTimeout(t);
    }
    const t = steps.find((s) => s.remark)?.remark!.old ? 0 : window.setTimeout(() => void start(), MOVE_MS);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [on, hushed, steps, start, stop]);

  useEffect(() => useSession.subscribe((s, was) => {
    if (s.ply !== was.ply && shown.current !== null && s.ply !== shown.current) stop();
  }), [stop]);

  return { at, broken, toggle: () => (at === null ? void start() : stop()) };
}

/** What a voiced coach has to say about the whole game, beside the facts it is about. */
export function VoicedStory({ coach, talk, game, review, you }: { coach: VoicedCoach; talk: ReviewTalk; game: GameRecord; review: GameReview; you: ColorChar }) {
  const steps = useMemo(() => talk.summary(you), [talk, you]);
  const written = useMemo(() => gameStory(game, review, 'marlow', you).parts, [game, review, you]);
  const ply = useSession((s) => s.ply);
  const { goto } = useSession.getState();
  const page = useRef<HTMLDivElement>(null);
  const { at, toggle, broken } = useTelling(coach, steps);
  const docked = useDocked();
  // Follows the words down the page, unless they are in view at the bottom of the window.
  useEffect(() => {
    if (at !== null && !docked) page.current?.querySelector(`[data-step="${at}"]`)?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  }, [at, docked]);
  const names = useMemo(() => new Map(review.moves.map((m) => [moveName(review, m.index), m.index + 1])), [review]);
  const open = (san: string) => {
    const to = names.get(san);
    return to === undefined ? undefined : () => goto(to);
  };
  const now = (i: number) => ({ 'data-step': i, 'data-now': at === i || undefined });
  const sayer = (i: number) => steps[i].remark?.comment.line.other ?? false;
  /** What is said in a step. With two personalities, a small picture tells whose words they are. */
  const words = (i: number, alone = false) => {
    const { remark } = steps[i];
    if (!remark) return null;
    const { text } = remark.comment.line;
    if (!coach.other || alone) return <p className="leading-snug">{text}</p>;
    return <p className="flex gap-2 leading-snug"><VoicedFace coach={coach} other={sayer(i)} size={24} className="rounded!" still />{text}</p>;
  };
  const numbered = steps.map((s, i) => ({ ...s, i }));
  const [middle, work] = [numbered.filter((s) => s.title && !s.work), numbered.filter((s) => s.work)];
  const last = steps.length - 1;
  const told = docked ? (at ?? 0) : 0;
  const side = sideOf(coach, sayer(told));
  return (
    <div ref={page} className="thin-scroll min-h-0 flex-1 roomy:overflow-y-auto">
      <Words>
        <div className={`flex items-start gap-1 ${docked ? '' : 'px-4 py-4'}`}>
          <div className="min-w-0 flex-1" {...now(told)}><Says face={<VoicedFaceButton coach={coach} other={sayer(told)} />} glow={side.glow} below={<ClipStatus name={side.name} said={{ broken, again: toggle }} />}><p className="text-sm text-muted">{steps[told].title ?? side.name}</p>{words(told, true)}</Says></div>
          <button type="button" className="btn btn-quiet btn-icon -mr-2" aria-label={at === null ? 'Hear the summary' : 'Stop'} title={at === null ? 'Hear it' : 'Stop'} onClick={toggle}><Icon name={at === null ? 'play' : 'pause'} /></button>
        </div>
      </Words>
      <ol className="grid gap-2 px-2 pb-4">
        {middle.map(({ i, title, note, ply: p }) => (
          <li key={i} className="rounded-lg px-2 py-1 data-now:bg-raised" {...now(i)}>
            <h2 className="flex flex-wrap items-center justify-between gap-2 text-lg">
              {title}
              {p !== undefined && <button type="button" className="chip min-h-8! px-2! text-ink!" aria-current={p === ply ? 'step' : undefined} onClick={() => goto(p)}><LabelIcon id={review.moves[p - 1].label} size={16} /><San san={moveName(review, p - 1)} size={15} /></button>}
            </h2>
            {words(i)}
            {note && <p className="mt-1 text-sm text-muted"><CoachText text={note} open={open} /></p>}
          </li>
        ))}
      </ol>
      {work.length > 0 && (
        <section className="border-t border-line bg-raised px-4 py-4" aria-label="Things to work on">
          <h2 className="text-xl">{work.length === 3 ? 'Three things to work on' : 'What to work on'}</h2>
          <ol className="mt-3 grid gap-2">
            {work.map(({ i, title, note, work: w }, n) => (
              <li key={i} className="panel flex gap-3 p-3.5 data-now:shadow-[inset_0_0_0_2px_var(--accent)]" {...now(i)}>
                <span className="font-display text-2xl leading-none font-bold" aria-hidden="true">{n + 1}</span>
                <div className="flex-1">
                  <h3 className="text-[1.05rem]">{title}</h3>
                  <div className="mt-0.5">{words(i)}</div>
                  {note && <p className="mt-1.5 text-sm text-muted">{note}</p>}
                  {w!.plies.length > 0 && <MoveChips review={review} title={title!} plies={w!.plies} />}
                </div>
              </li>
            ))}
          </ol>
          {steps[last].remark && <div className="mt-3 rounded-lg px-1 py-1 font-semibold data-now:shadow-[inset_0_0_0_2px_var(--accent)]" {...now(last)}>{words(last)}</div>}
        </section>
      )}
      <section className="grid gap-3 border-t border-line px-4 py-4" aria-label="The game in short">
        {written.map((p) => <div key={p.title}><h2 className="text-lg">{p.title}</h2><p className="mt-1"><CoachText text={p.text} open={open} /></p></div>)}
      </section>
    </div>
  );
}
