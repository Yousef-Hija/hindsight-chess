import { lazy, Suspense, useEffect, useState } from 'react';
import { useLibrary } from '@/store/library';
import { navigate, useRoute, type ScreenName } from '@/store/route';
import { useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { showShortcuts, useUi } from '@/store/ui';
import { PieceSprites } from './board/Board';
import { applyTheme } from './theme';
import { Icon, type IconName } from './common/Icon';
import { ShortcutsDialog } from './common/Shortcuts';
import { Dialog, Logo } from './common/bits';
import { Guard } from './common/Guard';
import { Notices } from './common/Notices';
import { useKeys } from './common/useKeys';
import { GamesScreen } from './screens/GamesScreen';
import { ImportScreen } from './screens/ImportScreen';
import { ReviewScreen } from './screens/ReviewScreen';

/** `more` marks the screens that a phone keeps behind its menu button. */
const NAV: { screen: ScreenName; label: string; icon: IconName; more?: boolean }[] = [
  { screen: 'games', label: 'Games', icon: 'games' },
  { screen: 'play', label: 'Play', icon: 'play' },
  { screen: 'train', label: 'Train', icon: 'train' },
  { screen: 'insights', label: 'Insights', icon: 'insights' },
  { screen: 'openings', label: 'Openings', icon: 'openings', more: true },
  { screen: 'analysis', label: 'Analysis', icon: 'board', more: true },
  { screen: 'preferences', label: 'Options', icon: 'options', more: true },
];

const OptionsScreen = lazy(() => import('./screens/OptionsScreen'));
const AnalysisScreen = lazy(() => import('./screens/AnalysisScreen'));
const PlayScreen = lazy(() => import('./screens/PlayScreen'));
const TrainScreen = lazy(() => import('./screens/TrainScreen'));
const InsightsScreen = lazy(() => import('./screens/InsightsScreen'));
const OpeningsScreen = lazy(() => import('./screens/OpeningsScreen'));

const NAV_ITEM = 'flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[0.72rem] font-semibold text-muted hover:text-ink aria-[current=page]:text-ink tabs:min-h-14 side:flex-none side:py-3 side:text-[0.8rem] side:aria-[current=page]:bg-raised short:gap-0 short:py-1 short:text-[0.7rem] short:leading-tight';

function Screen() {
  const { screen, id } = useRoute();
  switch (screen) {
    case 'games': return <GamesScreen />;
    case 'import': return <ImportScreen />;
    case 'review': return <ReviewScreen key={id} id={id ?? ''} />;
    case 'play': return <PlayScreen />;
    case 'analysis': return <AnalysisScreen />;
    case 'train': return <TrainScreen />;
    case 'insights': return <InsightsScreen />;
    case 'openings': return <OpeningsScreen />;
    case 'preferences': return <OptionsScreen />;
  }
}

export function App() {
  const load = useLibrary((s) => s.load);
  const { theme, animation } = useSettings();
  const { screen, id } = useRoute();
  const [menu, setMenu] = useState(false);
  const shortcuts = useUi((s) => s.shortcuts);
  useKeys({ '?': () => showShortcuts(true) });
  useEffect(() => {
    void load();
    void useTraining.getState().load();
  }, [load]);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => void document.documentElement.toggleAttribute('data-still', animation === 'off'), [animation]);
  const current = screen === 'import' ? 'games' : screen;
  return (
    <div className="flex h-full flex-col-reverse bg-panel side:flex-row pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      <PieceSprites />
      <nav aria-label="Main" className={`${screen === 'review' ? 'hidden side:flex' : 'flex'} shrink-0 border-line bg-panel tabs:border-t side:w-[84px] side:flex-col side:border-r short:w-[72px] short:overflow-y-auto short:[scrollbar-width:none]`}>
        <button type="button" onClick={() => navigate({ screen: 'games' })} className="hidden flex-col items-center gap-0.5 pt-4 pb-5 side:flex short:hidden" aria-label="Hindsight, your games">
          <Logo size={44} />
        </button>
        {NAV.map((n) => (
          <button key={n.screen} type="button" onClick={() => navigate({ screen: n.screen })} aria-current={current === n.screen ? 'page' : undefined}
            className={`${NAV_ITEM} ${n.more ? 'hidden side:flex' : 'flex'} ${n.screen === 'preferences' ? 'side:mt-auto' : ''}`}>
            <Icon name={n.icon} size={22} />
            {n.label}
          </button>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" aria-current={NAV.some((n) => n.more && n.screen === current) ? 'page' : undefined} className={`${NAV_ITEM} flex side:hidden`}>
          <Icon name="more" size={22} />
          More
        </button>
      </nav>
      <Notices />
      {shortcuts && <ShortcutsDialog screen={screen} onClose={() => showShortcuts(false)} />}
      {menu && (
        <Dialog title="More" onClose={() => setMenu(false)}>
          <ul className="grid gap-2">
            {NAV.filter((n) => n.more).map((n) => (
              <li key={n.screen}><button type="button" className="btn btn-lg w-full justify-start!" onClick={() => { setMenu(false); navigate({ screen: n.screen }); }}><Icon name={n.icon} size={22} />{n.label}</button></li>
            ))}
          </ul>
        </Dialog>
      )}
      <main className="thin-scroll relative flex-1 overflow-x-clip overflow-y-auto bg-ground">
        <Guard key={`${screen} ${id ?? ''}`}>
          <Suspense fallback={<p className="p-8 text-muted">Loading</p>}>
            <Screen />
          </Suspense>
        </Guard>
      </main>
    </div>
  );
}
