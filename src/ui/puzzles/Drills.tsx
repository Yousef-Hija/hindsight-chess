/** The ways to train that are not about one theme. */
import { useMemo, type ReactNode } from 'react';
import { missed } from '@/core/puzzles/log';
import type { DrillId } from '@/core/puzzles/search';
import { plural } from '@/core/plural';
import { bestOf } from '@/store/drill';
import { usePractice } from '@/store/practice';
import { navigate } from '@/store/route';
import { startMissed, startRated } from '@/store/run';
import { useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { ArtTile } from '@/ui/common/ArtTile';
import { ART } from './art';

interface Drill { art: string; name: string; text: ReactNode; onClick: () => void; disabled?: boolean }

const to = (id: string) => () => navigate({ screen: 'puzzles', id });
const best = (n: number): string | null => (n ? `Best ${n}` : null);

/** Each with how it stands for the reader. `onRated` leads to the card that finds a level first. */
function useDrills(onRated: () => void): Record<DrillId, Drill> {
  const { runs, log, mixes, placed, rating } = usePractice();
  const offset = useSettings((s) => s.ratedOffset);
  const own = useTraining((s) => s.puzzles);
  const wrong = useMemo(() => missed(log).length, [log]);
  const mistakes = own.filter((p) => p.kind === 'mistake').length;
  const traps = own.length - mistakes;
  const train = () => navigate({ screen: 'train' });
  return {
    rated: { art: ART.rated, name: 'Rated puzzles', text: placed ? `Rating ${Math.round(rating.value)}` : 'Find your level', onClick: () => (placed ? startRated(offset) : onRated()) },
    daily: { art: ART.daily, name: 'Puzzle of the day', text: 'One for everyone', onClick: to('daily') },
    sprint: { art: ART.sprint, name: 'Sprint', text: best(bestOf(runs, 'sprint', 180)) ?? 'Beat the clock', onClick: to('sprint') },
    survival: { art: ART.survival, name: 'Survival', text: best(bestOf(runs, 'survival', 0)) ?? 'Three mistakes and out', onClick: to('survival') },
    battle: { art: ART.battle, name: 'Battle', text: 'Race a bot or a friend', onClick: to('battle') },
    mixes: { art: ART.mix, name: 'My mixes', text: mixes.length ? plural(mixes.length, 'mix', 'mixes') : 'Put a set together', onClick: to('mixes') },
    mistakes: { art: ART.mistakes, name: 'My mistakes', text: mistakes ? `${plural(mistakes, 'position')} from your games` : 'From your own games', onClick: train },
    traps: { art: ART.trap, name: 'Spot the trap', text: traps ? `${plural(traps, 'trap')} set for you` : 'Answer without falling in', onClick: train },
    missed: { art: ART.missed, name: 'Second try', text: wrong ? `${plural(wrong, 'puzzle')} to solve again` : 'Nothing missed', disabled: !wrong, onClick: () => startMissed() },
    history: { art: ART.history, name: 'My results', text: log.length ? `${plural(log.length, 'puzzle')} tried` : 'Rating, themes, history', onClick: to('history') },
  };
}

const nothing = (): void => {};

/** Tiles for the drills named. */
export function DrillTiles({ ids, onRated = nothing }: { ids: readonly DrillId[]; onRated?: () => void }) {
  const drills = useDrills(onRated);
  return <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">{ids.map((id) => <ArtTile key={id} {...drills[id]} />)}</div>;
}
