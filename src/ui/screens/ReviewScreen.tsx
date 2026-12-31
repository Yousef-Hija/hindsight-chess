import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { giveWay, playMove } from '@/audio/sound';
import { useReadAloud } from '@/audio/speech';
import { PRESETS } from '@/config/engine';
import type { ColorChar } from '@/core/chess/position';
import { coachScript } from '@/core/coach/comment';
import { mark } from '@/core/coach/say';
import { ReviewTalk, youIn } from '@/core/coach/voiced/review';
import { rivalIn } from '@/core/play/opponent';
import type { GameReview, Score } from '@/core/review/types';
import { graphPoints, phaseStarts, scoreAt } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
import { markSeen, openReview, ReviewAway } from '@/store/derived';
import { useLibrary } from '@/store/library';
import { useReviews } from '@/store/reviews';
import { navigate, useCameFrom } from '@/store/route';
import { boardView, useSession, type Mode } from '@/store/session';
import { useSettings, type DepthPreset } from '@/store/settings';
import { useSolver } from '@/store/solver';
import { useReviewCoach } from '@/store/voiced';
import type { Arrow } from '@/ui/board/Arrows';
import { LINE_COLOR, lineArrows } from '@/ui/board/lineArrows';
import { Board, type SquareMark } from '@/ui/board/Board';
import { PlayerBar } from '@/ui/board/PlayerBar';
import { EvalGraph } from '@/ui/charts/EvalGraph';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { Icon, type IconName } from '@/ui/common/Icon';
import { CoachText, Says } from '@/ui/common/Coach';
import { SpeechButton, VoiceStatus } from '@/ui/common/Voice';
import { Empty, LabelIcon, Progress } from '@/ui/common/bits';
import { PanelHead } from '@/ui/common/PanelHead';
import { REVIEW_ART } from '@/ui/common/navArt';
import { later } from '@/ui/common/later';
import { useKeys } from '@/ui/common/useKeys';
import { useLive, type LiveState } from '@/ui/common/useLive';
import { useUpright } from '@/ui/common/useUpright';
import { Controls, useAutoplay } from '@/ui/panels/Controls';
import { MoveList } from '@/ui/panels/MoveList';
import { AwayPanel } from '@/ui/review/AwayPanel';
import { CoachCard, MoveCard, showBestLine, showTrap } from '@/ui/review/CoachCard';
import { DebugPanel } from '@/ui/review/DebugPanel';
import { LinePanel } from '@/ui/review/LinePanel';
import { ProgressPanel } from '@/ui/review/ProgressPanel';
import { Report } from '@/ui/review/Report';
import { RetryPanel } from '@/ui/review/RetryPanel';
import { StoryPanel } from '@/ui/review/StoryPanel';
import { solverBoard, THREAT_COLOR } from '@/ui/training/solverBoard';
import { CoachMissing, Nobody, VoicedCard, VoicedGreeting } from '@/ui/voiced/VoicedCard';
import { VoicedStory } from '@/ui/voiced/VoicedStory';

const ShareDialog = later(() => import('@/ui/share/ShareDialog'));

const TABS: [Mode, string, IconName][] = [['summary', 'Report', 'report'], ['moves', 'Moves', 'list'], ['moments', 'Moments', 'star'], ['retry', 'Retry', 'refresh'], ['story', 'Story', 'book']];

/** The clock of each side at a point in the game. */
function clockAt(game: GameRecord, ply: number, color: ColorChar): number | null {
  if (!game.moves.some((m) => m.clock !== undefined)) return null;
  const offset = game.initialFen.split(' ')[1] === 'b' ? 1 : 0;
  for (let i = ply - 1; i >= 0; i--) if ((i + offset) % 2 === (color === 'w' ? 0 : 1)) return game.moves[i].clock ?? null;
  return game.timeControl.base;
}

