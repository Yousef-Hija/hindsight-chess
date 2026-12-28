/** The start page. A first visit gets the way in, everybody else their day. */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLibrary } from '@/store/library';
import { usePractice } from '@/store/practice';
import { useProfile } from '@/store/profile';
import { Welcome } from '@/ui/home/Welcome';

const load = () => import('@/ui/home/Home');
const Home = lazy(load);
const WAIT = <p className="p-8 text-muted">Loading</p>;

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
  const [planned, setPlanned] = useState(false);
  useEffect(() => {
    void Promise.all([useLibrary.getState().load(), useProfile.getState().load(), usePractice.getState().load()]);
    // The page comes along meanwhile, so neither waits for the other. Should it not arrive, the screen itself says so.
    load().catch(() => {});
    hasPlan().then(setPlanned).catch(() => {});
  }, []);
  if (![games, profile, practice].every((s) => s.loaded)) return WAIT;
  return games.games.length || profile.link || practice.log.length || planned ? <Suspense fallback={WAIT}><Home /></Suspense> : <Welcome />;
}
