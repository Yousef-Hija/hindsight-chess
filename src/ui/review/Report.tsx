import { useMemo, type ReactNode } from 'react';
import { RATING } from '@/config/classification';
import { LABEL_ORDER, LABELS, type LabelId } from '@/config/labels';
import { formatClock } from '@/core/pgn/time';
import type { GameReview, SkillArea } from '@/core/review/types';
import { graphPoints, labelPlies, moveName, phaseStarts, pressureErrors, retryable, studentSide } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import { chooseSide, sideUnknown } from '@/store/derived';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { EvalGraph } from '@/ui/charts/EvalGraph';
import { TimeGraph } from '@/ui/charts/TimeGraph';
import { Icon } from '@/ui/common/Icon';
import { LabelIcon } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

const AREAS: [SkillArea, string][] = [['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame'], ['tactics', 'Tactics'], ['defense', 'Defense']];
const SIDE_NAME: Record<ColorChar, string> = { w: 'White', b: 'Black' };

function ScoreTile({ game, review, color }: { game: GameRecord; review: GameReview; color: ColorChar }) {
  const side = review.sides[color];
  const player = color === 'w' ? game.white : game.black;
  const quiet = color === 'w' ? 'text-[#5f5952]' : 'text-[#d6cfc4]';
  return (
    <div className={`rounded-lg border border-line p-3 ${color === 'w' ? 'bg-[#fbf9f4] text-[#26221f]' : 'bg-[#3a3532] text-[#f6f3ec]'}`}>
      <p className="truncate font-semibold">{player.name}</p>
      <p className={`text-sm ${quiet}`}>{player.rating === null ? SIDE_NAME[color] : `${SIDE_NAME[color]}, rated ${player.rating}`}</p>
      <p className="mt-2 text-[2.5rem] leading-none font-bold">{side.accuracy.toFixed(1)}</p>
      <p className={`text-sm ${quiet}`}>accuracy</p>
      <p className="mt-2 text-sm">{side.estimatedRating === null ? 'Too short to estimate a rating' : <>Played like <strong className="text-base">{side.estimatedRating}</strong> <span className={quiet}>(estimate)</span></>}</p>
    </div>
  );
}

function Count({ review, label, color }: { review: GameReview; label: LabelId; color: ColorChar }) {
  const n = review.sides[color].counts[label];
  if (!n) return <span className="num py-1 text-center text-faint">0</span>;
  const visit = () => {
    const plies = labelPlies(review, label, color);
    const s = useSession.getState();
    s.setMode('moves');
    s.setTour({ title: `${LABELS[label].name}, ${SIDE_NAME[color]}`, label, plies });
    s.goto(plies[0]);
  };
  return (
    <button type="button" onClick={visit} className="num mx-auto min-h-8 min-w-12 rounded-md px-2 text-[1.05rem] font-bold hover:bg-raised" aria-label={`${n} ${LABELS[label].name} by ${SIDE_NAME[color]}, show them`}>{n}</button>
  );
}

/** Both sides next to each other, with what is compared in the middle. */
const Table = ({ name, children }: { name: string; children: ReactNode }) => (
  <div role="table" aria-label={name}>
    <div role="row" className="sr-only"><span role="columnheader">White</span><span role="columnheader">{name}</span><span role="columnheader">Black</span></div>
    {children}
  </div>
);

const Row = ({ left, name, right, hint }: { left: ReactNode; name: ReactNode; right: ReactNode; hint?: string }) => (
  <div role="row" className="grid grid-cols-[1fr_9.5rem_1fr] items-center border-t border-line nth-2:border-t-0" title={hint}>
    <div role="cell" className="grid">{left}</div>
    <div role="rowheader" className="flex items-center gap-2 font-medium">{name}</div>
    <div role="cell" className="grid">{right}</div>
  </div>
);

function Grade({ review, color, area }: { review: GameReview; color: ColorChar; area: SkillArea }) {
  const a = review.sides[color].areas[area];
  if (a.grade === null || a.accuracy === null) return <span className="py-1.5 text-center text-sm text-faint" title={`${a.moves} ${a.moves === 1 ? 'move' : 'moves'}, too few to grade`}><span aria-hidden="true">–</span><span className="sr-only">too few moves</span></span>;
  return (
    <span className="py-1.5 text-center" title={`${a.moves} moves`}>
      <strong className="font-display text-[1.05rem]">{a.grade}</strong> <span className="num text-sm text-muted">{a.accuracy.toFixed(0)}</span>
    </span>
  );
}

