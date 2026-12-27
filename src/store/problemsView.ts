/** What the lists of problems show, and which problem comes next. Kept while the app is open. */
import { create } from 'zustand';
import { formOf, type Problem, type ProblemType } from '@/core/problems/catalog';
import { levelOf, type LevelId } from '@/core/puzzles/level';
import { usePractice } from './practice';
import { useFeats } from './feats';

interface ProblemsView {
  type: ProblemType | null;
  /** Length, piece or rule, or everything. */
  form: string | null;
  level: LevelId | null;
  /** Leaves out what is solved. */
  open: boolean;
  limit: number;
  set: (patch: Partial<Omit<ProblemsView, 'set' | 'visit'>>) => void;
  /** Another type starts without the filters of the last one. */
  visit: (type: ProblemType) => void;
}

/** Problems shown at once. */
export const PAGE = 24;

export const useProblemsView = create<ProblemsView>((set, get) => ({
  type: null, form: null, level: null, open: false, limit: PAGE,
  set: (patch) => set({ limit: PAGE, ...patch }),
  visit: (type) => { if (get().type !== type) set({ type, form: null, level: null, limit: PAGE }); },
}));

type Choice = Pick<ProblemsView, 'form' | 'level'>;
export const fitsView = (p: Problem, v: Choice): boolean => (!v.form || formOf(p) === v.form) && (!v.level || levelOf(p.rating).id === v.level);

const solved = (p: Problem): boolean => useFeats.getState().feats.get(p.id)?.best === 'good';

/** The problem to go on with: the next open one after `current`, or one for the reader's level to begin with. Null if all are solved. */
export function nextProblem(all: readonly Problem[], current: Problem | null): Problem | null {
  const view = useProblemsView.getState();
  const list = all.filter((p) => fitsView(p, view));
  const at = current ? list.findIndex((p) => p.id === current.id) : -1;
  // From the level of the reader's puzzles, once there is one.
  const { placed, rating } = usePractice.getState();
  const from = at >= 0 ? at + 1 : placed ? Math.max(0, list.findIndex((p) => p.rating >= rating.value - 200)) : 0;
  return [...list.slice(from), ...list.slice(0, from)].find((p) => p !== current && p.id !== current?.id && !solved(p)) ?? null;
}
