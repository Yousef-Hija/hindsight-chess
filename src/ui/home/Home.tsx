/** The start page of somebody who has been here before: what to do today, what is new, and where they stand. */
import { useEffect, useMemo, useState } from 'react';
import { greeting } from '@/core/greeting';
import { outcomeFor } from '@/core/import/online';
import { plural } from '@/core/plural';
import { dayNumber } from '@/core/puzzles/daily';
import { pickGames } from '@/core/stats/career';
import { tipOf } from '@/core/stats/tip';
import { activity } from '@/core/training/activity';
import { useAccounts } from '@/store/accounts';
import { useCareerStore } from '@/store/career';
import { refreshDerived } from '@/store/derived';
import { bestOf } from '@/store/drill';
import { useLibrary } from '@/store/library';
import { useNewWeek, usePlanData } from '@/store/plan';
import { usePractice } from '@/store/practice';
import { useProfile } from '@/store/profile';
import { navigate, visit, type Route } from '@/store/route';
import { startRated } from '@/store/run';
import { useSettings } from '@/store/settings';
import { Face } from '@/ui/account/Face';
import { resultText } from '@/ui/charts/ResultBar';
import { ArtTile } from '@/ui/common/ArtTile';
import { NavArt } from '@/ui/common/bits';
import { CoachFace } from '@/ui/common/Coach';
import { Icon } from '@/ui/common/Icon';
import { NAV_ART, REVIEW_ART } from '@/ui/common/navArt';
import { GameButton } from '@/ui/library/GameButton';
import { NoStorage } from '@/ui/library/NoStorage';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { WhoAreYou } from '@/ui/library/WhoAreYou';
import { LinkStrip } from '@/ui/profile/LinkStrip';
import { ART } from '@/ui/puzzles/art';
import { DailyCard } from '@/ui/puzzles/DailyCard';
import { useIndex } from '@/ui/puzzles/useIndex';
import { Coaches } from './Coaches';
import { PlanCard } from './PlanCard';
import { Ratings } from './Ratings';

const HOME: Route = { screen: 'home' };

export default function Home() {
  // The latest games show accuracies. Those worked out by an older version are brought up to date.
  useEffect(() => void refreshDerived(), []);
  const data = usePlanData();
  useNewWeek(data);
  const index = useIndex();
  const persistent = useLibrary((s) => s.persistent);
  const career = useCareerStore((s) => s.list);
  const [now] = useState(() => Date.now());
  const people = useMemo(() => pickGames(career, { speed: 'any', color: 'any', days: null, from: 'people' }, now), [career, now]);
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 px-4 py-5 md:py-8">
      <Hello now={now} />
      {!persistent && <NoStorage />}
      <LinkStrip invite={false} />
      <QueueStrip />
      <WhoAreYou />
      <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
        <PlanCard data={data} back={HOME} />
        <DailyCard index={index} back={HOME} />
      </div>
      <Starts />
      <Coaches />
      <div className="grid items-start gap-3 lg:grid-cols-[1.45fr_1fr]">
        <Latest />
        <div className="grid items-start gap-3 sm:max-lg:grid-cols-2">
          <Ratings list={people} now={now} />
          <TipCard list={people} now={now} />
        </div>
      </div>
    </div>
  );
}

