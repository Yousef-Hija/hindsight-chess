import { useEffect, useMemo, type ReactNode } from 'react';
import { playMove } from '@/audio/sound';
import { SRS } from '@/config/training';
import { THEME_NAMES } from '@/core/coach/themes';
import { plural } from '@/core/plural';
import { activity, forecast } from '@/core/training/activity';
import { buildSession, countPuzzles, matching, themesOf, type Counts, type Puzzle, type PuzzleFilter } from '@/core/training/puzzles';
import { comesBack, isLearned, type Grade } from '@/core/training/schedule';
import { gradeFor } from '@/core/training/solver';
import { refreshDerived } from '@/store/derived';
import { useLibrary } from '@/store/library';
import { navigate } from '@/store/route';
import { openGameAt } from '@/store/session';
import { useSolver } from '@/store/solver';
import { useTraining, type SessionItem } from '@/store/training';
import { Board } from '@/ui/board/Board';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { PlayerBar } from '@/ui/board/PlayerBar';
import { BoardLayout } from '@/ui/common/BoardLayout';
import { CoachText } from '@/ui/common/Coach';
import { Icon, type IconName } from '@/ui/common/Icon';
import { Empty, Loading } from '@/ui/common/bits';
import { PanelHead } from '@/ui/common/PanelHead';
import { useKeys } from '@/ui/common/useKeys';
import { SpeechButton } from '@/ui/common/Voice';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { WhoAreYou } from '@/ui/library/WhoAreYou';
import { ART } from '@/ui/puzzles/art';
import { BackTo } from '@/ui/puzzles/SetPage';
import { San } from '@/ui/panels/San';
import { OwnLevel } from '@/ui/training/OwnLevel';
import { solverBoard } from '@/ui/training/solverBoard';
import { isFinished, SolverButtons, SolverFeedback, useFinished } from '@/ui/training/SolverView';

const SIDE = { w: 'White', b: 'Black' } as const;

export default function TrainScreen() {
  const loaded = useTraining((s) => s.loaded);
  const session = useTraining((s) => s.session);
  useEffect(() => {
    void useTraining.getState().load();
    void refreshDerived();
  }, []);
  if (!loaded) return <Loading what="your puzzles" />;
  if (!session) return <Hub />;
  const item = session.items[session.at];
  return item ? <Solve key={session.at} item={item} /> : <Finished />;
}

// ---- choosing what to train ---------------------------------------------------------------------------

const countText = (c: Counts): string => [c.due && `${c.due} due`, c.fresh && `${c.fresh} new`].filter(Boolean).join(', ') || 'All done for today';

function Course({ title, text, kind, all, now }: { title: string; text: string; kind: Puzzle['kind']; all: Puzzle[]; now: number }) {
  const mine = useMemo(() => matching(all, { kind }), [all, kind]);
  const count = countPuzzles(mine, now);
  const next = useMemo(() => buildSession(mine, now), [mine, now]);
  const first = next[0]?.exercise;
  const ready = count.due + count.fresh;
  return (
    <section className="panel flex gap-4 p-4 sm:p-5">
      {first && <MiniBoard fen={first.fen} orientation={first.side} size={132} className="shrink-0 rounded max-sm:hidden" />}
      <div className="flex flex-1 flex-col items-start">
        <h2 className="text-xl">{title}</h2>
        <p className="mt-1 text-muted">{text}</p>
        <p className="mt-2 font-semibold">{mine.length ? countText(count) : 'None yet'}</p>
        <button type="button" className="btn btn-solid mt-3" disabled={!next.length} onClick={() => useTraining.getState().start(title, { kind })}>
          {!next.length ? 'Start' : ready ? `Start ${plural(Math.min(ready, SRS.session), 'puzzle')}` : 'Practise ahead'}
        </button>
      </div>
    </section>
  );
}

