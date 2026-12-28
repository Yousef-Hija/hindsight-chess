/** The start page. A first visit gets the way in, everybody else their day. */
import { useEffect, useState } from 'react';
import { useAccounts } from '@/store/accounts';
import { useLibrary } from '@/store/library';
import { useOnline } from '@/store/online';
import { usePractice } from '@/store/practice';
import { useProfile } from '@/store/profile';
import { Loading } from '@/ui/common/bits';
import { later } from '@/ui/common/later';
import { Welcome } from '@/ui/home/Welcome';

const Home = later(() => import('@/ui/home/Home'), <Loading />);

/** Somebody can have made a plan before anything else. */
async function hasPlan(): Promise<boolean> {
  const { usePlan } = await import('@/store/plan');
  await usePlan.getState().load();
  return usePlan.getState().week !== null;
}

export function HomeScreen() {
  const games = useLibrary();
  const profile = useProfile();
  const practice = usePractice();
  /** On a new device, what there is may still be on its way. */
  const coming = useOnline((s) => s.standing === 'busy' && !s.at);
  const online = useAccounts((s) => !!s.me?.online);
  const [planned, setPlanned] = useState(false);
  useEffect(() => {
    void Promise.all([useLibrary.getState().load(), useProfile.getState().load(), usePractice.getState().load()]);
    // The page comes along meanwhile, so neither waits for the other. Should it not arrive, the screen itself says so.
    Home.ready().catch(() => {});
    hasPlan().then(setPlanned).catch(() => {});
  }, []);
  if (![games, profile, practice].every((s) => s.loaded)) return <Loading />;
  if (games.games.length || profile.link || practice.log.length || planned) return <Home />;
  return online && coming ? <Loading what="your account" /> : <Welcome />;
}
