/** One exercise at a time: try a move, get a verdict, ask for hints or the solution. */
import { create } from 'zustand';
import { playLabel, playMove, soundForSan } from '@/audio/sound';
import type { LabelId } from '@/config/labels';
import { playUcis } from '@/core/chess/replay';
import { terminalEval, terminalScore } from '@/core/engine/terminal';
import { expectedPoints } from '@/core/review/expected';
import type { EngineLine } from '@/core/review/types';
import { knownAnswer, verdictFor, type Exercise, type Verdict } from '@/core/training/solver';
import { liveEngine } from '@/workers/engine';

/** Depth for judging a move the review had no line for. */
const CHECK_DEPTH = 16;

export interface Attempt {
  uci: string;
  san: string;
  fen: string;
  verdict: Verdict;
  loss: number;
  /** What the opponent answers, starting with their move. */
  reply: string[];
}

interface SolverState {
  exercise: Exercise | null;
  status: 'trying' | 'checking' | 'judged' | 'shown';
  attempt: Attempt | null;
  /** 0 none, 1 the piece, 2 the piece and its square. */
  hints: 0 | 1 | 2;
  /** Wrong answers so far. A better move that wasn't good enough is not held against anyone. */
  misses: number;
  error: string | null;
  load: (e: Exercise | null) => void;
  answer: (uci: string) => Promise<Attempt | null>;
  /** Puts the position back for another try. */
  again: () => void;
  hint: () => void;
  show: () => void;
}

export const verdictLabel: Record<Verdict, LabelId> = { best: 'best', right: 'excellent', close: 'inaccuracy', wrong: 'mistake' };

export const useSolver = create<SolverState>((set, get) => ({
  exercise: null,
  status: 'trying',
  attempt: null,
  hints: 0,
  misses: 0,
  error: null,
  load: (exercise) => set({ exercise, status: 'trying', attempt: null, hints: 0, misses: 0, error: null }),
  answer: async (uci) => {
    const { exercise: e, status } = get();
    if (!e || status !== 'trying') return null;
    const [move] = playUcis(e.fen, [uci]);
    if (!move) return null;
    playMove(soundForSan(move.san));
    const base = { uci: move.uci, san: move.san, fen: move.fen };
    let answer = knownAnswer(e, move.uci);
    if (!answer) {
      set({ status: 'checking', attempt: { ...base, verdict: 'close', loss: 0, reply: [] }, error: null });
      const over = terminalScore(move.fen);
      try {
        const after = over ? terminalEval(move.fen, over) : await liveEngine.analyse({ fen: move.fen, depth: CHECK_DEPTH, multipv: 1 });
        // Another exercise was opened, or the search was replaced by a newer one.
        if (get().exercise !== e || get().status !== 'checking') return null;
        if (!after) throw new Error('The engine stopped');
        const best: EngineLine | undefined = e.lines[0];
        answer = {
          loss: Math.max(0, (best ? expectedPoints(best.score, e.side, e.k) : 1) - expectedPoints(after.score, e.side, e.k)),
          reply: after.lines[0]?.pv ?? [],
        };
      } catch (err) {
        if (get().exercise === e) set({ status: 'trying', attempt: null, error: err instanceof Error ? err.message : 'The engine stopped' });
        return null;
      }
    }
    const verdict = verdictFor(e, move.uci, answer.loss);
    const attempt: Attempt = { ...base, verdict, ...answer };
    set((s) => ({ status: 'judged', attempt, misses: s.misses + (verdict === 'wrong' ? 1 : 0), error: null }));
    playLabel(verdictLabel[verdict]);
    return attempt;
  },
  again: () => set({ status: 'trying', attempt: null }),
  hint: () => set((s) => ({ hints: Math.min(2, s.hints + 1) as 0 | 1 | 2, status: 'trying', attempt: null })),
  show: () => {
    const e = get().exercise;
    if (!e?.lines[0]) return;
    const [move] = playUcis(e.fen, e.lines[0].pv);
    if (!move) return;
    playMove(soundForSan(move.san));
    set({ status: 'shown', attempt: { uci: move.uci, san: move.san, fen: move.fen, verdict: 'best', loss: 0, reply: e.lines[0].pv.slice(1) } });
  },
}));