export function ReviewScreen({ id }: { id: string }) {
  const loaded = useLibrary((s) => s.loaded);
  const game = useLibrary((s) => s.games.find((g) => g.id === id));
  const open = useSession((s) => s.game?.id === id);
  const state = game?.review.state;
  /** Why the review of another device isn't here. */
  const [away, setAway] = useState<ReviewAway['why'] | null>(null);
  const fetchReview = useCallback(async (g: GameRecord) => {
    setAway(null);
    try {
      const r = await openReview(g);
      if (r && useSession.getState().game?.id === g.id) useSession.getState().setReview(r);
    } catch (e) {
      if (!(e instanceof ReviewAway)) throw e;
      setAway(e.why);
    }
  }, []);
  // Open the game with its stored review. A review that finishes later arrives through the reviews store.
  useEffect(() => {
    if (!game) return;
    if (useSession.getState().game?.id === game.id) return useSession.setState({ game });
    useSession.getState().open(game, null);
    if (game.review.state === 'none') {
      if (useSettings.getState().autoReview) useReviews.getState().start(game.id);
      return;
    }
    if (game.review.state === 'done') void fetchReview(game);
  }, [game, fetchReview]);
  useEffect(() => () => useSession.getState().close(), []);
  if (loaded && !game)
    return <Empty main title="Game not found" action={<button type="button" className="btn btn-solid" onClick={() => navigate({ screen: 'games' })}>Your games</button>}>It may have been deleted from this browser.</Empty>;
  if (!game || !open) return <p className="p-8 text-muted">Opening the game</p>;
  return <OpenGame game={game} pending={state === 'done' && !away} away={away && <AwayPanel why={away} onAgain={() => void fetchReview(game)} onReview={() => useReviews.getState().start(game.id)} />} />;
}

