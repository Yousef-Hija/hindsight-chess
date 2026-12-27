import { useMemo, useState } from 'react';
import { BOTS, readChallenge, simulate, tally, type Bot } from '@/core/puzzles/drill';
import { bestOf, useDrill, type Rival } from '@/store/drill';
import { usePractice } from '@/store/practice';
import { redirect } from '@/store/route';
import { Empty, Pick } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { LevelBars } from './LevelTag';
import { Portrait } from './Portrait';
import { BackTo } from './SetPage';

const HERE = { screen: 'puzzles', id: 'battle' } as const;
type Minutes = '180' | '300';

/** What a friend is shown as. */
const FRIEND: [string, string] = ['#c4def7', '#2f6ea8'];

const asRival = (b: Bot, seconds: number) => (ladder: Parameters<typeof simulate>[1], seed: number): Rival => ({ name: b.name, rating: b.rating, colors: b.colors, beats: simulate(b.rating, ladder, seconds, seed) });

export function BattlePage() {
  const [minutes, setMinutes] = useState<Minutes>('180');
  const own = usePractice((s) => s.rating.value);
  const runs = usePractice((s) => s.runs);
  const seconds = Number(minutes);
  const start = (rival: ReturnType<typeof asRival> | null) => useDrill.getState().start({ mode: 'battle', seconds, rival, back: HERE });
  /** Someone the reader has a fair chance against. */
  const even = useMemo<Bot>(() => {
    const rating = Math.round((own + (Math.random() - 0.5) * 240) / 10) * 10;
    return { id: 'even', name: ['Robin', 'Kit', 'Sasha', 'Noor', 'Ari', 'Remy'][Math.floor(Math.random() * 6)], rating: Math.max(500, Math.min(2900, rating)), about: 'Someone new every time, close to your own level.', colors: ['#fff0c2', '#a87614'] };
  }, [own]);
  const against = (name: string) => {
    const mine = runs.filter((r) => r.against?.name === name);
    return mine.length ? `${mine.filter((r) => r.score > r.against!.score).length} won, ${mine.filter((r) => r.score < r.against!.score).length} lost` : null;
  };
  return (
    <div className="mx-auto max-w-4xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <h1 className="mt-1 text-3xl md:text-4xl">Battle</h1>
      <p className="mt-2 text-[1.02rem]">You and your opponent get the same puzzles at the same time, from easy to very hard. Whoever has solved more at the end wins. Three mistakes, and you are out.</p>
      <div className="mt-2"><Pick legend="Time" value={minutes} options={[['180', '3 minutes'], ['300', '5 minutes']]} onChange={setMinutes} /></div>
      {bestOf(runs, 'battle', seconds) > 0 && <p className="num text-muted">Your best in {seconds / 60} minutes: {bestOf(runs, 'battle', seconds)}</p>}
      <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {[even, ...BOTS].map((b) => (
          <li key={b.id}>
            <button type="button" className={`panel flex w-full items-center gap-3 p-3 text-left hover:bg-raised ${b.id === 'even' ? 'shadow-[inset_0_0_0_2px_var(--accent)]' : ''}`} onClick={() => start(asRival(b, seconds))}>
              <Portrait colors={b.colors} size={56} />
              <span className="flex-1">
                <span className="flex items-center gap-2 text-lg font-bold">{b.name}<LevelBars rating={b.rating} size={15} /><span className="num text-sm font-normal text-muted">{b.rating} Elo</span></span>
                <span className="block text-sm text-muted">{b.about}</span>
                {against(b.name) && <span className="num block text-sm font-semibold">{against(b.name)}</span>}
              </span>
              <Icon name="play" className="text-muted" />
            </button>
          </li>
        ))}
      </ul>
      <section className="panel mt-5 p-4 sm:p-5">
        <h2 className="text-lg">Against a friend</h2>
        <p className="mt-1 text-muted">Play your run first. Then you get a link to send. Your friend sees your score climb while solving the same puzzles.</p>
        <button type="button" className="btn btn-solid mt-3" onClick={() => start(null)}>Play my run</button>
      </section>
    </div>
  );
}

/** What someone sees who opened a challenge. */
export function ChallengePage({ code }: { code: string }) {
  const c = useMemo(() => readChallenge(code), [code]);
  if (!c) return <Empty main title="This link is damaged" action={<button type="button" className="btn btn-solid" onClick={() => redirect(HERE)}>Battles</button>}>Part of it is missing. Ask your friend to send it again, or start a battle of your own.</Empty>;
  const { score } = tally(c.beats, Infinity);
  const start = () => useDrill.getState().start({ mode: c.seconds ? 'battle' : 'survival', seconds: c.seconds, seed: c.seed, back: HERE, rival: () => ({ name: c.name, rating: null, colors: FRIEND, beats: c.beats }) });
  return (
    <div className="mx-auto max-w-lg px-4 py-10 text-center">
      <Portrait colors={FRIEND} size={96} className="mx-auto" />
      <h1 className="mt-4 text-3xl">{c.name} challenges you</h1>
      <p className="mt-2 text-lg text-muted">{score} solved {c.seconds ? `in ${c.seconds / 60} minutes` : 'without a clock'}. You get the same puzzles. Can you do better?</p>
      <button type="button" className="btn btn-solid btn-lg mt-6 w-full" onClick={start}>Start</button>
      <p className="mt-4 text-sm text-muted">Three mistakes end your run. You need no account.</p>
    </div>
  );
}
