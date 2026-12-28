/** The linked account on Chess.com with everything the site tells about it, or the way to link one. For the account page. */
import { useEffect, useState } from 'react';
import { plural } from '@/core/plural';
import { countryName } from '@/core/profile/chesscom';
import { SPEED_ORDER } from '@/core/stats/career';
import { SPEED_NAMES } from '@/core/stats/findings';
import { navigate } from '@/store/route';
import { monthName, useProfile, type Link } from '@/store/profile';
import { Dialog, NavArt, Toggle } from '@/ui/common/bits';
import { ago, fullDay, shortDay } from '@/ui/common/dates';
import { Icon } from '@/ui/common/Icon';
import { ART } from '@/ui/puzzles/art';
import { gamesIn, LinkForm, TitleBadge } from './LinkForm';
import { LinkStrip } from './LinkStrip';

export function LinkCard() {
  const { loaded, link } = useProfile();
  useEffect(() => void useProfile.getState().load(), []);
  if (!loaded) return null;
  return link ? <Linked link={link} /> : (
    <section className="panel p-5" aria-label="Chess.com">
      <div className="mb-4 flex items-start gap-4">
        <NavArt svg={ART.link} size={50} />
        <div><h2 className="text-xl">Link your Chess.com account</h2><p className="mt-1 text-muted">Your games come here by themselves. Hindsight sees what costs you points, and makes a plan from it.</p></div>
      </div>
      <LinkForm />
    </section>
  );
}

function Linked({ link }: { link: Link }) {
  const { briefs, busy, error } = useProfile();
  const [asking, setAsking] = useState(false);
  const { profile, stats } = link;
  const speeds = SPEED_ORDER.filter((s) => stats.speeds[s]);
  const country = profile.country && countryName(profile.country);
  const older = link.months.length - link.wanted;
  const all = gamesIn(stats);
  const extra = [stats.puzzles && `Best puzzle rating ${stats.puzzles}`, stats.rush && `best score against the clock ${stats.rush}`, stats.fide && `FIDE ${stats.fide}`].filter(Boolean).join(', ');
  return (
    <section className="panel p-5" aria-label="Chess.com">
      <div className="flex flex-wrap items-start gap-4">
        <NavArt svg={ART.link} size={50} />
        <div className="min-w-48 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-xl">{profile.title && <TitleBadge title={profile.title} />}{link.name}</h2>
          <p className="text-muted">{['Chess.com', country, profile.joined && `since ${fullDay(profile.joined)}`].filter(Boolean).join(', ')}</p>
        </div>
        <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => void useProfile.getState().refresh(true)}><Icon name="refresh" size={18} />{busy ? 'Looking' : 'Look for new games'}</button>
      </div>

      {(busy || error || !link.at) && <LinkStrip className="mt-4 bg-raised!" />}

      {speeds.length > 0 && (
        <table className="num mt-4 w-full">
          <thead><tr className="text-sm text-muted">{['Speed', 'Rating', 'Best', 'Won', 'Drew', 'Lost'].map((h, i) => <th key={h} scope="col" className={`border-b border-line pb-1 font-semibold ${i ? 'pl-2 text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>
            {speeds.map((s) => {
              const x = stats.speeds[s]!;
              return (
                <tr key={s} className="border-b border-line last:border-0">
                  <th scope="row" className="py-1.5 text-left font-semibold">{SPEED_NAMES[s]}</th>
                  <td className="pl-2 text-right font-display text-lg font-extrabold">{x.rating}</td>
                  <td className="pl-2 text-right">{x.best ? <>{x.best.rating}<span className="ml-1.5 text-sm text-muted max-sm:hidden">{shortDay(x.best.at)}</span></> : ''}</td>
                  {[x.win, x.draw, x.loss].map((n, i) => <td key={i} className="pl-2 text-right">{n.toLocaleString('en')}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {extra && <p className="num mt-2 text-muted">{extra}.</p>}

      {link.at > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-4">
          <p className="num min-w-48 flex-1">
            {briefs.length ? `${briefs.length.toLocaleString('en')} of ${Math.max(all, briefs.length).toLocaleString('en')} games are in your statistics` : 'No games yet'}
            <span className="block text-sm text-muted">{briefs.length ? `From ${monthName(link.months[Math.min(link.wanted, link.months.length) - 1])} on. ` : ''}Last look {ago(link.at)}.</span>
          </p>
          {older > 0 && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => void useProfile.getState().older()}>Read {older > 12 ? 'a year more' : `the first ${plural(older, 'month')}`}</button>}
        </div>
      )}

      <div className="mt-4 divide-y divide-line border-t border-line pt-1.5">
        <Toggle id="link-add" label="Add new games to the library" hint="Hindsight looks for them when you open it, at most once an hour." checked={link.add} onChange={(add) => useProfile.getState().change({ add })} />
        {link.add && <Toggle id="link-review" label="Review them right away" checked={link.review} onChange={(review) => useProfile.getState().change({ review })} />}
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
        <span className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => navigate({ screen: 'insights' })}><Icon name="insights" size={18} />Insights</button>
          <button type="button" className="btn" onClick={() => navigate({ screen: 'plan' })}><Icon name="target" size={18} />My plan</button>
        </span>
        <button type="button" className="btn" onClick={() => setAsking(true)}>Unlink</button>
      </div>
      {asking && (
        <Dialog title={`Unlink ${link.name}?`} onClose={() => setAsking(false)}>
          <p>The statistics of {plural(briefs.length, 'game')} go away here. Games in your library stay, and nothing changes on Chess.com.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setAsking(false)}>Keep the link</button>
            <button type="button" className="btn" onClick={() => { setAsking(false); void useProfile.getState().disconnect(); }}>Unlink</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
