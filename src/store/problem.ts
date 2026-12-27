/** One chess problem on the board, while it is being solved and afterwards. */
import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { playUcis } from '@/core/chess/replay';
import { isForced, pliesOf, type Problem } from '@/core/problems/catalog';
import { arenaAt, reached, type Expansion, type Named } from '@/core/problems/play';
import type { Outcome } from '@/core/puzzles/log';
import { problemSolver } from '@/workers/problems';
import { useFeats } from './feats';

/** How long the other side takes, in milliseconds. */
const PACE = { reply: 420, show: 850 } as const;

export interface Step {
  uci: string;
  san: string;
  /** After the move. */
  fen: string;
}

interface ProblemState {
  problem: Problem | null;
  /** The moves on the board. */
  steps: Step[];
  /** How many of them are shown. */
  at: number;
  /** `wait`: the other side is about to answer. `wrong`: the last move, or the whole attempt, failed. */
  phase: 'think' | 'wait' | 'wrong' | 'show' | 'done';
  outcome: Outcome | null;
  /** Hints for this move: the piece, then its square. */
  hints: 0 | 1 | 2;
  hint: { from: string; to: string } | null;
  /** The line on the board can't lead to the goal any more, as a hint has found out. */
  astray: boolean;
  helped: boolean;
  /** Attempts that failed. */
  tries: number;
  /** What refutes the wrong move, or null if there is nothing to show, such as a stalemate. */
  refutation: Named | null;
  /** Once it is over: everything that can happen after this many of the moves. */
  node: number;
  expansion: Expansion | null;
  /** First moves that almost work. */
  misses: { move: Named; reply: Named }[];
  error: string | null;
  ms: number;
  since: number;
  load: (p: Problem | null) => void;
  play: (uci: string) => void;
  /** After a wrong move: back to the position before it. */
  retry: () => void;
  /** Takes back a move, where both sides are played. */
  back: () => void;
  restart: () => void;
  ask: () => void;
  show: () => void;
  go: (at: number) => void;
  /** Plays a move of a variation afterwards. */
  explore: (uci: string) => void;
}

/** The moves of a problem as steps, with the diagram of a proof game at the end instead of the start. */
export function stepsOf(p: Problem, ucis: readonly string[]): Step[] {
  if (p.kind === 'proof') return playUcis(START_FEN, [...ucis]);
  return ucis.map((uci, i) => {
    const before = arenaAt(p, ucis.slice(0, i));
    const m = before.read(uci)!;
    const san = before.san(m);
    return { uci, san, fen: arenaAt(p, ucis.slice(0, i + 1)).fen() };
  });
}
export const startOf = (p: Problem): string => (p.kind === 'proof' ? START_FEN : p.fen);

let timer: ReturnType<typeof setTimeout> | undefined;
const later = (ms: number, act: () => void) => {
  clearTimeout(timer);
  timer = setTimeout(act, ms);
};

const clean = (): Pick<ProblemState, 'steps' | 'at' | 'outcome' | 'hints' | 'hint' | 'astray' | 'helped' | 'tries' | 'refutation' | 'node' | 'expansion' | 'misses' | 'error'> =>
  ({ steps: [], at: 0, outcome: null, hints: 0, hint: null, astray: false, helped: false, tries: 0, refutation: null, node: 1, expansion: null, misses: [], error: null });

