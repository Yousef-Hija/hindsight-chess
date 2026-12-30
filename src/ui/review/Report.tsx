import { useMemo, type ReactNode } from 'react';
import { RATING } from '@/config/classification';
import { LABEL_ORDER, LABELS, type LabelId } from '@/config/labels';
import { formatClock } from '@/core/pgn/time';
import { rivalIn } from '@/core/play/opponent';
import type { GameReview, SkillArea } from '@/core/review/types';
import { graphPoints, labelPlies, moveName, phaseStarts, pressureErrors } from '@/core/review/view';
import type { ColorChar, GameRecord } from '@/core/types';
import { chooseSide, sideUnknown } from '@/store/derived';
import { useSession } from '@/store/session';
import { useSettings } from '@/store/settings';
import { EvalGraph } from '@/ui/charts/EvalGraph';
import { TimeGraph } from '@/ui/charts/TimeGraph';
import { Avatar } from '@/ui/board/PlayerBar';
import { Icon, type IconName } from '@/ui/common/Icon';
import { LabelIcon, labelInk } from '@/ui/common/bits';
import { San } from '@/ui/panels/San';

const AREAS: [SkillArea, string, IconName][] = [['opening', 'Opening', 'book'], ['middlegame', 'Middlegame', 'board'], ['endgame', 'Endgame', 'flag'], ['tactics', 'Tactics', 'target'], ['defense', 'Defense', 'shield']];
const SIDE_NAME: Record<ColorChar, string> = { w: 'White', b: 'Black' };
/** What stays when the table is folded. */
const TELLING: ReadonlySet<LabelId> = new Set(['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder']);

/** Both players side by side, with a sign for what is compared between them. */
const Table = ({ name, children }: { name: string; children: ReactNode }) => (
  <div role="table" aria-label={name} className="px-5 py-3">
    <div role="row" className="sr-only"><span role="columnheader">{name}</span><span role="columnheader">White</span><span role="columnheader">Black</span></div>
    {children}
  </div>
);

const Row = ({ name, white, sign, black, hint }: { name: ReactNode; white: ReactNode; sign?: ReactNode; black: ReactNode; hint?: string }) => (
  <div role="row" className="grid min-h-[33px] grid-cols-[5fr_2fr_2fr_2fr_1fr] items-center" title={hint}>
    <div role="rowheader" className="text-[0.89rem] font-semibold">{name}</div>
    <div role="cell" className="flex justify-center">{white}</div>
    <div aria-hidden="true" className="flex justify-center text-faint">{sign}</div>
    <div role="cell" className="flex justify-center">{black}</div>
  </div>
);

const Player = ({ game, color }: { game: GameRecord; color: ColorChar }) => (
  <span className="grid shrink-0 justify-items-center gap-1.5">
    <span className="max-w-[7.6rem] truncate text-[0.86rem] font-bold">{(color === 'w' ? game.white : game.black).name}</span>
    <Avatar color={color} face={rivalIn(game, color)} size={54} />
  </span>
);

const Box = ({ color, children }: { color: ColorChar; children: ReactNode }) => (
  <span className={`num grid h-[31px] min-w-[54px] place-items-center rounded-[4px] px-1.5 font-display text-[1.02rem] font-extrabold ${color === 'w' ? 'bg-white text-[#262421] ring-1 ring-line' : 'bg-[var(--black-box)] text-white'}`}>{children}</span>
);

function Count({ review, label, color }: { review: GameReview; label: LabelId; color: ColorChar }) {
  const n = review.sides[color].counts[label];
  const look = 'num grid h-[31px] min-w-11 place-items-center rounded-md font-display text-[1.08rem] font-extrabold';
  if (!n) return <span className={look} style={labelInk(label)}>0</span>;
  const visit = () => {
    const plies = labelPlies(review, label, color);
    const s = useSession.getState();
    s.setMode('moves');
    s.setTour({ title: `${LABELS[label].name}, ${SIDE_NAME[color]}`, label, plies });
    s.goto(plies[0]);
  };
  return <button type="button" onClick={visit} className={`${look} hover:bg-raised`} style={labelInk(label)} aria-label={`${n} ${LABELS[label].name} by ${SIDE_NAME[color]}, show them`}>{n}</button>;
}

function Grade({ review, color, area }: { review: GameReview; color: ColorChar; area: SkillArea }) {
  const a = review.sides[color].areas[area];
  if (a.grade === null || a.accuracy === null) return <span className="text-faint" title={`${a.moves} ${a.moves === 1 ? 'move' : 'moves'}, too few to grade`}><span aria-hidden="true">–</span><span className="sr-only">too few moves</span></span>;
  return (
    <span className="whitespace-nowrap" title={`${a.moves} moves`}>
      <strong className="font-display text-[1.1rem] font-extrabold">{a.grade}</strong> <span className="num text-[0.8rem] text-muted">{a.accuracy.toFixed(0)}</span>
    </span>
  );
}