/** `pending`: there is a review, and it will be here in a moment. `away` says what to do about one that can't be had. */
function OpenGame({ game, pending, away }: { game: GameRecord; pending: boolean; away: ReactNode }) {
  const session = useSession();
  const settings = useSettings();
  const solver = useSolver();
  const { review, ply, mode, orientation, variation, tour } = session;
  const from = useCameFrom();
  const retrying = mode === 'retry' && solver.exercise !== null;
  const { fen, lastMove } = boardView(session);
  const live = useLive(fen, { enabled: variation !== null });
  const reviewing = useReviews((s) => game.id in s.jobs);
  const index = ply - 1;
  const move = review?.moves[index];
  const [sharing, setSharing] = useState(false);
  const upright = useUpright();
  /** On a phone held upright the report is a page of its own. */
  const boardless = upright && mode === 'summary' && !variation && (review !== null || (pending && !reviewing));
  const shown = review !== null;
  useEffect(() => { if (shown) void markSeen(game.id); }, [shown, game.id]);
  useAutoplay();
  const walk = (go: () => void) => () => {
    if (retrying) return;
    if (boardless) session.setMode('moves');
    go();
  };
  useKeys({
    ArrowLeft: walk(() => session.step(-1)),
    ArrowRight: walk(() => session.step(1)),
    ArrowUp: walk(() => session.goto(0)),
    ArrowDown: walk(() => session.goto(session.fens.length - 1)),
    f: session.flip,
    ' ': walk(() => session.setAutoplay(!session.autoplay)),
    Escape: () => (variation ? session.leaveVariation() : tour ? session.setTour(null) : undefined),
    n: () => (tour ? session.tourStep(1) : review && session.setMode('moments')),
    p: () => tour && session.tourStep(-1),
    b: () => move && review && showBestLine(review, index),
    t: () => move?.label === 'tricky' && review && showTrap(review, index),
    r: () => move && review && session.startRetry(index),
    h: () => retrying && solver.hint(),
    s: () => setSharing(true),
    d: () => settings.set({ debug: !settings.debug }),
  });

  // ---- what the board shows ----
  const board = useMemo((): { fen: string; lastMove: { from: string; to: string } | null; label: GameReview['moves'][number]['label'] | null; arrows: Arrow[]; marks: SquareMark[]; movable: ColorChar | 'both' | 'none' } => {
    if (retrying) return solverBoard(solver)!;
    const arrows: Arrow[] = [];
    if (variation) {
      if (settings.bestArrow && live.result) arrows.push(...lineArrows(live.result.lines.slice(0, 1)));
    } else if (review) {
      const threat = review.moves[ply]?.threat;
      if (settings.threatArrow && threat) arrows.push({ from: threat.uci.slice(0, 2), to: threat.uci.slice(2, 4), color: THREAT_COLOR });
      if (settings.bestArrow && move?.bestUci && move.bestUci !== move.uci && !['best', 'brilliant', 'great', 'book', 'forced'].includes(move.label))
        arrows.push({ from: move.bestUci.slice(0, 2), to: move.bestUci.slice(2, 4), color: LINE_COLOR });
    }
    return { fen, lastMove, label: variation ? null : (move?.label ?? null), arrows, marks: [], movable: 'both' };
  }, [retrying, solver, variation, live.result, review, ply, move, fen, lastMove, settings.bestArrow, settings.threatArrow]);

  // The bar keeps its last reading while the engine starts on a new position.
  const lastScore = useRef<Score | null>(null);
  const score = retrying ? null : variation ? (live.result?.score ?? lastScore.current) : review ? scoreAt(review, ply) : null;
  if (!retrying) lastScore.current = score;

  const bar = (color: ColorChar) => {
    const p = color === 'w' ? game.white : game.black;
    return (
      <PlayerBar name={p.name} face={rivalIn(game, color)} rating={p.rating} title={p.title} color={color} fen={board.fen} clock={clockAt(game, variation?.basePly ?? ply, color)}
        active={board.fen.split(' ')[1] === color} note={game.userColor === color ? 'You' : undefined} />
    );
  };
  const start = away && !reviewing ? away : pending && !reviewing ? null : <ProgressPanel game={game} />;
  return (
    <BoardLayout
      orientation={orientation}
      score={settings.evalBar && !retrying && (review || variation) ? score : undefined}
      top={bar(orientation === 'w' ? 'b' : 'w')}
      bottom={bar(orientation)}
      view={review ? mode : undefined}
      shows={`${board.fen} ${variation?.title}`}
      dock={review && mode !== 'retry' && !boardless ? { bar: <TourBar />, buttons: <Controls onReport={() => session.setMode('summary')} /> } : undefined}
      head={
        <>
          <PanelHead art={REVIEW_ART} title="Game Review"
            left={<button type="button" className="btn btn-quiet btn-icon" aria-label={from ? `Back to: ${from.name}` : 'Back to games'} title={from?.name ?? 'Back to games'} onClick={() => navigate(from?.back ?? { screen: 'games' })}><Icon name="back" size={22} /></button>}
            right={<>{review && <SpeechButton place="review" />}<button type="button" className="btn btn-quiet btn-icon" aria-label="Share" title="Share" aria-haspopup="dialog" onClick={() => setSharing(true)}><Icon name="share" size={20} /></button></>} />
          {review && (
            <div role="tablist" aria-label="Review" className="flex shrink-0 bg-head">
              {TABS.map(([m, label, icon]) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab" onClick={(e) => { session.setMode(m); if (e.detail) e.currentTarget.blur(); }}><Icon name={icon} size={20} />{label}</button>
              ))}
            </div>
          )}
          {upright && !review && start}
        </>
      }
      board={!boardless &&
        <Board fen={board.fen} orientation={orientation} lastMove={board.lastMove} label={board.label} arrows={board.arrows} marks={board.marks} movable={board.movable}
          onMove={(uci) => (retrying ? void solver.answer(uci) : session.play(uci))} onIllegal={() => playMove('illegal')} />
      }
    >
      {sharing && <ShareDialog game={game} review={review} ply={variation?.basePly ?? ply} orientation={orientation} onClose={() => setSharing(false)} />}
      {review ? <Reviewed game={game} review={review} fen={fen} live={live} upright={upright} /> : pending && !reviewing ? <p className="p-4 text-muted">Opening the review</p> : (
        <>
          {variation ? <LinePanel variation={variation} fen={fen} live={live} /> : !upright && start}
          <div className="min-h-40 flex-1 overflow-hidden border-t border-line *:h-full flat:*:max-h-72"><MoveList game={game} review={null} ply={ply} onPick={session.goto} /></div>
          <Controls />
        </>
      )}
    </BoardLayout>
  );
}