/** Shown until the reader has said which side was theirs. */
function SidePrompt({ game }: { game: GameRecord }) {
  const { strangersUntil, set } = useSettings();
  if (!sideUnknown(game, strangersUntil)) return null;
  return (
    <div className="px-4 py-4">
      <h2 className="text-base">Which side were you?</h2>
      <p className="mt-0.5 text-sm text-muted">Your mistakes then become training puzzles, and the game counts in your insights.</p>
      <div className="mt-2 flex gap-2">
        {(['w', 'b'] as const).map((c) => <button key={c} type="button" className="btn min-w-0 flex-1" onClick={() => { useSession.setState({ orientation: c }); void chooseSide(game.id, c); }}>
          <span className="truncate">{(c === 'w' ? game.white : game.black).name}</span></button>)}
        <button type="button" className="btn btn-quiet" onClick={() => set({ strangersUntil: game.importedAt })}>Neither</button>
      </div>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="px-4 py-4">
    <h2 className="mb-2 text-base">{title}</h2>
    {children}
  </section>
);

export function Report({ game, review, intro }: { game: GameRecord; review: GameReview; intro?: ReactNode }) {
  const points = useMemo(() => graphPoints(review), [review]);
  const phases = useMemo(() => phaseStarts(review), [review]);
  const pressed = useMemo(() => pressureErrors(game, review), [game, review]);
  const ply = useSession((s) => s.ply);
  const { goto, setMode } = useSession.getState();
  const mistakes = retryable(review, studentSide(game, review)).length;
  const timed = game.moves.some((m) => m.spent !== undefined);
  const walk = () => {
    setMode('moves');
    goto(1);
  };
  return (
    <>
      <div className="thin-scroll min-h-0 flex-1 divide-y divide-line roomy:overflow-y-auto">
        {intro}
        <div className="px-4 py-4">
          <EvalGraph points={points} ply={ply} onPick={(p) => goto(p)} height={104} phases={phases} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <ScoreTile game={game} review={review} color="w" />
            <ScoreTile game={game} review={review} color="b" />
          </div>
          <p className="mt-2 text-sm text-muted">The rating is an estimate of how strong this one game was. It is typically about {RATING.typicalMiss} points away from the player's own.</p>
        </div>
        <SidePrompt game={game} />
        <Section title="Every move, by label">
          <Table name="Labels">
            {LABEL_ORDER.map((id) => (
              <Row key={id} hint={LABELS[id].hint} left={<Count review={review} label={id} color="w" />} right={<Count review={review} label={id} color="b" />}
                name={<><LabelIcon id={id} size={22} />{LABELS[id].name}</>} />
            ))}
          </Table>
        </Section>
        <Section title="Grades">
          <Table name="Grades">
            {AREAS.map(([area, name]) => <Row key={area} name={name} left={<Grade review={review} color="w" area={area} />} right={<Grade review={review} color="b" area={area} />} />)}
          </Table>
          {AREAS.some(([area]) => (['w', 'b'] as const).some((c) => review.sides[c].areas[area].grade === null)) && <p className="mt-2 text-sm text-muted">A dash means too few moves to grade.</p>}
        </Section>
        <Section title="Time">
          {timed ? (
            <>
              <TimeGraph game={game} review={review} ply={ply} onPick={(p) => goto(p)} />
              {pressed.length > 0 ? (
                <>
                  <h3 className="mt-3 font-sans text-sm font-semibold">Errors with little time left</h3>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {pressed.map(({ move, left }) => (
                      <li key={move.index}>
                        <button type="button" className="chip text-ink!" onClick={() => { setMode('moves'); goto(move.index + 1); }}>
                          <LabelIcon id={move.label} size={16} /><San san={moveName(review, move.index)} size={15} />{left !== null && <span className="num text-muted">{formatClock(left)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : <p className="mt-2 text-sm text-muted">No errors came from time pressure.</p>}
            </>
          ) : <p className="text-muted">{game.timeControl.speed === 'correspondence' ? 'Daily games have no running clock.' : 'This game came without clock times.'}</p>}
        </Section>
      </div>
      <div className="grid gap-2 border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        <button type="button" className="btn btn-solid btn-lg" onClick={walk}>Walk through the game</button>
        {/* The tabs lead to the same two places, so a low window gives the room to the report. */}
        <div className="grid grid-cols-2 gap-2 low:hidden">
          <button type="button" className="btn" disabled={!review.moments.length} onClick={() => setMode('moments')}><Icon name="flag" size={18} />Key moments</button>
          <button type="button" className="btn" disabled={!mistakes} onClick={() => setMode('retry')}><Icon name="refresh" size={18} />{mistakes ? `Retry ${mistakes} ${mistakes === 1 ? 'mistake' : 'mistakes'}` : 'No mistakes'}</button>
        </div>
      </div>
    </>
  );
}
