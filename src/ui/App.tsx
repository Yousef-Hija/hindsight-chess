import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAccounts } from '@/store/accounts';
import { unpack } from '@/store/arrival';
import { useLibrary } from '@/store/library';
import { firstLook, startOnline } from '@/store/online';
import { useProfile } from '@/store/profile';
import { navigate, useRoute, type ScreenName } from '@/store/route';
import { useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { showCoaches, showShortcuts, useUi } from '@/store/ui';
import { loadReviewCoach } from '@/store/voiced';
import { Face, NoFace } from './account/Face';
import { LockScreen } from './account/SignIn';
import { PieceSprites } from './board/PieceSprites';
import { applyLook, applyTheme } from './theme';
import { Icon } from './common/Icon';
import { ShortcutsDialog } from './common/Shortcuts';
import { Dialog, Loading, Logo, NavArt } from './common/bits';
import { Guard } from './common/Guard';
import { NAV_ART } from './common/navArt';
import { Notices } from './common/Notices';
import { later } from './common/later';
import { useKeys } from './common/useKeys';
import { GamesScreen } from './screens/GamesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ImportScreen } from './screens/ImportScreen';
import { ReviewScreen } from './screens/ReviewScreen';

/** `more` marks the screens that a phone keeps behind its menu button, upright or sideways. */
const NAV: { screen: ScreenName; label: string; more?: boolean }[] = [
  { screen: 'home', label: 'Home' },
  { screen: 'puzzles', label: 'Puzzles' },
  { screen: 'games', label: 'Games' },
  { screen: 'insights', label: 'Insights' },
  { screen: 'play', label: 'Play', more: true },
  { screen: 'plan', label: 'My plan', more: true },
  { screen: 'openings', label: 'Openings', more: true },
  { screen: 'analysis', label: 'Analysis', more: true },
  { screen: 'preferences', label: 'Options', more: true },
];

/** Screens that belong to the puzzles. */
const PUZZLING: ScreenName[] = ['solve', 'problem', 'endgame', 'drill', 'train'];

const CoachDialog = later(() => import('./coach/CoachDialog'));
const AccountScreen = later(() => import('./screens/AccountScreen'), <Loading />);
const OptionsScreen = later(() => import('./screens/OptionsScreen'), <Loading />);
const AnalysisScreen = later(() => import('./screens/AnalysisScreen'), <Loading />);
const PlayScreen = later(() => import('./screens/PlayScreen'), <Loading />);
const PuzzlesScreen = later(() => import('./screens/PuzzlesScreen'), <Loading />);
const SolveScreen = later(() => import('./screens/SolveScreen'), <Loading />);
const ProblemScreen = later(() => import('./screens/ProblemScreen'), <Loading />);
const EndgameScreen = later(() => import('./screens/EndgameScreen'), <Loading />);
const DrillScreen = later(() => import('./screens/DrillScreen'), <Loading />);
const TrainScreen = later(() => import('./screens/TrainScreen'), <Loading />);
const InsightsScreen = later(() => import('./screens/InsightsScreen'), <Loading />);
const PlanScreen = later(() => import('./screens/PlanScreen'), <Loading />);
const OpeningsScreen = later(() => import('./screens/OpeningsScreen'), <Loading />);

const NAV_ITEM = 'flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[0.74rem] font-semibold text-muted hover:text-ink aria-[current=page]:text-ink tabs:min-h-14 '
  + 'side:flex-none side:rounded-md side:py-2 side:hover:bg-raised side:aria-[current=page]:bg-raised short:py-1.5 short:text-[0.72rem] short:leading-tight '
  + 'menu:flex-row menu:justify-start menu:gap-3 menu:px-2.5 menu:py-[0.33rem] menu:text-[0.92rem] menu:text-ink';

const NavIcon = ({ screen }: { screen: ScreenName }) => {
  const art = NAV_ART[screen];
  return art ? <NavArt svg={art} /> : <Icon name="gear" size={24} className="m-px text-faint" />;
};

function Screen() {
  const { screen, id } = useRoute();
  switch (screen) {
    case 'home': return <HomeScreen />;
    case 'account': return <AccountScreen />;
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
    case 'plan': return <PlanScreen />;
    case 'openings': return <OpeningsScreen />;
    case 'preferences': return <OptionsScreen />;
  }
}

/** The way to the own account, or into one. */
function AccountButton({ current, className, size, onClick }: { current: boolean; className: string; size: number; onClick?: () => void }) {
  const me = useAccounts((s) => s.me);
  const any = useAccounts((s) => s.accounts.length > 0);
  return (
    <button type="button" className={className} aria-current={current ? 'page' : undefined} aria-label={me ? `${me.name}, your account` : undefined} onClick={() => { onClick?.(); navigate({ screen: 'account' }); }}>
      {me ? <Face face={me.face} size={size} className="rounded-md!" /> : <NoFace size={size} className="rounded-md!" />}
      <span className="max-w-full truncate">{me ? me.name : any ? 'Sign in' : 'Account'}</span>
    </button>
  );
}

const FRAME = 'flex h-full bg-panel pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]';

export function App() {
  const settings = useSettings();
  const { theme, animation } = settings;
  const locked = useAccounts((s) => s.locked);
  useLayoutEffect(() => applyTheme(theme), [theme]);
  useLayoutEffect(() => applyLook(settings), [settings]);
  useEffect(() => void document.documentElement.toggleAttribute('data-still', animation === 'off'), [animation]);
  return locked ? <div className={FRAME}><LockScreen /></div> : <Frame />;
}

function Frame() {
  const load = useLibrary((s) => s.load);
  const { screen, id } = useRoute();
  const [menu, setMenu] = useState(false);
  const main = useRef<HTMLElement>(null);
  const who = useAccounts((s) => s.me?.id);
  const shortcuts = useUi((s) => s.shortcuts);
  const coaches = useUi((s) => s.coaches);
  useKeys({ '?': () => showShortcuts(true) });
  useEffect(() => {
    void load();
    void useTraining.getState().load();
    startOnline();
    loadReviewCoach();
    // New games of the linked account, unless the last look was just now. Another device may have fetched them already.
    void unpack().then(firstLook).then(() => useProfile.getState().refresh());
  }, [load]);
  // In braces, because newer browsers return a promise here, which React would take for a clean-up.
  useLayoutEffect(() => { main.current?.scrollTo(0, 0); }, [screen, id, who]);
  const current = screen === 'import' ? 'games' : PUZZLING.includes(screen) ? 'puzzles' : screen;
  return (
    <div className={`${FRAME} flex-col-reverse side:flex-row`}>
      <PieceSprites />
      <nav aria-label="Main" className={`${screen === 'review' ? 'hidden side:flex' : 'flex'} shrink-0 bg-panel tabs:border-t tabs:border-line side:w-[84px] side:flex-col side:gap-0.5 side:px-1.5 side:pb-2 short:w-[72px] short:pt-1.5 short:overflow-y-auto short:[scrollbar-width:none] menu:w-[9.4rem] menu:px-2`}>
        <button type="button" onClick={() => navigate({ screen: 'home' })} className="hidden items-center justify-center pt-3 pb-3 side:flex short:hidden menu:justify-start menu:gap-1.5 menu:pt-3.5 menu:pb-4" aria-label="Hindsight, start page">
          <Logo size={38} className="menu:-ml-0.5" />
          <span className="hidden font-display text-[1.32rem] leading-none font-extrabold tracking-tight menu:block">Hindsight</span>
        </button>
        {NAV.map((n) => (
          <Fragment key={n.screen}>
            {n.screen === 'preferences' && <AccountButton current={current === 'account'} size={26} className={`${NAV_ITEM} mt-auto hidden side:flex short:hidden`} />}
            <button type="button" onClick={() => navigate({ screen: n.screen })} aria-current={current === n.screen ? 'page' : undefined} className={`${NAV_ITEM} ${n.more ? 'hidden side:flex short:hidden' : 'flex'}`}>
              <NavIcon screen={n.screen} />
              {n.label}
            </button>
          </Fragment>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" aria-current={current === 'account' || NAV.some((n) => n.more && n.screen === current) ? 'page' : undefined} className={`${NAV_ITEM} flex side:hidden short:flex`}>
          <Icon name="list" size={24} className="m-px" />
          More
        </button>
      </nav>
      <Notices />
      {shortcuts && <ShortcutsDialog screen={screen} onClose={() => showShortcuts(false)} />}
      {coaches && <CoachDialog onClose={() => showCoaches(false)} />}
      {menu && (
        <Dialog title="More" onClose={() => setMenu(false)}>
          <ul className="grid gap-2 short:grid-cols-2">
            <li><AccountButton current={current === 'account'} size={26} className="btn btn-lg w-full justify-start!" onClick={() => setMenu(false)} /></li>
            {NAV.filter((n) => n.more).map((n) => (
              <li key={n.screen}><button type="button" className="btn btn-lg w-full justify-start!" onClick={() => { setMenu(false); navigate({ screen: n.screen }); }}><NavIcon screen={n.screen} />{n.label}</button></li>
            ))}
          </ul>
        </Dialog>
      )}
      <main ref={main} className="backdrop thin-scroll relative flex-1 overflow-x-clip overflow-y-auto">
        <Guard key={`${screen} ${id ?? ''}`}>
          <Screen />
        </Guard>
      </main>
    </div>
  );
}