/** Where the reader is in a tour of some moves, such as the key moments. */
function TourBar() {
  const { tour, ply, mode, variation, setTour, tourStep } = useSession();
  if (!tour || variation) return null;
  const stop = tour.plies.indexOf(ply);
  return (
    <div className="flex items-center gap-1 border-b border-line bg-raised px-3 py-1">
      {tour.label && <LabelIcon id={tour.label} size={18} />}
      <p className="flex-1 pl-1 text-sm font-semibold">{tour.title}{stop >= 0 ? <span className="num font-normal text-muted">, {stop + 1} of {tour.plies.length}</span> : ''}</p>
      <button type="button" className="btn btn-quiet btn-icon min-h-9!" aria-label="Previous stop" disabled={!tour.plies.some((p) => p < ply)} onClick={() => tourStep(-1)}><Icon name="prev" size={18} /></button>
      <button type="button" className="btn btn-quiet btn-icon min-h-9!" aria-label="Next stop" disabled={!tour.plies.some((p) => p > ply)} onClick={() => tourStep(1)}><Icon name="next" size={18} /></button>
      {mode !== 'moments' && <button type="button" className="btn btn-quiet btn-icon min-h-9!" aria-label="End this tour" onClick={() => setTour(null)}><Icon name="close" size={18} /></button>}
    </div>
  );
}

/** `upright`: the buttons and the bar of a tour are at the bottom of the window. */
function Reviewed({ game, review, fen, live, upright }: { game: GameRecord; review: GameReview; fen: string; live: LiveState; upright: boolean }) {
  const { mode, ply, variation, tour, orientation } = useSession();
  const { goto, setMode, step, tourStep } = useSession.getState();
  const debug = useSettings((s) => s.debug);
  const points = useMemo(() => graphPoints(review), [review]);
  const phases = useMemo(() => phaseStarts(review), [review]);
  const coach = useSettings((s) => s.coach);
  const { pack, coach: voiced, waiting, failed } = useReviewCoach();
  const jokes = useSettings((s) => s.jokes);
  const wanted = useSettings((s) => s.otherSide);
  const otherSide = voiced?.other ? wanted : 'off';
  const aloud = useSettings((s) => s.speech);
  const you = youIn(game, orientation);
  // The record of the game changes while it is open, for example when it is marked as seen. What was going to be said stays.
  const talk = useMemo(() => voiced && new ReviewTalk({ game, review, you, book: voiced.book, heard: voiced.heard, jokes, other: otherSide }), [review, game.userColor, you, voiced, jokes, otherSide]); // eslint-disable-line react-hooks/exhaustive-deps
  const script = useMemo(() => (voiced || waiting ? [] : coachScript(game, review, coach)), [game, review, coach, voiced, waiting]);
  useEffect(() => (voiced && aloud ? giveWay() : undefined), [voiced, aloud]);
  if (mode === 'retry') return <RetryPanel game={game} review={review} />;
  const job = <><RunningJob gameId={game.id} />{failed && <CoachMissing pack={pack} failure={failed} />}</>;
  let line: ReactNode = null;
  if (variation) {
    const m = review.moves[variation.basePly - 1];
    const reply = variation.kind === 'trap' ? m?.trap?.replies[0] : null;
    const note = reply && m.trap ? `${mark(reply.san)} ${reply.why}, so it is easy to play. It gives up ${reply.loss.toFixed(2)} expected points.${m.trap.sprung === null ? '' : m.trap.sprung ? ' In the game the opponent went wrong here.' : ' In the game the opponent saw through it.'}` : null;
    line = <LinePanel variation={variation} fen={fen} live={live} note={note} />;
  }
  if (mode === 'summary' && !variation) {
    const intro = voiced && talk ? <VoicedGreeting coach={voiced} talk={talk} review={review} /> : waiting ? <Says face={<Nobody />}>…</Says> : <Greeting text={script[0]} next={script.slice(1, 3)} />;
    const show = (p: number) => {
      if (upright) setMode('moves');
      goto(p);
    };
    return <>{job}<Report game={game} review={review} onPick={show} intro={intro} about={<AboutReview game={game} review={review} />} /></>;
  }
  const controls = !upright && <Controls />;
  if (mode === 'story' && !variation) return <>{job}{voiced && talk ? <VoicedStory coach={voiced} talk={talk} game={game} review={review} you={you} /> : !waiting && <StoryPanel game={game} review={review} />}{controls}</>;
  const onNext = () => (tour?.plies.some((p) => p > ply) ? tourStep(1) : step(1));
  const card = voiced && talk ? <VoicedCard coach={voiced} talk={talk} game={game} review={review} ply={ply} stops={tour?.plies} onNext={onNext} />
    : waiting ? <MoveCard game={game} review={review} ply={ply} onNext={onNext} face={<Nobody />} below={null}>…</MoveCard>
    : <CoachCard game={game} review={review} ply={ply} text={script[ply]} upcoming={(tour?.plies.filter((p) => p > ply) ?? [ply + 1, ply + 2]).slice(0, 2).map((p) => script[p])} onNext={onNext} />;
  return (
    <>
      {job}
      {!upright && <TourBar />}
      {line ?? card}
      <div className="thin-scroll flex min-h-0 flex-1 flex-col border-t border-line roomy:overflow-y-auto">
        {debug && ply > 0 && !variation && <div className="border-b border-line"><DebugPanel game={game} review={review} index={ply - 1} /></div>}
        {game.opening && <p className="flex items-center gap-2 px-4 pt-2.5 pb-1 text-sm font-semibold text-muted"><Icon name="book" size={17} /><span className="truncate">{game.opening}</span></p>}
        <div className="min-h-44 flex-1 overflow-hidden *:h-full flat:*:max-h-72"><MoveList game={game} review={review} ply={variation?.basePly ?? ply} onPick={goto} highlight={tour?.plies} /></div>
      </div>
      <div className="px-3 pt-2"><EvalGraph points={points} ply={variation?.basePly ?? ply} onPick={(p) => goto(p)} height={58} phases={phases} /></div>
      {controls}
    </>
  );
}

