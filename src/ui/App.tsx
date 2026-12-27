import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { useLibrary } from '@/store/library';
import { navigate, useRoute, type ScreenName } from '@/store/route';
import { useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { showShortcuts, useUi } from '@/store/ui';
import { PieceSprites } from './board/PieceSprites';
import { applyLook, applyTheme } from './theme';
import { Icon } from './common/Icon';
import { ShortcutsDialog } from './common/Shortcuts';
import { Dialog, Logo, NavArt } from './common/bits';
import { Guard } from './common/Guard';
import { NAV_ART } from './common/navArt';
import { Notices } from './common/Notices';
import { useKeys } from './common/useKeys';
import { GamesScreen } from './screens/GamesScreen';
import { ImportScreen } from './screens/ImportScreen';
import { ReviewScreen } from './screens/ReviewScreen';

/** `more` marks the screens that a phone keeps behind its menu button. */
const NAV: { screen: ScreenName; label: string; more?: boolean }[] = [
  { screen: 'games', label: 'Games' },
  { screen: 'play', label: 'Play' },
  { screen: 'puzzles', label: 'Puzzles' },
  { screen: 'insights', label: 'Insights' },
  { screen: 'openings', label: 'Openings', more: true },
  { screen: 'analysis', label: 'Analysis', more: true },
  { screen: 'preferences', label: 'Options', more: true },
];

/** Screens that belong to the puzzles. */
const PUZZLING: ScreenName[] = ['solve', 'problem', 'endgame', 'drill', 'train'];

const OptionsScreen = lazy(() => import('./screens/OptionsScreen'));
const AnalysisScreen = lazy(() => import('./screens/AnalysisScreen'));
const PlayScreen = lazy(() => import('./screens/PlayScreen'));
const PuzzlesScreen = lazy(() => import('./screens/PuzzlesScreen'));
const SolveScreen = lazy(() => import('./screens/SolveScreen'));
const ProblemScreen = lazy(() => import('./screens/ProblemScreen'));
const EndgameScreen = lazy(() => import('./screens/EndgameScreen'));
const DrillScreen = lazy(() => import('./screens/DrillScreen'));
const TrainScreen = lazy(() => import('./screens/TrainScreen'));
const InsightsScreen = lazy(() => import('./screens/InsightsScreen'));
const OpeningsScreen = lazy(() => import('./screens/OpeningsScreen'));

const NAV_ITEM = 'flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[0.74rem] font-semibold text-muted hover:text-ink aria-[current=page]:text-ink tabs:min-h-14 '
  + 'side:flex-none side:rounded-md side:py-2 side:hover:bg-raised side:aria-[current=page]:bg-raised short:gap-0 short:py-1 short:text-[0.7rem] short:leading-tight '
  + 'menu:flex-row menu:justify-start menu:gap-3 menu:px-2.5 menu:py-[0.33rem] menu:text-[0.92rem] menu:text-ink';

const NavIcon = ({ screen }: { screen: ScreenName }) => {
  const art = NAV_ART[screen];
  return art ? <NavArt svg={art} className="short:size-5.5" /> : <Icon name="gear" size={24} className="m-px text-faint short:m-0 short:size-5.5" />;
};

function Screen() {
  const { screen, id } = useRoute();
  switch (screen) {
    case 'games': return <GamesScreen />;
    case 'import': return <ImportScreen />;
    case 'review': return <ReviewScreen key={id} id={id ?? ''} />;
    case 'play': return <PlayScreen />;
    case 'analysis': return <AnalysisScreen />;
    case 'puzzles': return <PuzzlesScreen />;
    case 'solve': return <SolveScreen />;
    case 'problem': return <ProblemScreen key={id} id={id ?? ''} />;
    case 'endgame': return <EndgameScreen key={id} id={id ?? ''} />;
    case 'drill': return <DrillScreen />;
    case 'train': return <TrainScreen />;
    case 'insights': return <InsightsScreen />;
    case 'openings': return <OpeningsScreen />;
    case 'preferences': return <OptionsScreen />;
  }
}

export function App() {
  const load = useLibrary((s) => s.load);
  const settings = useSettings();
  const { theme, animation } = settings;
  const { screen, id } = useRoute();
  const [menu, setMenu] = useState(false);
  const shortcuts = useUi((s) => s.shortcuts);
  useKeys({ '?': () => showShortcuts(true) });
  useEffect(() => {
    void load();
    void useTraining.getState().load();
  }, [load]);
  useLayoutEffect(() => applyTheme(theme), [theme]);
  useLayoutEffect(() => applyLook(settings), [settings]);
  useEffect(() => void document.documentElement.toggleAttribute('data-still', animation === 'off'), [animation]);
  const current = screen === 'import' ? 'games' : PUZZLING.includes(screen) ? 'puzzles' : screen;
  return (
    <div className="flex h-full flex-col-reverse bg-panel side:flex-row pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      <PieceSprites />
      <nav aria-label="Main" className={`${screen === 'review' ? 'hidden side:flex' : 'flex'} shrink-0 bg-panel tabs:border-t tabs:border-line side:w-[84px] side:flex-col side:gap-0.5 side:px-1.5 side:pb-2 short:w-[72px] short:overflow-y-auto short:[scrollbar-width:none] menu:w-[9.4rem] menu:px-2`}>
        <button type="button" onClick={() => navigate({ screen: 'games' })} className="hidden items-center justify-center pt-3 pb-3 side:flex short:hidden menu:justify-start menu:gap-1.5 menu:pt-3.5 menu:pb-4" aria-label="Hindsight, your games">
          <Logo size={38} className="menu:-ml-0.5" />
          <span className="hidden font-display text-[1.32rem] leading-none font-extrabold tracking-tight menu:block">Hindsight</span>
        </button>
        {NAV.map((n) => (
          <button key={n.screen} type="button" onClick={() => navigate({ screen: n.screen })} aria-current={current === n.screen ? 'page' : undefined}
            className={`${NAV_ITEM} ${n.more ? 'hidden side:flex' : 'flex'} ${n.screen === 'preferences' ? 'side:mt-auto' : ''}`}>
            <NavIcon screen={n.screen} />
            {n.label}
          </button>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" aria-current={NAV.some((n) => n.more && n.screen === current) ? 'page' : undefined} className={`${NAV_ITEM} flex side:hidden`}>
          <Icon name="list" size={24} className="m-px" />
          More
        </button>
      </nav>
      <Notices />
      {shortcuts && <ShortcutsDialog screen={screen} onClose={() => showShortcuts(false)} />}
      {menu && (
        <Dialog title="More" onClose={() => setMenu(false)}>
          <ul className="grid gap-2">
            {NAV.filter((n) => n.more).map((n) => (
              <li key={n.screen}><button type="button" className="btn btn-lg w-full justify-start!" onClick={() => { setMenu(false); navigate({ screen: n.screen }); }}><NavIcon screen={n.screen} />{n.label}</button></li>
            ))}
          </ul>
        </Dialog>
      )}
      <main className="backdrop thin-scroll relative flex-1 overflow-x-clip overflow-y-auto">
        <Guard key={`${screen} ${id ?? ''}`}>
          <Suspense fallback={<p className="p-8 text-muted">Loading</p>}>
            <Screen />
          </Suspense>
        </Guard>
      </main>
    </div>
  );
}
