import { useEffect, type ReactNode } from 'react';
import { canSpeak, speak, stopSpeaking } from '@/audio/speech';
import { ERROR_LABELS, LABELS } from '@/config/labels';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { CoachText, Says } from '@/ui/common/Coach';
import { Icon, type IconName } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { ScoreChip } from '@/ui/panels/EngineLines';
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

const Action = ({ icon, children, onClick }: { icon: IconName; children: ReactNode; onClick: () => void }) => (
  <button type="button" className="btn px-3!" onClick={onClick}><Icon name={icon} size={17} />{children}</button>
);

/** Turns the coach's voice on and off. */
export function SpeechButton() {
  const on = useSettings((s) => s.speech);
  if (!canSpeak()) return null;
  const label = on ? 'Stop reading comments aloud' : 'Read comments aloud';
  return <button type="button" className="btn btn-quiet btn-icon" aria-label={label} title={label} onClick={() => useSettings.getState().set({ speech: !on })}><Icon name={on ? 'sound' : 'mute'} size={21} /></button>;
}

/** What the coach says about the move on the board, with what can be done about it. */
export function CoachCard({ game, review, ply, text, onNext }: { game: GameRecord; review: GameReview; ply: number; text: string; onNext: () => void }) {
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
  const better = m?.bestUci && m.bestUci !== m.uci && !['best', 'brilliant', 'great', 'book', 'forced'].includes(m.label);
  const last = index === review.moves.length - 1;
  return (
    <div className="px-4 py-3">
      <Says live>
        {m ? (
          <h2 className="flex items-center gap-2 font-sans text-[1.05rem] font-bold">
            <LabelIcon id={m.label} size={26} />
            <span className="flex flex-1 flex-wrap items-center gap-x-1.5"><San san={m.san} size={18} /><span>{LABELS[m.label].phrase}</span></span>
            <span title="Evaluation after the move"><ScoreChip line={m} /></span>
          </h2>
        ) : <h2 className="text-[1.05rem]">{game.opening ?? 'The starting position'}</h2>}
        <p className="mt-1 leading-snug"><CoachText text={text} /></p>
      </Says>
      <div className="mt-3 flex flex-wrap gap-2">
        {better && <Action icon="play" onClick={() => showBestLine(review, index)}>Show best line</Action>}
        {m?.label === 'tricky' && <Action icon="eye" onClick={() => showTrap(review, index)}>Show the trap</Action>}
        {m?.label === 'brilliant' && m.sacrifice?.line && <Action icon="play" onClick={() => showAccepted(review, index)}>If it is taken</Action>}
        {m && ERROR_LABELS.has(m.label) && m.bestUci && <Action icon="refresh" onClick={() => useSession.getState().startRetry(index)}>Retry</Action>}
        {m && <button type="button" className="btn btn-icon" aria-label="Why this label?" title="Why this label?" aria-pressed={debug} onClick={() => useSettings.getState().set({ debug: !debug })}><Icon name="help" size={20} /></button>}
        {last ? <button type="button" className="btn btn-solid flex-1" onClick={() => useSession.getState().setMode('story')}>Read the game story</button>
          : <button type="button" className="btn btn-solid flex-1" onClick={onNext}>Next</button>}
      </div>
    </div>
  );
}
