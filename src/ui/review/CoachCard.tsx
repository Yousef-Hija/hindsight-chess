import { useEffect, type ReactNode } from 'react';
import { canSpeak, speak, stopSpeaking } from '@/audio/speech';
import { ERROR_LABELS, LABELS } from '@/config/labels';
import { formatScore } from '@/core/engine/uci';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { CoachFace, CoachText } from '@/ui/common/Coach';
import { Icon, type IconName } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

/** Engine lines get speculative toward the end, so only this much is played out. */
const SHOWN_PLIES = 10;

/** Plays a stored line from the review on the board. */
export function showBestLine(review: GameReview, index: number): void {
  const m = review.moves[index];
  const s = useSession.getState();
  s.showLine('line', 'Best line', index, m.bestLine.slice(0, SHOWN_PLIES));
  s.setAutoplay(true);
}
export function showTrap(review: GameReview, index: number): void {
  const reply = review.moves[index].trap?.replies[0];
  if (!reply) return;
  const s = useSession.getState();
  s.showLine('trap', 'The trap', index + 1, reply.line.slice(0, SHOWN_PLIES));
  s.setAutoplay(true);
}
export function showAccepted(review: GameReview, index: number): void {
  const line = review.moves[index].sacrifice?.line;
  if (!line) return;
  const s = useSession.getState();
  s.showLine('line', 'If the offer is taken', index + 1, line.slice(0, SHOWN_PLIES));
  s.setAutoplay(true);
}

const Action = ({ icon, children, onClick, pressed }: { icon: IconName; children: ReactNode; onClick: () => void; pressed?: boolean }) => (
  <button type="button" className={`chip min-h-9! ${pressed ? '' : 'text-ink!'}`} aria-pressed={pressed} onClick={onClick}><Icon name={icon} size={16} />{children}</button>
);

/** Turns the coach's voice on and off. */
export function SpeechButton() {
  const on = useSettings((s) => s.speech);
  if (!canSpeak()) return null;
  const label = on ? 'Stop reading comments aloud' : 'Read comments aloud';
  return <button type="button" className="btn btn-quiet btn-icon -my-1 min-h-9! w-9!" aria-label={label} title={label} onClick={() => useSettings.getState().set({ speech: !on })}><Icon name={on ? 'sound' : 'mute'} size={19} /></button>;
}

/** What the coach says about the move on the board, with what can be done about it. */
export function CoachCard({ game, review, ply, text }: { game: GameRecord; review: GameReview; ply: number; text: string }) {
  const debug = useSettings((s) => s.debug);
  const coach = useSettings((s) => s.coach);
  const aloud = useSettings((s) => s.speech);
  useEffect(() => {
    if (!aloud) return;
    // Leave the move and its label sound a moment of their own.
    const t = setTimeout(() => speak(text, coach), 350);
    return () => {
      clearTimeout(t);
      stopSpeaking();
    };
  }, [aloud, text, coach, ply]);
  const index = ply - 1;
  const m = review.moves[index];
  if (!m)
    return (
      <div className="flex gap-3 px-4 py-3">
        <CoachFace />
        <div className="flex-1">
          <h2 className="flex items-center gap-2 text-lg"><span className="flex-1">{game.opening ?? 'The starting position'}</span><SpeechButton /></h2>
          <p className="mt-1"><CoachText text={text} /></p>
        </div>
      </div>
    );
  const better = m.bestUci && m.bestUci !== m.uci && !['best', 'brilliant', 'great', 'book', 'forced'].includes(m.label);
  return (
    <div className="px-4 py-3" aria-live="polite">
      <div className="flex gap-3">
        <CoachFace />
        <div className="flex-1">
          <h2 className="flex items-center gap-2 font-sans text-[1.08rem] font-bold">
            <LabelIcon id={m.label} size={26} />
            <span className="flex flex-1 flex-wrap items-center gap-x-1.5"><San san={moveName(review, index)} size={18} /><span>{LABELS[m.label].phrase}</span></span>
            <span className="num rounded-md bg-raised px-1.5 text-[0.95rem]" title="Evaluation after the move">{formatScore(m.score)}</span>
            <SpeechButton />
          </h2>
          <p className="mt-1.5 flat:text-[0.95rem]"><CoachText text={text} /></p>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {better && <Action icon="play" onClick={() => showBestLine(review, index)}>Show best line</Action>}
        {m.label === 'tricky' && <Action icon="eye" onClick={() => showTrap(review, index)}>Show the trap</Action>}
        {m.label === 'brilliant' && m.sacrifice?.line && <Action icon="play" onClick={() => showAccepted(review, index)}>If it is taken</Action>}
        {ERROR_LABELS.has(m.label) && m.bestUci && <Action icon="refresh" onClick={() => useSession.getState().startRetry(index)}>Retry</Action>}
        {index === review.moves.length - 1 && <Action icon="book" onClick={() => useSession.getState().setMode('story')}>Read the game story</Action>}
        <Action icon="bug" pressed={debug} onClick={() => useSettings.getState().set({ debug: !debug })}>Why this label?</Action>
      </div>
    </div>
  );
}