function Hub() {
  const all = useTraining((s) => s.puzzles);
  const log = useTraining((s) => s.log);
  const games = useLibrary((s) => s.games);
  // One moment for the whole page, so its numbers agree.
  const now = useMemo(() => Date.now(), [all, log]); // eslint-disable-line react-hooks/exhaustive-deps
  const themes = useMemo(() => themesOf(all), [all]);
  const done = activity(log, now);
  const days = forecast(all, now);
  const most = Math.max(1, ...days);
  const seen = all.some((p) => p.schedule.seen > 0);
  if (!all.length)
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
        <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
        <h1 className="mt-2 text-3xl md:text-4xl">From your games</h1>
        <QueueStrip className="mt-5" />
        <WhoAreYou className="mt-5" />
        <Empty title="No puzzles yet" action={<button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'games' })}>Your games</button>}>
          {games.some((g) => g.review.state === 'done' && g.userColor) ? 'Your reviewed games hold no serious mistakes. Review more of them to find some.' : 'Review a game you played. Every mistake in it becomes a puzzle here.'}
        </Empty>
      </div>
    );
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-2 text-3xl md:text-4xl">From your games</h1>
      <QueueStrip className="mt-5" />
      <WhoAreYou className="mt-5" />
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <Course title="Your mistakes" text="Positions from your own games. Find what you missed." kind="mistake" all={all} now={now} />
        <Course title="Spot the trap" text="Your opponent has set a trap. Answer without falling for it." kind="trap" all={all} now={now} />
        {themes.length > 0 && (
          <section className="panel p-4 sm:p-5">
            <h2 className="text-lg">By theme</h2>
            <p className="mt-1 text-muted">What your mistakes came down to.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {themes.map((t) => <button key={t.name} type="button" className="chip text-ink!" onClick={() => useTraining.getState().start(t.name, { kind: 'mistake', theme: t.theme })}>{t.name} <span className="num text-muted">{t.n}</span></button>)}
            </div>
          </section>
        )}
        <section className="panel p-4 sm:p-5">
          <h2 className="text-lg">Your week</h2>
          <dl className="mt-2 grid grid-cols-3 gap-3">
            {([['Answered', done.week, 'in 7 days'], ['In a row', done.streak, done.streak === 1 ? 'day' : 'days'], ['Learned', all.filter((p) => isLearned(p.schedule)).length, `of ${all.length}`]] as const).map(([name, n, unit]) => (
              <div key={name}><dt className="text-sm font-semibold text-muted">{name}</dt><dd><span className="text-2xl font-bold">{n}</span> <span className="text-sm text-muted">{unit}</span></dd></div>
            ))}
          </dl>
          {!seen ? <p className="mt-4 text-muted">A puzzle you solve comes back the next day, then after 4 days, and later each time. One you miss comes back sooner.</p> : <>
          <h3 className="mt-4 font-sans text-sm font-semibold text-muted">Coming back</h3>
          <ol className="mt-1 grid grid-cols-7 gap-0.5">
            {days.map((n, i) => {
              const name = i === 0 ? 'Today' : new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(now + i * 86_400_000);
              return (
                <li key={i} className="flex flex-col items-center gap-1 text-sm" title={`${name}: ${plural(n, 'puzzle')}`}>
                  <span className="flex h-16 flex-col items-center justify-end">
                    <span className="num text-muted">{n || ''}</span>
                    <span className="w-6 rounded-t-[4px] bg-accent" style={{ height: n ? Math.max(3, (n / most) * 42) : 0 }} />
                  </span>
                  <span className="w-full border-t border-faint pt-0.5 text-center text-muted">{name}</span>
                </li>
              );
            })}
          </ol></>}
        </section>
      </div>
    </div>
  );
}

// ---- solving ---------------------------------------------------------------------------------------------