/** The coach's first words, above the report. */
function Greeting({ text, next }: { text: string; next: readonly string[] }) {
  useReadAloud(text, 'review', { key: 'hello', delay: 600, next });
  return <Says below={<VoiceStatus place="review" />}><p className="leading-snug"><CoachText text={text} /></p></Says>;
}

/** A deeper review running while the finished one is on screen. */
function RunningJob({ gameId }: { gameId: string }) {
  const job = useReviews((s) => s.jobs[gameId]);
  if (!job || job.state === 'failed') return null;
  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm">
      <span className="whitespace-nowrap">{PRESETS[job.preset].label} review</span>
      <div className="flex-1"><Progress value={job.progress?.fraction ?? 0} label="Review progress" /></div>
      <button type="button" className="btn min-h-8! px-3! text-sm" onClick={() => useReviews.getState().cancel(gameId)}>Cancel</button>
    </div>
  );
}

function AboutReview({ game, review }: { game: GameRecord; review: GameReview }) {
  const running = useReviews((s) => Boolean(s.jobs[game.id]));
  const order = Object.keys(PRESETS) as DepthPreset[];
  const deeper = order.slice(order.indexOf(review.preset as DepthPreset) + 1);
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      <span className="grow whitespace-nowrap">Depth {review.depth}, {review.engine}</span>
      {game.url && <a href={game.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink">Original game<Icon name="external" size={14} /></a>}
      {!running && deeper.length > 0 && (
        <span className="flex gap-3">
          {deeper.map((p) => <button key={p} type="button" className="font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink" onClick={() => useReviews.getState().start(game.id, p)}>Review at {PRESETS[p].label}</button>)}
        </span>
      )}
    </p>
  );
}
