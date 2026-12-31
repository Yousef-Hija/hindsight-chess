import { useMemo, useReducer } from 'react';
import { useSpeaking } from '@/audio/speech';
import { ERROR_LABELS } from '@/config/labels';
import { reasonFor } from '@/core/coach/comment';
import type { ReviewTalk } from '@/core/coach/voiced/review';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { showCoaches } from '@/store/ui';
import { useSettings } from '@/store/settings';
import { loadCoach, sideOf, type Failure, type VoicedCoach } from '@/store/voiced';
import { CoachText, Says } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { MoveCard } from '@/ui/review/CoachCard';
import { useClips, useSaid, type Said } from './useSaid';
import { VoicedFaceButton } from './VoicedFace';

/** Where the voice is when it can't be heard. Nothing while all is well. */
export function ClipStatus({ name, said }: { name: string; said: Pick<Said, 'broken' | 'again'> }) {
  const blocked = useSpeaking((s) => s.blocked);
  if (blocked) return <button type="button" className="btn mt-2.5 w-full"><Icon name="sound" size={18} />Tap to hear {name}</button>;
  if (!said.broken) return null;
  return (
    <div className="mt-2.5 flex items-center gap-3 rounded-lg bg-raised px-3 py-2 text-sm" role="status">
      <span className="flex-1">This clip didn't load.</span>
      <button type="button" className="btn min-h-9! px-3!" onClick={said.again}>Try again</button>
    </div>
  );
}

/** Stands in for a coach who will be here in a moment. */
export const Nobody = () => <span className="mt-0.5 size-[60px] shrink-0 animate-pulse rounded-lg bg-raised" aria-hidden="true" />;

/** The coach who was chosen isn't here, so the usual one talks. */
export function CoachMissing({ pack, failure }: { pack: string; failure: Failure }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm" role="status">
      <span className="flex-1">{failure.text}</span>
      <button type="button" className="btn min-h-8! px-3! text-sm" onClick={() => (failure.again ? void loadCoach(pack) : showCoaches(true))}>{failure.again ? 'Try again' : 'Choose'}</button>
    </div>
  );
}

/** Whoever goes on finds the clips for the next moves ready, and for the last ones. The rest of the game arrives in the background. */
function useClipsAround(coach: VoicedCoach, talk: ReviewTalk, ply: number, last: number, stops: readonly number[] | undefined): void {
  const at = (plies: readonly (number | undefined)[]) => [...new Set(plies.flatMap((p) => (p !== undefined && p >= 0 && p <= last ? talk.clipsAt(p) : [])))];
  const soon = () => at([ply, stops?.find((p) => p > ply), ply + 1, ply - 1, stops?.findLast((p) => p < ply), ply + 2, ply - 2]);
  const later = () => at([...Array.from({ length: last - ply + 1 }, (_, i) => ply + i), ...Array.from({ length: ply }, (_, i) => ply - 1 - i)]);
  useClips(coach, soon, later, ply);
}

interface Props {
  coach: VoicedCoach;
  talk: ReviewTalk;
  game: GameRecord;
  review: GameReview;
}

/**
 * Calls the other personality of a coach. Where they come and go by themselves, it is for a while. Otherwise it stays, like in the options.
 * `other` is the one who talks now.
 */
function TurnButton({ coach, other, onTurn }: { coach: VoicedCoach; other: boolean; onTurn: () => void }) {
  const mode = useSettings((s) => s.otherSide);
  if (!coach.other) return null;
  const label = `Call ${sideOf(coach, !other).name}`;
  const turn = () => (mode === 'auto' ? onTurn() : useSettings.getState().set({ otherSide: other ? 'off' : 'on' }));
  return <button type="button" className="btn btn-icon" aria-label={label} title={label} onClick={turn}><Icon name="mask" size={20} /></button>;
}

/** The move on the board with what a voiced coach says about it. The words in the bubble are the ones that are heard. */
export function VoicedCard({ coach, talk, game, review, ply, stops, onNext }: Props & { ply: number; stops?: readonly number[]; onNext: () => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const remark = talk.at(ply);
  const other = talk.otherAt(ply);
  const { name, glow } = sideOf(coach, other);
  const said = useSaid(coach, remark);
  useClipsAround(coach, talk, ply, review.moves.length, stops);
  const m = review.moves[ply - 1];
  // The remark is about the kind of move. What was wrong with this very one stands below, unspoken.
  const why = useMemo(() => (m && ERROR_LABELS.has(m.label) ? reasonFor(game, review, m.index) : null), [game, review, m]);
  const talking = said.talking;
  return (
    <MoveCard game={game} review={review} ply={ply} onNext={onNext} face={<VoicedFaceButton coach={coach} other={other} />} glow={glow}
      below={<ClipStatus name={name} said={said} />}
      about={why && <CoachText text={why} />}
      more={<>
        {remark && <button type="button" className="btn btn-icon" aria-label={`Hear ${name} again`} title="Hear it again" aria-disabled={talking} onClick={() => !talking && said.again()}><Icon name="sound" size={20} /></button>}
        <TurnButton coach={coach} other={other} onTurn={() => { talk.turn(ply); redraw(); }} />
      </>}
    >
      {remark?.comment.line.text ?? 'Nothing to say about this one.'}
    </MoveCard>
  );
}

/** The first words of a voiced coach, above the report. */
export function VoicedGreeting({ coach, talk, review }: Omit<Props, 'game'>) {
  const remark = talk.at(0);
  const other = talk.otherAt(0);
  const { name, glow } = sideOf(coach, other);
  const said = useSaid(coach, remark, 300);
  useClipsAround(coach, talk, 0, review.moves.length, undefined);
  return <Says face={<VoicedFaceButton coach={coach} other={other} />} glow={glow} below={<ClipStatus name={name} said={said} />}><p className="leading-snug">{remark?.comment.line.text ?? 'Hello.'}</p></Says>;
}
