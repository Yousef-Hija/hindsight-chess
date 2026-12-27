import { useEffect, useMemo } from 'react';
import { themeResults } from '@/core/puzzles/log';
import { isProblemType, type ProblemType } from '@/core/problems/catalog';
import type { PuzzleIndex } from '@/core/puzzles/shelf';
import { isTheme, themeInfo } from '@/core/puzzles/themes';
import { useFeats } from '@/store/feats';
import { usePractice } from '@/store/practice';
import { redirect, useRoute } from '@/store/route';
import { useTraining } from '@/store/training';
import { Empty } from '@/ui/common/bits';
import { BattlePage, ChallengePage } from '@/ui/puzzles/BattlePage';
import { DailyPage } from '@/ui/puzzles/DailyPage';
import { EndgamesPage } from '@/ui/puzzles/EndgamePages';
import { SprintPage, SurvivalPage } from '@/ui/puzzles/DrillPages';
import { HistoryPage } from '@/ui/puzzles/HistoryPage';
import { Hub } from '@/ui/puzzles/Hub';
import { MixesPage } from '@/ui/puzzles/MixesPage';
import { OpeningPage, OpeningsPage } from '@/ui/puzzles/OpeningPages';
import { ProblemsPage, ProblemTypePage } from '@/ui/puzzles/ProblemPages';
import { SetPage } from '@/ui/puzzles/SetPage';
import { readPicture } from '@/ui/puzzles/ThemeTile';
import { useShelfIndex } from '@/ui/puzzles/useIndex';

/** Everything under #puzzles: the hub and its pages. */
export default function PuzzlesScreen() {
  const page = useRoute((r) => r.id) ?? '';
  const loaded = usePractice((s) => s.loaded);
  const { index, error, again } = useShelfIndex();
  useEffect(() => {
    void usePractice.getState().load();
    void useTraining.getState().load();
    void useFeats.getState().load();
  }, []);
  // A page of its own starts at its top.
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); }, [page]);
  if (!loaded) return <p className="p-8 text-muted">Loading your puzzles</p>;
  if (page === 'history') return <HistoryPage />;
  if (page === 'sprint') return <SprintPage />;
  if (page === 'survival') return <SurvivalPage />;
  if (page === 'battle') return <BattlePage />;
  if (page.startsWith('battle-')) return <ChallengePage code={page.slice(7)} />;
  if (page === 'endgames') return <EndgamesPage />;
  if (page === 'problems') return <ProblemsPage />;
  if (page.startsWith('problems-') && isProblemType(page.slice(9))) return <ProblemTypePage type={page.slice(9) as ProblemType} />;
  if (error) return <Empty main title="The puzzles didn't load" action={<button type="button" className="btn btn-solid" onClick={again}>Try again</button>}>{error}.</Empty>;
  if (!page) return <Hub index={index} />;
  if (page === 'daily') return <DailyPage index={index} />;
  if (!index) return <p className="p-8 text-muted">Loading the puzzles</p>;
  if (page === 'mixes') return <MixesPage index={index} />;
  if (page === 'openings') return <OpeningsPage index={index} />;
  if (page.startsWith('opening-')) return <OpeningPage index={index} slug={page.slice(8)} />;
  if (page.startsWith('theme-') && isTheme(page.slice(6))) return <ThemePage index={index} id={page.slice(6)} />;
  return <Empty main title="There is nothing here" action={<button type="button" className="btn btn-solid" onClick={() => redirect({ screen: 'puzzles' })}>All puzzles</button>}>This page may have moved.</Empty>;
}

function ThemePage({ index, id }: { index: PuzzleIndex; id: string }) {
  const t = themeInfo(id);
  const log = usePractice((s) => s.log);
  const own = usePractice((s) => s.rating.value);
  const result = useMemo(() => themeResults(log, own).get(id), [log, own, id]);
  const themes = useMemo(() => [id], [id]);
  return (
    <SetPage key={id} title={t.name} picture={readPicture(index.pictures?.[id])} themes={themes} counts={index.themes[id]} result={result} here={{ screen: 'puzzles', id: `theme-${id}` }}
      text={<><p>{t.what}</p><p className="mt-1.5 text-muted">{t.tip}</p></>} />
  );
}
