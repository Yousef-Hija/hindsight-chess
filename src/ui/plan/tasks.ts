/** How tasks of the plan are called, and what a click on Start does. */
import { endingFeat } from '@/core/endgames/catalog';
import { waitingGames } from '@/core/plan/gather';
import { endingName, type Habit, type Task } from '@/core/plan/week';
import { HIGHEST, LOWEST } from '@/core/puzzles/shelf';
import { themeInfo } from '@/core/puzzles/themes';
import { useLibrary } from '@/store/library';
import { navigate, visit, type Route } from '@/store/route';
import { useRun } from '@/store/run';
import { useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { NAV_ART, REVIEW_ART } from '@/ui/common/navArt';
import { ART } from '@/ui/puzzles/art';
import { solveDaily } from '@/ui/puzzles/DailyPage';

const HABITS: Record<Habit, [name: string, unit: [string, string], hint: string]> = {
  castle: ['Castle by move 10', ['game', 'games'], 'Counts in the games you play this week.'],
  clock: ['Keep time on your clock', ['game', 'games'], 'Games in which you never run low on time.'],
  convert: ['Win from a clear lead', ['game', 'games'], 'Trade pieces when you are ahead, and stop their threats first.'],
  survive: ['Get past move 20', ['game', 'games'], 'Look twice at every check and capture before you move.'],
  pause: ['Stop after two losses in a row', ['game', 'games'], 'Games in a row in which you kept to it.'],
  short: ['At most five games at a time', ['session', 'sessions'], 'A session is over after an hour without a game.'],
};

export interface TaskWords {
  name: string;
  /** The same in the middle of a sentence, where it differs. */
  inside?: string;
  unit: [one: string, many: string];
  hint?: string;
  art: string;
}

export function wordsFor(t: Task): TaskWords {
  switch (t.kind) {
    case 'theme': { const { name, what } = themeInfo(t.theme); return { name, unit: ['puzzle', 'puzzles'], hint: what, art: NAV_ART.puzzles! }; }
    case 'opening': return { name: t.opening, unit: ['puzzle', 'puzzles'], hint: 'Tactics from the positions you get there.', art: NAV_ART.openings! };
    case 'rated': return { name: 'Rated puzzles', inside: 'rated puzzles', unit: ['puzzle', 'puzzles'], hint: 'All kinds, at your level.', art: ART.rated };
    case 'mistakes': return { name: 'Your own mistakes', inside: 'your own mistakes', unit: ['position', 'positions'], hint: 'Positions from your games. Find what you missed.', art: ART.mistakes };
    case 'sprint': return { name: 'Sprint', inside: 'a sprint', unit: ['run', 'runs'], hint: 'Easy puzzles against the clock.', art: ART.sprint };
    case 'daily': return { name: 'Puzzle of the day', inside: 'the puzzle of the day', unit: ['day', 'days'], art: ART.daily };
    case 'review': return { name: t.losses ? 'Look at your losses' : 'Look at your games', inside: t.losses ? 'a lost game' : 'a game', unit: ['game', 'games'], hint: 'Go through the review and see where it turned.', art: REVIEW_ART };
    case 'ending': return { name: endingName(t.ending), unit: ['ending', 'endings'], hint: 'Play it out against the best defence.', art: ART.endgames };
    case 'habit': { const [name, unit, hint] = HABITS[t.habit]; return { name, unit, hint, art: NAV_ART.play! }; }
  }
}

/** Opens what the task asks for, with so many puzzles as are left for now. Afterwards it leads back to `back`. */
export function startTask(t: Task, left: number, back: Route = { screen: 'plan' }): void {
  const count = Math.max(1, left);
  const level = { from: LOWEST, to: HIGHEST };
  switch (t.kind) {
    case 'theme': return useRun.getState().start({ mode: 'set', title: themeInfo(t.theme).name, back, query: { themes: [t.theme], ...level }, theme: t.theme, follow: 0, count });
    case 'opening': return useRun.getState().start({ mode: 'set', title: t.opening, back, query: { opening: t.opening, ...level }, follow: 0, count });
    case 'rated': return useRun.getState().start({ mode: 'rated', title: 'Rated puzzles', back, follow: useSettings.getState().ratedOffset, count });
    case 'mistakes': useTraining.getState().start('Your mistakes', { kind: 'mistake' }, back); return navigate({ screen: 'train' });
    case 'sprint': return visit({ screen: 'puzzles', id: 'sprint' }, back);
    case 'daily': return void solveDaily(back);
    case 'ending': return visit({ screen: 'endgame', id: endingFeat(t.ending) }, back);
    case 'review': {
      const next = waitingGames(useLibrary.getState().games, Date.now(), t.losses)[0];
      return next ? visit({ screen: 'review', id: next.id }, back) : navigate({ screen: 'games' });
    }
    // Habits are counted in new games.
    case 'habit': return navigate({ screen: 'play' });
  }
}
