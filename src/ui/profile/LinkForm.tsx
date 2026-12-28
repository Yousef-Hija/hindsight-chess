/** Finds an account on Chess.com and links it. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ImportError } from '@/core/import/online';
import { plural } from '@/core/plural';
import { countryName, nameIn, type SiteStats } from '@/core/profile/chesscom';
import { SPEED_NAMES } from '@/core/stats/findings';
import { SPEED_ORDER } from '@/core/stats/career';
import { FIRST_GAMES, FIRST_REVIEWS, useProfile, type Found } from '@/store/profile';
import { Toggle } from '@/ui/common/bits';

export const TitleBadge = ({ title }: { title: string }) => <span className="rounded-[3px] bg-[#b3423a] px-1.5 py-px font-display text-[0.8em] leading-snug font-bold text-white">{title}</span>;

/** Games of an account, over all speeds. */
export const gamesIn = (stats: SiteStats): number => Object.values(stats.speeds).reduce((n, s) => n + s.win + s.draw + s.loss, 0);

export function LinkForm({ id = 'chesscom-name' }: { id?: string }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [add, setAdd] = useState(true);
  const [review, setReview] = useState(true);
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);
  const look = async (e: FormEvent) => {
    e.preventDefault();
    const mine = new AbortController();
    search.current = mine;
    setLooking(true);
    setProblem(null);
    try {
      const hit = await useProfile.getState().find(nameIn(text), mine.signal);
      if (!mine.signal.aborted) setFound(hit);
    } catch (err) {
      if (!mine.signal.aborted) setProblem(err instanceof ImportError ? err.message : 'That did not work. Try again in a moment.');
    }
    if (!mine.signal.aborted) setLooking(false);
  };
  if (found) {
    const { profile, stats } = found;
    const games = gamesIn(stats);
    const country = profile.country && countryName(profile.country);
    return (
      <div className="grid gap-3" role="group" aria-label="Is this you?">
        <p className="font-semibold">Is this you?</p>
        <div className="rounded-lg bg-raised p-3.5">
          <p className="flex flex-wrap items-center gap-2 font-display text-xl font-extrabold">{profile.title && <TitleBadge title={profile.title} />}{profile.name}</p>
          <p className="text-muted">{[country, profile.joined && `since ${new Date(profile.joined).getFullYear()}`, games ? plural(games, 'game') : 'no games yet'].filter(Boolean).join(', ')}</p>
          <ul className="num mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {SPEED_ORDER.map((s) => stats.speeds[s] && <li key={s}><span className="text-muted">{SPEED_NAMES[s]}</span> <strong>{stats.speeds[s].rating}</strong></li>)}
          </ul>
        </div>
        <div className="divide-y divide-line">
          <Toggle id={`${id}-add`} label={`Add my last ${FIRST_GAMES} games to the library`} hint="New ones follow by themselves. Statistics read more: a whole year at once." checked={add} onChange={setAdd} />
          {add && <Toggle id={`${id}-review`} label={`Review the last ${FIRST_REVIEWS} right away`} hint="It runs in the background and tells the plan where your moves go wrong." checked={review} onChange={setReview} />}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-solid" onClick={() => void useProfile.getState().connect(found, { add, review: add && review })}>Yes, that's me</button>
          <button type="button" className="btn min-h-11!" onClick={() => setFound(null)}>Somebody else</button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => void look(e)}>
      <label className="label" htmlFor={id}>Your username on Chess.com</label>
      <div className="flex gap-2">
        <input id={id} className="field flex-1" value={text} autoComplete="off" autoCapitalize="none" spellCheck={false} required onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-solid" disabled={looking || !text.trim()}>{looking ? 'Looking' : 'Find me'}</button>
      </div>
      {problem && <p role="alert" className="mt-2 font-semibold text-danger">{problem}</p>}
      <p className="mt-2 text-sm text-muted">No password needed. It reads what anyone can see there: your ratings and your games.</p>
    </form>
  );
}