/** A greeting, and what happened since the last visit. */
function Hello({ now }: { now: number }) {
  const me = useAccounts((s) => s.me);
  const link = useProfile((s) => s.link);
  const news = useProfile((s) => s.news);
  const games = useLibrary((s) => s.games);
  const log = usePractice((s) => s.log);
  const lines = useMemo(() => {
    const out: string[] = [];
    const fresh = games.filter((g) => news.includes(g.id));
    if (fresh.length) {
      const ends = fresh.map((g) => g.userColor && outcomeFor(g, g.userColor));
      const count = (wanted: string) => ends.filter((e) => e === wanted).length;
      out.push(`${plural(fresh.length, 'new game')} since your last visit: ${resultText({ games: fresh.length, win: count('win'), draw: count('draw'), loss: count('loss') })}.`);
    }
    const { streak, today } = activity(log, now);
    if (streak > 1) out.push(`You have trained ${streak} days in a row.`);
    else if (today) out.push(`${plural(today, 'puzzle')} tried today.`);
    return out.length ? out.join(' ') : 'What do you want to do today?';
  }, [games, news, log, now]);
  const name = me?.name ?? link?.name;
  return (
    <header className="flex items-center gap-4">
      {me ? <Face face={me.face} size={64} className="max-sm:size-14!" /> : <CoachFace size={64} className="max-sm:size-14!" />}
      <div className="flex-1"><h1 className="text-3xl md:text-4xl">{greeting(now)}{name ? `, ${name}` : ''}</h1><p className="num mt-0.5 text-muted">{lines}</p></div>
    </header>
  );
}

/** Things to begin with one click. */
function Starts() {
  const { placed, rating, runs } = usePractice();
  const offset = useSettings((s) => s.ratedOffset);
  const best = bestOf(runs, 'sprint', 180);
  return (
    <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label="Start something">
      <ArtTile art={ART.rated} name="Puzzles" text={placed ? `Rating ${Math.round(rating.value)}` : 'Find your level'} onClick={() => (placed ? startRated(offset, HOME) : navigate({ screen: 'puzzles' }))} />
      <ArtTile art={ART.sprint} name="Sprint" text={best ? `Best ${best}` : 'Beat the clock'} onClick={() => visit({ screen: 'puzzles', id: 'sprint' }, HOME)} />
      <ArtTile art={NAV_ART.play!} name="Play" text="the computer" onClick={() => navigate({ screen: 'play' })} />
      <ArtTile art={REVIEW_ART} name="Review" text="any game" onClick={() => navigate({ screen: 'import' })} />
    </section>
  );
}

const LATEST = 5;

function Latest() {
  const games = useLibrary((s) => s.games);
  const news = useProfile((s) => s.news);
  if (!games.length)
    return (
      <section className="panel flex flex-wrap items-center gap-x-5 gap-y-3 p-4 sm:p-5" aria-label="Your games">
        <NavArt svg={NAV_ART.games!} size={50} />
        <div className="min-w-52 flex-1"><h2 className="text-xl">Your games</h2><p className="text-muted">None in your library yet. Add some, and see move by move where they turned.</p></div>
        <button type="button" className="btn" onClick={() => navigate({ screen: 'import' })}><Icon name="plus" size={18} />Add games</button>
      </section>
    );
  return (
    <section className="panel p-4 sm:p-5" aria-label="Latest games">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 className="text-xl">Latest games</h2>
        <button type="button" className="btn min-h-9!" onClick={() => navigate({ screen: 'games' })}>All games</button>
      </div>
      <ul>
        {games.slice(0, LATEST).map((g, i) => (
          <li key={g.id} className={`-mx-2 flex rounded-md border-t border-line px-2 first:border-0 hover:bg-raised ${i > 2 ? 'max-sm:hidden' : ''}`}><GameButton game={g} isNew={news.includes(g.id)} onOpen={() => visit({ screen: 'review', id: g.id }, HOME)} /></li>
        ))}
      </ul>
    </section>
  );
}

/** One sentence from the statistics, a different one every day. */
function TipCard({ list, now }: { list: Parameters<typeof tipOf>[0]; now: number }) {
  const tip = useMemo(() => tipOf(list, dayNumber(now)), [list, now]);
  if (!tip) return null;
  return (
    <section className="panel p-4 sm:p-5" aria-label="Insight of the day">
      <div className="flex items-start gap-3.5">
        <NavArt svg={NAV_ART.insights!} size={40} />
        <div className="flex-1"><p className="text-sm font-semibold text-muted">Insight of the day</p><h2 className="text-lg leading-tight">{tip.title}</h2><p className="num mt-1">{tip.text}</p></div>
      </div>
      <button type="button" className="btn mt-3.5" onClick={() => navigate({ screen: 'insights', id: tip.page })}>More insights</button>
    </section>
  );
}
