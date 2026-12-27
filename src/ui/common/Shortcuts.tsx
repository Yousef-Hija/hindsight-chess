import type { ScreenName } from '@/store/route';
import { Dialog } from './bits';

type Row = [keys: string[], what: string];

const WALK: Row[] = [[['←', '→'], 'Previous and next move'], [['↑', '↓'], 'Start and end']];
const FLIP: Row = [['F'], 'Turn the board'];
const TYPE: Row = [['M'], 'Type a move, such as Nf3'];

const LISTS: Partial<Record<ScreenName, { name: string; rows: Row[] }>> = {
  review: {
    name: 'Review',
    rows: [
      ...WALK, [['Space'], 'Play the moves'], [['N', 'P'], 'Next and previous key moment'], [['B'], 'Show the best line'], [['T'], 'Show the trap'],
      [['R'], 'Try this move again'], [['H'], 'Hint while trying'], [['Esc'], 'Back to the game'], [['S'], 'Share'], [['D'], 'Why a move got its label'], FLIP, TYPE,
    ],
  },
  play: { name: 'Play', rows: [FLIP, TYPE] },
  solve: {
    name: 'Puzzles',
    rows: [
      [['H'], 'Hint'], [['S'], 'Show the answer'], [['N', 'Space'], 'Next puzzle'], [['R'], 'Try it again'], [['←', '→'], 'Walk through the answer'], [['↑', '↓'], 'Its start and end'],
      [['A'], 'Analyse the position'], FLIP, TYPE, [['Esc'], 'Leave'],
    ],
  },
  problem: {
    name: 'Chess problems',
    rows: [
      [['H'], 'Hint'], [['S'], 'Show the solution'], [['R'], 'Try again'], [['N', 'Space'], 'Next problem'], [['←', '→'], 'Walk through the solution'], [['↑', '↓'], 'Its start and end'],
      [['←'], 'Take back a move, where you play both sides'], TYPE, [['Esc'], 'Leave'],
    ],
  },
  endgame: {
    name: 'Endgames',
    rows: [
      [['H'], 'Hint'], [['S'], 'Show how it goes'], [['B', '←'], 'Take back a move'], [['R'], 'Start again'], [['Space'], 'Take a wrong move back, or play another position'], [['N'], 'Next ending'],
      [['←', '→'], 'Walk through the moves at the end'], [['A'], 'Analyse the moves at the end'], [['W', 'D'], 'Answer \u201cWin or draw?\u201d'], TYPE, [['Esc'], 'Leave'],
    ],
  },
  train: { name: 'My mistakes', rows: [[['H'], 'Hint'], [['S'], 'Show the solution'], [['R'], 'Try again'], [['N', 'Space'], 'Next puzzle'], [['Esc'], 'Leave'], TYPE] },
  analysis: { name: 'Analysis', rows: [...WALK, [['E'], 'Engine on and off'], FLIP, TYPE] },
  openings: { name: 'Openings', rows: [...WALK, [['E'], 'Engine on and off'], FLIP, TYPE] },
};

/** Every shortcut, with the current screen's first. */
export function ShortcutsDialog({ screen, onClose }: { screen: ScreenName; onClose: () => void }) {
  const names = Object.keys(LISTS) as ScreenName[];
  const order = LISTS[screen] ? [screen, ...names.filter((n) => n !== screen)] : names;
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} wide reading>
      <div className="gap-8 sm:columns-2">
        {order.map((id) => (
          <section key={id} className="mb-6 break-inside-avoid">
            <h3 className="mb-1 text-base">{LISTS[id]!.name}</h3>
            <dl>
              {LISTS[id]!.rows.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-4 border-t border-line py-1.5">
                  <dt>{what}</dt>
                  <dd className="flex gap-1">{keys.map((k) => <kbd key={k} className="kbd">{k}</kbd>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="text-sm text-muted"><kbd className="kbd">?</kbd> opens this list on any screen.</p>
    </Dialog>
  );
}
