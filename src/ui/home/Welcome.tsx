import { useAccounts } from '@/store/accounts';
import { useLibrary } from '@/store/library';
import { isOffered } from '@/store/online';
import { navigate } from '@/store/route';
import { AccountList } from '@/ui/account/SignIn';
import { Board } from '@/ui/board/Board';
import { ArtTile } from '@/ui/common/ArtTile';
import { LabelIcon } from '@/ui/common/bits';
import { NAV_ART } from '@/ui/common/navArt';
import { Icon } from '@/ui/common/Icon';
import { NoStorage } from '@/ui/library/NoStorage';
import { samples, SampleList } from '@/ui/library/SampleList';
import { San } from '@/ui/panels/San';
import { LinkForm } from '@/ui/profile/LinkForm';
import { ART } from '@/ui/puzzles/art';
import { Coaches } from './Coaches';

/** 16. Qb8+ in the Opera Game. */
const SHOWN = 30;
const LINK = 'font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink';

/** The first visit: what the app does, and the ways in. */
export function Welcome() {
  const persistent = useLibrary((s) => s.persistent);
  const { accounts, me } = useAccounts();
  const { game, fens } = samples()[0];
  const { uci, san } = game.moves[SHOWN];
  const known = accounts.length > 0 && !me;
  const account = (id: string) => () => navigate({ screen: 'account', id });
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-12">
      <div className="grid items-center gap-x-14 gap-y-8 md:grid-cols-[1fr_minmax(0,23rem)] short:items-start">
        <div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl">Look at your chess games again</h1>
          <p className="mt-4 max-w-prose text-lg text-muted">Hindsight shows you move by move where your games turn, finds out what costs you points, and trains exactly that. {me?.online ? 'What you do is on all your devices.' : me || !isOffered() ? 'Everything stays on this device.' : 'Without an account, everything stays on this device.'}</p>
          {known ? (
            <section className="mt-6" aria-label="Sign in"><h2 className="mb-2 text-lg">Welcome back. Who are you?</h2><AccountList accounts={[...accounts].sort((a, b) => b.seen - a.seen)} /></section>
          ) : <section className="panel mt-6 p-4 sm:p-5" aria-label="Start with your Chess.com account"><h2 className="mb-3 text-lg">Start with your Chess.com account</h2><LinkForm /></section>}
          <h2 className="mt-6 mb-2 font-sans text-sm font-semibold text-muted">{known ? 'Or without an account' : 'Or start without it'}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => navigate({ screen: 'import' })}><Icon name="plus" size={18} />Add games</button>
            <button type="button" className="btn" onClick={() => navigate({ screen: 'play' })}><Icon name="play" size={18} />Play the computer</button>
            <button type="button" className="btn" onClick={() => navigate({ screen: 'puzzles' })}><Icon name="target" size={18} />Solve puzzles</button>
          </div>
          {!me && isOffered() && (
            <p className="mt-5 text-muted">
              {known ? 'Is your account on another device? ' : 'Do you want your games and results on all your devices? '}
              {!known && <><button type="button" className={LINK} onClick={account('new')}>Create an account</button> or </>}
              <button type="button" className={LINK} onClick={account('signin')}>{known ? 'Sign in with it here' : 'sign in'}</button>
            </p>
          )}
          {!persistent && <NoStorage />}
        </div>
        <figure>
          <Board still fen={fens[SHOWN + 1]} lastMove={{ from: uci.slice(0, 2), to: uci.slice(2, 4) }} label="brilliant" description={`The ${game.headers.White} game after 16. ${san}`} />
          <figcaption className="mt-3 flex items-start gap-3">
            <LabelIcon id="brilliant" size={30} />
            <span>
              <span className="block font-semibold">16. <San san={san} /> is brilliant</span>
              <span className="block text-muted">The queen can be taken, but then the rook mates on d8.</span>
            </span>
          </figcaption>
        </figure>
      </div>
      <section className="mt-12" aria-label="What is inside">
        <h2 className="text-xl">What is inside</h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <ArtTile art={NAV_ART.puzzles!} name="Puzzles" text="Over a million, from forks to endgames and composed problems, each with its Elo range" onClick={() => navigate({ screen: 'puzzles' })} />
          <ArtTile art={NAV_ART.insights!} name="Insights" text="Ratings, openings, the clock and your play style, compared with your level" onClick={() => navigate({ screen: 'insights' })} />
          <ArtTile art={ART.plan} name="My plan" text="What to work on, in small tasks for each day of the week" onClick={() => navigate({ screen: 'plan' })} />
        </div>
      </section>
      <Coaches className="mt-3" />
      <SampleList title="Or start with a famous game" />
    </div>
  );
}
