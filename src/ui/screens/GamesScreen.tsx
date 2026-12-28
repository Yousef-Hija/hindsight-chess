import { useEffect, useMemo, useState } from 'react';
import { outcomeFor } from '@/core/import/online';
import { gameDay } from '@/core/pgn/day';
import { plural } from '@/core/plural';
import type { GameRecord, SpeedClass } from '@/core/types';
import { refreshDerived } from '@/store/derived';
import { useGamesView, type GamesSort } from '@/store/gamesView';
import { useLibrary } from '@/store/library';
import { useReviews } from '@/store/reviews';
import { navigate } from '@/store/route';
import { Icon } from '@/ui/common/Icon';
import { Loading } from '@/ui/common/bits';
import { GameButton, userAccuracy } from '@/ui/library/GameButton';
import { NoStorage } from '@/ui/library/NoStorage';
import { QueueStrip } from '@/ui/library/QueueStrip';
import { SampleList } from '@/ui/library/SampleList';

const PAGE = 40;

export function GamesScreen() {
  const { games, loaded, persistent, remove } = useLibrary();
  const { query, speed, result, status, sort, limit, set } = useGamesView();
  const jobs = useReviews((s) => s.jobs);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  // The list shows accuracies. Those worked out by an older version are brought up to date.
  useEffect(() => void refreshDerived(), []);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = games.filter((g) => {
      if (speed && g.timeControl.speed !== speed) return false;
      if (status === 'reviewed' && g.review.state !== 'done') return false;
      if (status === 'waiting' && g.review.state === 'done') return false;
      if (result && (!g.userColor || outcomeFor(g, g.userColor) !== result)) return false;
      if (!words.length) return true;
      const text = `${g.white.name} ${g.black.name} ${g.opening ?? ''} ${g.eco ?? ''} ${g.date ?? ''} ${gameDay(g, null)}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    if (sort === 'accuracy') list.sort((a, b) => (userAccuracy(b) ?? -1) - (userAccuracy(a) ?? -1));
    if (sort === 'rating') list.sort((a, b) => Math.max(b.white.rating ?? 0, b.black.rating ?? 0) - Math.max(a.white.rating ?? 0, a.black.rating ?? 0));
    return list;
  }, [games, query, speed, result, status, sort]);

  if (!loaded) return <Loading what="your games" />;
  if (!games.length) return <NoGames />;
  const unreviewed = shown.filter((g) => g.review.state !== 'done' && !jobs[g.id] && g.moves.length > 1);
  const toReview = [...picked].filter((id) => !jobs[id] && games.some((g) => g.id === id && g.review.state !== 'done'));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });
  const visible = new Set(shown.map((g) => g.id));
  const hidden = [...picked].filter((id) => !visible.has(id)).length;
  const select = 'field w-auto! min-h-10! py-1! text-[15px]!';
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl md:text-4xl">Your games</h1>
        <button type="button" className="btn btn-solid" onClick={() => navigate({ screen: 'import' })}><Icon name="plus" size={18} />Add games</button>
      </header>
      {!persistent && <NoStorage />}
      <div className="mt-5 flex flex-wrap gap-2">
        <input id="search" type="search" className="field min-h-10! flex-1 basis-52" placeholder="Player, opening or date" aria-label="Search games" value={query} onChange={(e) => set({ query: e.target.value, limit: PAGE })} />
        <select id="speed" className={select} aria-label="Time control" value={speed} onChange={(e) => set({ speed: e.target.value as SpeedClass | '', limit: PAGE })}>
          <option value="">Any speed</option><option value="bullet">Bullet</option><option value="blitz">Blitz</option><option value="rapid">Rapid</option><option value="classical">Classical</option><option value="correspondence">Daily</option>
        </select>
        <select id="result" className={select} aria-label="Result" value={result} onChange={(e) => set({ result: e.target.value, limit: PAGE })}>
          <option value="">Any result</option><option value="win">Won</option><option value="loss">Lost</option><option value="draw">Drew</option>
        </select>
        <select id="status" className={select} aria-label="Review status" value={status} onChange={(e) => set({ status: e.target.value, limit: PAGE })}>
          <option value="">Reviewed or not</option><option value="reviewed">Reviewed</option><option value="waiting">Not reviewed</option>
        </select>
        <select id="sort" className={select} aria-label="Sort by" value={sort} onChange={(e) => set({ sort: e.target.value as GamesSort })}>
          <option value="date">Newest first</option><option value="accuracy">Highest accuracy</option><option value="rating">Highest rated</option>
        </select>
      </div>
      <QueueStrip className="mt-3" />
      {picked.size > 0 && (
        <div className="sticky top-0 z-10 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2 shadow-panel">
          <span className="mr-auto font-semibold">{picked.size} selected{hidden > 0 && <span className="font-normal text-muted">, {hidden} not shown</span>}</span>
          {confirming ? (
            <>
              <span className="text-sm text-muted">Delete for good, reviews included?</span>
              <button type="button" className="btn text-danger" onClick={() => { void remove([...picked]); setPicked(new Set()); setConfirming(false); }}>Delete {picked.size}</button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>Keep them</button>
            </>
          ) : (
            <>
              {toReview.length > 0 && <button type="button" className="btn btn-solid" onClick={() => { useReviews.getState().startMany(toReview); setPicked(new Set()); }}>Review {toReview.length}</button>}
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(true)}><Icon name="trash" size={18} />Delete</button>
              {picked.size - hidden < shown.length && <button type="button" className="btn btn-quiet" onClick={() => setPicked(new Set([...picked, ...visible]))}>Select all {shown.length}</button>}
              <button type="button" className="btn btn-quiet" onClick={() => setPicked(new Set())}>Clear</button>
            </>
          )}
        </div>
      )}
      <div className="mt-4 flex min-h-8 items-center justify-between gap-3 text-sm text-muted">
        <p>{shown.length === games.length ? plural(games.length, 'game') : `${shown.length} of ${plural(games.length, 'game')}`}</p>
        {unreviewed.length > 1 && !picked.size && <button type="button" className="btn min-h-8! text-sm" onClick={() => useReviews.getState().startMany(unreviewed.map((g) => g.id))}>Review all {unreviewed.length} that wait</button>}
      </div>
      <ul className="mt-2 grid gap-2">
        {shown.slice(0, limit).map((g) => <GameRow key={g.id} game={g} picked={picked.has(g.id)} onPick={() => toggle(g.id)} />)}
      </ul>
      {!shown.length && <p className="py-10 text-center text-muted">Nothing matches. Try fewer filters.</p>}
      {shown.length > limit && <button type="button" className="btn mt-4 w-full" onClick={() => set({ limit: limit + PAGE })}>Show more</button>}
    </div>
  );
}

/** An empty library, and the ways to fill it. */
function NoGames() {
  const persistent = useLibrary((s) => s.persistent);
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
      <h1 className="text-3xl md:text-4xl">Your games</h1>
      <p className="mt-3 max-w-prose text-lg text-muted">None here yet. Bring some from Chess.com or Lichess, open a PGN file, or play one against the computer.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'import' })}><Icon name="plus" size={20} />Add games</button>
        <button type="button" className="btn btn-lg" onClick={() => navigate({ screen: 'play' })}><Icon name="play" size={20} />Play the computer</button>
      </div>
      {!persistent && <NoStorage />}
      <SampleList title="Or start with a famous game" />
    </div>
  );
}

function GameRow({ game: g, picked, onPick }: { game: GameRecord; picked: boolean; onPick: () => void }) {
  return (
    <li className="panel flex items-center gap-3 pr-3 [content-visibility:auto] [contain-intrinsic-size:auto_84px] hover:bg-raised">
      <label className="grid min-h-20 place-items-center self-stretch pl-3" htmlFor={`g-${g.id}`}>
        <input id={`g-${g.id}`} type="checkbox" className="size-4" checked={picked} onChange={onPick} aria-label={`Select ${g.white.name} vs ${g.black.name}`} />
      </label>
      <GameButton game={g} onOpen={() => navigate({ screen: 'review', id: g.id })} />
    </li>
  );
}