export const useProblem = create<ProblemState>((set, get) => {
  const spent = () => {
    const { phase, ms, since } = get();
    return phase === 'think' ? ms + performance.now() - since : ms;
  };
  const think = () => set({ phase: 'think', since: performance.now(), hints: 0, hint: null, astray: false });
  const add = (uci: string) => {
    const { problem, steps } = get();
    const next = stepsOf(problem!, [...steps.map((s) => s.uci), uci]);
    set({ steps: next, at: next.length });
    playMove(soundForSan(next.at(-1)!.san));
  };
  const ucis = () => get().steps.map((s) => s.uci);
  /** Runs something the solver does, unless the reader has moved on to another problem by then. */
  const solver = async <T>(ask: (p: Problem) => Promise<T>, then: (value: T) => void) => {
    const { problem, steps } = get();
    try {
      const value = await ask(problem!);
      if (get().problem === problem && get().steps === steps) then(value);
    } catch (e) {
      if (get().problem === problem) set({ error: e instanceof Error ? e.message : 'The solver failed', phase: get().phase === 'done' ? 'done' : 'wrong' });
    }
  };
  /** Finds out what can happen after the first `node` moves of the line. */
  const look = (node: number) => {
    const { problem } = get();
    if (!problem || !isForced(problem.kind)) return;
    set({ node, expansion: null });
    void solver((p) => problemSolver.expand(p, ucis().slice(0, node)), (expansion) => { if (get().node === node) set({ expansion }); });
  };
  /** Where to look for a position of the line: after the mate, at the last choice that Black had. */
  const nodeOf = (at: number): number => {
    const { problem, steps } = get();
    return steps[at - 1]?.san.endsWith('#') ? at - (problem!.kind === 'direct' ? 2 : 1) : at;
  };
  const finish = (outcome: Outcome) => {
    const { problem, outcome: known } = get();
    // The result stands once it is written down. Trying it again afterwards is for fun.
    set({ phase: 'done', outcome: known ?? outcome, hints: 0, hint: null });
    if (!known) useFeats.getState().record(problem!.id, outcome, get().ms);
    if (outcome !== 'bad') playMove('solved');
    look(1);
    const { misses } = get();
    if (isForced(problem!.kind) && problem!.n <= 3 && !misses.length) void problemSolver.nearMisses(problem!).then((m) => { if (get().problem === problem) set({ misses: m }); }).catch(() => { /* Only an extra. */ });
  };
  const solved = () => finish(get().helped || get().tries ? 'help' : 'good');
  /** Half-moves that the reader plays when both sides work together. */
  const own = (p: Problem): number => (p.kind === 'seriesself' ? p.n : pliesOf(p));

  return {
    problem: null, phase: 'think', ms: 0, since: 0, ...clean(),
    load: (problem) => {
      clearTimeout(timer);
      set({ ...clean(), problem, ms: 0 });
      think();
    },
    play: (uci) => {
      const { problem: p, phase } = get();
      if (!p || phase !== 'think') return;
      set({ ms: spent(), error: null });
      add(uci);
      if (isForced(p.kind)) {
        set({ phase: 'wait' });
        const from = performance.now();
        void solver((x) => problemSolver.judge(x, ucis(), get().tries), ({ right, over, reply }) => {
          if (!right) {
            set({ phase: 'wrong', refutation: reply, tries: get().tries + 1 });
            playMove('failed');
          } else if (!reply) solved();
          else later(Math.max(0, PACE.reply - (performance.now() - from)), () => {
            add(reply.uci);
            if (over) solved();
            else think();
          });
        });
        return;
      }
      const { steps } = get();
      if (steps.length < own(p)) return think();
      const done = p.kind === 'proof' ? steps.at(-1)!.fen.split(' ')[0] === p.fen.split(' ')[0] : reached(p, arenaAt(p, ucis()));
      if (!done) {
        set({ phase: 'wrong', tries: get().tries + 1, refutation: null });
        playMove('failed');
      } else if (p.kind === 'seriesself') {
        set({ phase: 'wait' });
        later(PACE.reply, () => { add(arenaReply(p, ucis())); solved(); });
      } else solved();
    },
    retry: () => {
      const { phase, steps } = get();
      if (phase !== 'wrong') return;
      set({ steps: steps.slice(0, -1), at: steps.length - 1, refutation: null });
      think();
    },
    back: () => {
      const { problem, phase, steps } = get();
      if (!problem || isForced(problem.kind) || !steps.length || (phase !== 'think' && phase !== 'wrong')) return;
      set({ ms: spent(), steps: steps.slice(0, -1), at: steps.length - 1 });
      think();
      playMove('move');
    },
    restart: () => {
      const { phase } = get();
      if (phase === 'wait' || phase === 'show') return;
      set({ ms: spent(), steps: [], at: 0, refutation: null, expansion: null });
      think();
    },
    ask: () => {
      const { problem: p, phase, steps, hints, hint } = get();
      if (!p || phase !== 'think' || hints === 2) return;
      if (hint) return set({ hints: 2 });
      const moves = ucis();
      if (isForced(p.kind)) {
        set({ helped: true });
        return void solver((x) => problemSolver.expand(x, moves), ({ answers }) => {
          const [best] = answers;
          if (best) set({ hints: 1, hint: { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4) } });
        });
      }
      if (moves.some((m, i) => m !== p.line[i])) return set({ astray: true, helped: true });
      const next = p.line[steps.length];
      set({ hints: 1, helped: true, hint: { from: next.slice(0, 2), to: next.slice(2, 4) } });
    },
    show: () => {
      const { problem: p, phase, steps } = get();
      if (!p || (phase !== 'think' && phase !== 'wrong')) return;
      clearTimeout(timer);
      // Everything that was right so far stays on the board.
      let keep = 0;
      if (isForced(p.kind)) keep = phase === 'wrong' ? steps.length - 1 : steps.length;
      else while (keep < steps.length && steps[keep].uci === p.line[keep]) keep++;
      set({ ms: spent(), phase: 'show', steps: steps.slice(0, keep), at: keep, refutation: null, hints: 0, hint: null, astray: false });
      const run = () => {
        const { steps: now } = get();
        if (!isForced(p.kind)) {
          if (now.length >= p.line.length) return finish('bad');
          add(p.line[now.length]);
          return later(PACE.show, run);
        }
        const moves = ucis();
        if (moves.length % 2 === 0) {
          void solver((x) => problemSolver.expand(x, moves), ({ answers }) => { add(answers[0].uci); later(PACE.show, run); });
        } else {
          void solver((x) => problemSolver.judge(x, moves, 0), ({ over, reply }) => {
            if (reply) add(reply.uci);
            if (over) finish('bad');
            else later(PACE.show, run);
          });
        }
      };
      later(250, run);
    },
    go: (at) => {
      const { phase, steps, at: now } = get();
      if (phase !== 'done' || at < 0 || at > steps.length || at === now) return;
      set({ at });
      look(nodeOf(at));
      if (at > now) playMove(soundForSan(steps[at - 1].san));
    },
    explore: (uci) => {
      const { phase, steps, at } = get();
      if (phase !== 'done') return;
      set({ steps: steps.slice(0, at) });
      add(uci);
      look(nodeOf(at + 1));
    },
  };
});

/** The mate that Black has to give at the end of a series selfmate. */
function arenaReply(p: Problem, moves: readonly string[]): string {
  const a = arenaAt(p, moves);
  return a.uci(a.legal()[0]);
}

/** The position on the board right now, with the move that led to it. */
export function problemBoard(s: Pick<ProblemState, 'problem' | 'steps' | 'at'>): { fen: string; lastMove: { from: string; to: string } | null } | null {
  if (!s.problem) return null;
  const step = s.at ? s.steps[s.at - 1] : null;
  return step ? { fen: step.fen, lastMove: { from: step.uci.slice(0, 2), to: step.uci.slice(2, 4) } } : { fen: startOf(s.problem), lastMove: null };
}
