import { useLibrary } from '@/store/library';
import { navigate } from '@/store/route';
import { Board } from '@/ui/board/Board';
import { LabelIcon } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { San } from '@/ui/panels/San';
import { samples, SampleList } from './SampleList';
import { NoStorage } from './NoStorage';

/** 16. Qb8+ in the Opera Game. */
const SHOWN = 30;

/** The first visit: what the app does, and the ways in. */
export function Welcome() {
  const persistent = useLibrary((s) => s.persistent);
  const { game, fens } = samples()[0];
  const { uci, san } = game.moves[SHOWN];
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:py-12">
      <div className="grid items-center gap-x-14 gap-y-8 md:grid-cols-[1fr_minmax(0,23rem)]">
        <div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl">Look at your chess games again</h1>
          <p className="mt-4 max-w-prose text-lg text-muted">Hindsight goes through a game move by move. Every move gets a label, the better idea and a comment in plain words. The engine runs on this device, and your games stay on it.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" className="btn btn-solid btn-lg" onClick={() => navigate({ screen: 'import' })}><Icon name="plus" size={20} />Add games</button>
            <button type="button" className="btn btn-lg" onClick={() => navigate({ screen: 'play' })}><Icon name="play" size={20} />Play the engine</button>
          </div>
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
      <SampleList title="Or start with a famous game" />
    </div>
  );
}