function Solve({ item }: { item: SessionItem }) {
  const session = useTraining((s) => s.session)!;
  const { finish, next, quit } = useTraining.getState();
  const solver = useSolver();
  const p = item.puzzle;
  const game = useLibrary((s) => s.games.find((g) => g.id === p.gameId));
  const schedule = useTraining((s) => s.puzzles.find((x) => x.id === p.id)?.schedule);
  // The solver still holds the previous puzzle while this one mounts.
  const ready = solver.exercise?.id === p.id;
  const finished = useFinished() && ready;
  useEffect(() => {
    useSolver.getState().load(p.exercise);
    return () => useSolver.getState().load(null);
  }, [p]);
  const { status } = solver;
  useEffect(() => {
    // Read again: a puzzle shown twice in a row has the same id, and the render above may be about the first time.
    const s = useSolver.getState();
    if (finished && !item.result && s.exercise?.id === p.id && isFinished(s)) finish(gradeFor({ solved: s.status === 'judged', hints: s.hints, misses: s.misses }));
  }, [finished, p, item.result, finish]);
  useKeys({
    h: () => !finished && solver.hint(),
    s: () => !finished && status !== 'checking' && solver.show(),
    r: () => status === 'judged' && !finished && solver.again(),
    n: () => finished && next(),
    ' ': () => finished && next(),
    Escape: quit,
  });
  const view = ready ? solverBoard(solver) : null;
  const side = p.exercise.side;
  const them = side === 'w' ? 'b' : 'w';
  const player = (c: 'w' | 'b') => (c === 'w' ? game?.white : game?.black);
  const bar = (c: 'w' | 'b') => <PlayerBar name={player(c)?.name ?? SIDE[c]} rating={player(c)?.rating ?? null} color={c} fen={view?.fen ?? p.exercise.fen} clock={null} active={c === side && !finished} note={game?.userColor === c ? 'You' : undefined} />;
  return (
    <BoardLayout orientation={side} top={bar(them)} bottom={bar(side)}
      board={<Board fen={view?.fen ?? p.exercise.fen} orientation={side} lastMove={view?.lastMove ?? null} label={view?.label ?? null} arrows={view?.arrows ?? []} marks={view?.marks ?? []} movable={view?.movable ?? 'none'}
        onMove={(uci) => void solver.answer(uci)} onIllegal={() => playMove('illegal')} />}>
      <PanelHead art={ART.mistakes} title={session.title} left={<button type="button" className="btn btn-quiet btn-icon" aria-label="End training" title="End training" onClick={quit}><Icon name="close" /></button>} right={<SpeechButton place="puzzles" />} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3">
        <p className="num text-sm font-semibold text-muted">{item.repeat ? 'Once more: ' : ''}{session.at + 1} of {session.items.length}</p>
        <OwnLevel puzzle={p} game={game} />
      </div>
      <ol className="flex gap-1 px-4 pt-1.5" aria-label="Progress">
        {session.items.map((x, i) => (
          <li key={i} className={`h-1.5 flex-1 rounded-full ${i === session.at ? 'bg-ink' : x.result ? (x.result === 'again' ? 'bg-[var(--loss)]' : 'bg-[var(--win)]') : 'bg-[var(--button)]'}`}>
            <span className="sr-only">{x.result ? RESULT[x.result][1] : i === session.at ? 'Now' : 'To come'}</span>
          </li>
        ))}
      </ol>
      <div className="thin-scroll grid min-h-0 flex-1 content-start gap-4 p-4 roomy:overflow-y-auto">
        <SolverFeedback place="puzzles" bait={p.bait.map((b) => b.uci)} question={
          p.kind === 'mistake' ? (
            <>
              <p className="text-[1.05rem]">You played <strong className="font-semibold"><San san={p.move} /></strong> here.</p>
              <p className="mt-1 text-[1.05rem] font-semibold">Find a better move for {SIDE[side]}.</p>
            </>
          ) : (
            <>
              <p className="text-[1.05rem]"><strong className="font-semibold"><San san={p.move} /></strong> sets a trap. One natural answer goes wrong.</p>
              <p className="mt-1 text-[1.05rem] font-semibold">Find the move that holds for {SIDE[side]}.</p>
            </>
          )
        } />
        {finished && (
          <div className="rounded-lg bg-raised p-3">
            <p>{p.kind === 'mistake' ? <>In the game: <CoachText text={`[[${p.move}]]. ${p.why}`} /></> : <>The trap: <CoachText text={p.why} /></>}</p>
            {schedule && <p className="mt-1.5 text-sm text-muted">Comes back {comesBack(schedule, Date.now())}.</p>}
          </div>
        )}
      </div>
      <div className="border-t border-line bg-panel p-3 flat:sticky flat:bottom-0 flat:z-10">
        <SolverButtons done={
          <>
            <button type="button" className="btn btn-solid flex-1" onClick={next}>{session.at + 1 < session.items.length ? 'Next puzzle' : 'Finish'}</button>
            {game && <button type="button" className="btn" onClick={() => openGameAt(game.id, p.index + 1)}>See the game</button>}
          </>
        } />
      </div>
    </BoardLayout>
  );
}

const RESULT: Record<Grade, [IconName, string]> = { good: ['check', 'Solved'], hard: ['hint', 'Solved with help'], again: ['refresh', 'Not yet'] };

function Finished(): ReactNode {
  const session = useTraining((s) => s.session)!;
  const all = useTraining((s) => s.puzzles);
  const games = useLibrary((s) => s.games);
  const { start, quit } = useTraining.getState();
  const first = session.items.filter((x) => !x.repeat);
  const solved = first.filter((x) => x.result === 'good').length;
  const more = countPuzzles(matching(all, session.filter), Date.now());
  const title = useMemo(() => solved === first.length ? 'A clean sheet' : solved >= first.length / 2 ? 'Well trained' : 'Hard work, and worth it', [solved, first.length]);
  const again = (filter: PuzzleFilter) => start(session.title, filter, session.back);
  useKeys({ Escape: quit });
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">{title}</h1>
      <p className="mt-2 text-lg text-muted">{solved} of {first.length} solved at the first try.</p>
      <ul className="panel mt-5 divide-y divide-line">
        {first.map(({ puzzle: p, result }) => {
          const s = all.find((x) => x.id === p.id)?.schedule;
          const [icon, name] = RESULT[result ?? 'again'];
          return (
            <li key={p.id}>
              <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-raised" onClick={() => openGameAt(p.gameId, p.index + 1)}>
                <MiniBoard fen={p.exercise.fen} orientation={p.exercise.side} size={52} className="shrink-0 rounded-sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-3 font-semibold">
                    <San san={p.move} />
                    <span className="flex items-center gap-1.5 text-sm"><Icon name={icon} size={17} />{name}</span>
                  </span>
                  <span className="block text-sm text-muted">{p.kind === 'trap' ? 'Trap' : THEME_NAMES[p.theme]}{s ? `, comes back ${comesBack(s, Date.now())}` : ''}</span>
                  <OwnLevel puzzle={p} game={games.find((g) => g.id === p.gameId)} className="mt-0.5 flex-wrap whitespace-normal!" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        {more.due + more.fresh > 0 && <button type="button" className="btn btn-solid btn-lg flex-1" onClick={() => again(session.filter)}>Train {Math.min(SRS.session, more.due + more.fresh)} more</button>}
        <button type="button" className={`btn btn-lg flex-1 ${more.due + more.fresh ? '' : 'btn-solid'}`} onClick={quit}>Done</button>
      </div>
    </div>
  );
}
