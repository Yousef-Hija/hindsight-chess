import type { ReactNode } from 'react';
import { useReadAloud } from '@/audio/speech';
import { ERROR_LABELS, LABELS } from '@/config/labels';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { Words } from '@/ui/common/BoardLayout';
import { CoachText, Says } from '@/ui/common/Coach';
import { Icon, type IconName } from '@/ui/common/Icon';
import { VoiceStatus } from '@/ui/common/Voice';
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

interface MoveCardProps {
  game: GameRecord;
  review: GameReview;
  ply: number;
  onNext: () => void;
  /** Who talks, if it isn't the reader's usual coach. */
  face?: ReactNode;
  glow?: string;
  /** Under the bubble. */
  below: ReactNode;
  /** More about the move, which the coach doesn't say. */
  about?: ReactNode;
  /** More buttons. */
  more?: ReactNode;
  /** What the coach says. */
  children: ReactNode;
}

/** The move on the board with a coach's words about it, and what can be done about it. */
export function MoveCard({ game, review, ply, onNext, face, glow, below, about, more, children }: MoveCardProps) {
  const debug = useSettings((s) => s.debug);
  const index = ply - 1;
  const m = review.moves[index];
  const better = m?.bestUci && m.bestUci !== m.uci && !['best', 'brilliant', 'great', 'book', 'forced'].includes(m.label);
  const last = index === review.moves.length - 1;
  return (
    <div className="px-4 py-3">
      <Words>
        <Says live face={face} glow={glow} below={below}>
          {m ? (
            <h2 className="flex items-center gap-2 font-sans text-[1.05rem] font-bold">
              <LabelIcon id={m.label} size={26} />
              <span className="flex flex-1 flex-wrap items-center gap-x-1.5"><San san={m.san} size={18} /><span>{LABELS[m.label].phrase}</span></span>
              <span title="Evaluation after the move"><ScoreChip line={m} /></span>
            </h2>
          ) : <h2 className="text-[1.05rem]">{game.opening ?? 'The starting position'}</h2>}
          <p className="mt-1 leading-snug">{children}</p>
        </Says>
      </Words>
      {about && <p className="mt-2.5 text-sm text-muted first:mt-0">{about}</p>}
      <div className="mt-3 flex flex-wrap gap-2 first:mt-0">
        {better && <Action icon="play" onClick={() => showBestLine(review, index)}>Show best line</Action>}
        {m?.label === 'tricky' && <Action icon="eye" onClick={() => showTrap(review, index)}>Show the trap</Action>}
        {m?.label === 'brilliant' && m.sacrifice?.line && <Action icon="play" onClick={() => showAccepted(review, index)}>If it is taken</Action>}
        {m && ERROR_LABELS.has(m.label) && m.bestUci && <Action icon="refresh" onClick={() => useSession.getState().startRetry(index)}>Retry</Action>}
        {more}
        {m && <button type="button" className="btn btn-icon" aria-label="Why this label?" title="Why this label?" aria-pressed={debug} onClick={() => useSettings.getState().set({ debug: !debug })}><Icon name="help" size={20} /></button>}
        {last ? <button type="button" className="btn btn-solid flex-1" onClick={() => useSession.getState().setMode('story')}>Read the game story</button>
          : <button type="button" className="btn btn-solid flex-1" onClick={onNext}>Next</button>}
      </div>
    </div>
  );
}

/** What the reader's usual coach says about the move on the board. `upcoming` is what they will say next. */
export function CoachCard({ text, upcoming, ...card }: Pick<MoveCardProps, 'game' | 'review' | 'ply' | 'onNext'> & { text: string; upcoming: readonly (string | undefined)[] }) {
  useReadAloud(text, 'review', { key: card.ply, next: upcoming });
  return <MoveCard {...card} below={<VoiceStatus place="review" />}><CoachText text={text} /></MoveCard>;
}