/** Shown until the reader has said which side was theirs. */
function SidePrompt({ game }: { game: GameRecord }) {
  const { strangersUntil, set } = useSettings();
  if (!sideUnknown(game, strangersUntil)) return null;
  return (
    <div className="mx-5 my-2 rounded-lg bg-raised p-3">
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

export function Report({ game, review, onPick, intro, about }: { game: GameRecord; review: GameReview; onPick: (ply: number) => void; intro: ReactNode; about: ReactNode }) {
  const points = useMemo(() => graphPoints(review), [review]);
  const phases = useMemo(() => phaseStarts(review), [review]);
  const pressed = useMemo(() => pressureErrors(game, review), [game, review]);
  const ply = useSession((s) => s.ply);
  const folded = useSettings((s) => s.foldLabels);
  const { goto, setMode } = useSession.getState();
  const timed = game.moves.some((m) => m.spent !== undefined);
  const both = (cell: (color: ColorChar) => ReactNode) => ({ white: cell('w'), black: cell('b') });
  return (
    <>
      <div className="thin-scroll min-h-0 flex-1 roomy:overflow-y-auto">
        <div className="px-4 pt-3 pb-3">{intro}</div>
        <div className="px-5 pb-1"><EvalGraph points={points} ply={ply} onPick={onPick} height={76} phases={phases} /></div>
        <SidePrompt game={game} />
        <Table name="Players">
          <Row name="Players" {...both((c) => <Player game={game} color={c} />)} />
          <div className="mt-2"><Row name="Accuracy" {...both((c) => <Box color={c}>{review.sides[c].accuracy.toFixed(1)}</Box>)} /></div>
        </Table>
        <hr className="mx-5 border-line" />
        <Table name="Labels">
          {LABEL_ORDER.filter((id) => !folded || TELLING.has(id)).map((id) => (
            <Row key={id} hint={LABELS[id].hint} name={LABELS[id].name} sign={<LabelIcon id={id} size={21} />} {...both((c) => <Count review={review} label={id} color={c} />)} />
          ))}
        </Table>
        <button type="button" className="mx-auto -mt-2.5 mb-3 grid h-7 w-14 place-items-center rounded-md text-faint hover:bg-raised hover:text-ink" aria-label={folded ? 'Show every label' : 'Show fewer labels'} aria-expanded={!folded} onClick={() => useSettings.getState().set({ foldLabels: !folded })}><Icon name={folded ? 'down' : 'up'} size={20} /></button>
        <hr className="mx-5 border-line" />
        <Table name="Game rating and grades">
          <Row name={<>Game Rating <span className="block text-xs leading-tight font-normal text-muted">(estimate)</span></>} hint={`Drawn from this one game, so typically about ${RATING.typicalMiss} points away from the player's own rating`}
            {...both((c) => <Box color={c}>{review.sides[c].estimatedRating ?? '–'}</Box>)} />
          <div className="mt-2">{AREAS.map(([area, name, icon]) => <Row key={area} name={name} sign={<Icon name={icon} size={18} />} {...both((c) => <Grade review={review} color={c} area={area} />)} />)}</div>
        </Table>
        <hr className="mx-5 border-line" />
        <section className="px-5 py-4">
          <h2 className="text-center text-[1.12rem]">Advanced Stats</h2>
          {game.opening && <p className="mt-3 flex items-start gap-2"><Icon name="book" size={19} className="mt-0.5 text-faint" /><span className="font-semibold">{game.opening}</span></p>}
          <h3 className="mt-3 mb-1.5 text-[0.95rem]">Time</h3>
          {timed ? (
            <>
              <TimeGraph game={game} review={review} ply={ply} onPick={onPick} />
              {pressed.length > 0 ? (
                <>
                  <h3 className="mt-3 text-[0.95rem]">Errors with little time left</h3>
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {pressed.map(({ move, left }) => (
                      <li key={move.index}>
                        <button type="button" className="chip" onClick={() => { setMode('moves'); goto(move.index + 1); }}>
                          <LabelIcon id={move.label} size={16} /><San san={moveName(review, move.index)} size={15} />{left !== null && <span className="num text-muted">{formatClock(left)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : <p className="mt-2 text-sm text-muted">No errors came from time pressure.</p>}
            </>
          ) : <p className="text-sm text-muted">{game.timeControl.speed === 'correspondence' ? 'Daily games have no running clock.' : 'This game came without clock times.'}</p>}
          <p className="mt-4 text-sm text-muted">Game Rating is an estimate of how strong this one game was, typically about {RATING.typicalMiss} points away from the player's own rating. A dash in the grades means too few moves.</p>
          {about}
        </section>
      </div>
      <div className="bg-panel p-4 pt-3 wide:rounded-b-lg flat:sticky flat:bottom-0 flat:z-10">
        <button type="button" className="btn btn-solid btn-lg w-full" onClick={() => { setMode('moves'); goto(1); }}>Start Review</button>
      </div>
    </>
  );
}
