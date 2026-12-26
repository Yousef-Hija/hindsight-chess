import { useMemo } from 'react';
import { canSpeak, speak, stopSpeaking, useSpeaking } from '@/audio/speech';
import { gameStory, type WorkItem } from '@/core/coach/story';
import { VOICES } from '@/core/coach/voices';
import type { GameReview } from '@/core/review/types';
import { moveName, studentSide } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { CoachFace, CoachText } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

const SIDE: Record<ColorChar, string> = { w: 'White', b: 'Black' };

/** The coach's account of the whole game, ending in three things to work on. */
export function StoryPanel({ game, review }: { game: GameRecord; review: GameReview }) {
  const coach = useSettings((s) => s.coach);
  const picked = useSession((s) => s.storySide);
  const ply = useSession((s) => s.ply);
  const speaking = useSpeaking((s) => s.speaking);
  const side = picked ?? studentSide(game, review);
  const story = useMemo(() => gameStory(game, review, coach, side), [game, review, coach, side]);
  const { goto, setMode, setTour } = useSession.getState();
  const names = useMemo(() => new Map(review.moves.map((m) => [moveName(review, m.index), m.index + 1])), [review]);
  const open = (san: string) => {
    const at = names.get(san);
    return at === undefined ? undefined : () => goto(at);
  };
  const visit = (item: WorkItem) => {
    setMode('moves');
    setTour({ title: item.title, plies: item.plies });
    goto(item.plies[0]);
  };
  const aloud = () => {
    if (speaking) return stopSpeaking();
    speak([story.intro, ...story.parts.map((p) => p.text), story.workIntro, ...story.work.map((w) => `${w.title}. ${w.text}`)].join(' '), coach);
  };
  return (
    <div className="thin-scroll min-h-0 flex-1 roomy:overflow-y-auto">
      <div className="flex items-start gap-3 px-4 py-4">
        <CoachFace size={64} />
        <div className="flex-1">
          <p className="text-sm text-muted">{VOICES[coach].name}</p>
          <p className="text-[1.05rem]">{story.intro}</p>
        </div>
        {canSpeak() && <button type="button" className="btn btn-quiet btn-icon" aria-label={speaking ? 'Stop reading' : 'Read the story aloud'} title={speaking ? 'Stop reading' : 'Read aloud'} onClick={aloud}><Icon name={speaking ? 'mute' : 'sound'} /></button>}
      </div>
      <ol className="grid gap-4 px-4 pb-5">
        {story.parts.map((p) => (
          <li key={p.title}>
            <h2 className="text-lg">{p.title}</h2>
            <p className="mt-1"><CoachText text={p.text} open={open} /></p>
          </li>
        ))}
      </ol>
      <section className="border-t border-line bg-raised px-4 py-4" aria-label="Three things to work on">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl">Three things to work on</h2>
          <div className="flex gap-1" role="group" aria-label="Whose lessons">
            {(['w', 'b'] as const).map((c) => <button key={c} type="button" className="chip min-h-8!" aria-pressed={side === c} onClick={() => useSession.setState({ storySide: c })}>{SIDE[c]}</button>)}
          </div>
        </div>
        <p className="mt-1 text-muted">{story.workIntro}</p>
        <ol className="mt-3 grid gap-2">
          {story.work.map((w, n) => (
            <li key={w.id} className="panel flex gap-3 p-3.5">
              <span className="font-display text-2xl leading-none font-bold" aria-hidden="true">{n + 1}</span>
              <div className="flex-1">
                <h3 className="text-[1.05rem]">{w.title}</h3>
                <p className="mt-0.5">{w.text}</p>
                {w.plies.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {w.plies.slice(0, 4).map((p) => (
                      <button key={p} type="button" className="chip min-h-8! px-2! text-ink!" aria-current={p === ply ? 'step' : undefined} onClick={() => goto(p)}>
                        <LabelIcon id={review.moves[p - 1].label} size={16} /><San san={moveName(review, p - 1)} size={15} />
                      </button>
                    ))}
                    <button type="button" className="btn min-h-8! px-3! text-sm" onClick={() => visit(w)}>{w.plies.length === 1 ? 'Go to the move' : `Go through all ${w.plies.length}`}</button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
