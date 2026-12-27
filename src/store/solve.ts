/** One puzzle on the board: the opponent's move that sets it up, the reader's moves, the replies, hints and the solution. */
import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { parseFen, isCheckmate } from '@/core/chess/position';
import { playUcis } from '@/core/chess/replay';
import type { Outcome } from '@/core/puzzles/log';
import type { RatedPuzzle } from '@/core/puzzles/pack';
import { terminalScore } from '@/core/engine/terminal';
import type { ColorChar } from '@/core/types';
import { liveEngine } from '@/workers/engine';

/** How long the opponent takes, in milliseconds. */
const PACE = { setup: 550, reply: 380, show: 750, setupFast: 260, replyFast: 200 } as const;
/** Depth for the move that shows why an answer was wrong. */
const REFUTE_DEPTH = 13;

export interface Step {
  uci: string;
  san: string;
  /** After the move. */
  fen: string;
}

interface SolveState {
  puzzle: RatedPuzzle | null;
  side: ColorChar;
  /** Every move of the line: the opponent's, then the solution. */
  steps: Step[];
  /** How many of them are on the board. */
  at: number;
  /** `set`: the first move is coming. `think`: the reader's turn. `wait`: the opponent answers. `wrong`: a move that fails is on the board. */
  phase: 'set' | 'think' | 'wait' | 'wrong' | 'show' | 'done';
  /** Known as soon as it can't get better: at the first mistake, or at the end. */
  outcome: Outcome | null;
  /** Hints for this move: the piece, then its square. */
  hints: 0 | 1 | 2;
  /** A hint was used at any move. */
  helped: boolean;
  /** The failed move, and the answer to it once the engine has found one. */
  wrong: (Step & { reply: string | null }) | null;
  /** Another mate than the one in the solution. */
  mate: Step | null;
  /** Thinking time so far, without the opponent's moves. */
  ms: number;
  since: number;
  /** In drills there is one try and no waiting. */
  strict: boolean;
  load: (p: RatedPuzzle | null, strict?: boolean) => void;
  play: (uci: string) => void;
  retry: () => void;
  hint: () => void;
  show: () => void;
  /** Goes through the solution once it is over. */
  go: (at: number) => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;
const later = (ms: number, act: () => void) => {
  clearTimeout(timer);
  timer = setTimeout(act, ms);
};

export const useSolve = create<SolveState>((set, get) => {
  const move = (to: number) => {
    const { steps } = get();
    set({ at: to });
    playMove(soundForSan(steps[to - 1].san));
  };
  const think = () => set({ phase: 'think', since: performance.now() });
  /** Thinking time up to now. */
  const spent = () => {
    const { phase, ms, since } = get();
    return phase === 'think' ? ms + performance.now() - since : ms;
  };
  const finish = () => {
    const { helped, outcome } = get();
    set({ phase: 'done', outcome: outcome ?? (helped ? 'help' : 'good') });
    playMove('solved');
  };
  /** Plays the rest of the solution by itself. */
  const run = () => {
    const { at, steps } = get();
    if (at >= steps.length) return set({ phase: 'done' });
    move(at + 1);
    later(PACE.show, run);
  };
  return {
    puzzle: null, side: 'w', steps: [], at: 0, phase: 'set', outcome: null, hints: 0, helped: false, wrong: null, mate: null, ms: 0, since: 0, strict: false,
    load: (puzzle, strict = false) => {
      clearTimeout(timer);
      liveEngine.stop();
      const steps = puzzle ? playUcis(puzzle.fen, puzzle.moves) : [];
      set({ puzzle, side: puzzle && puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w', steps, at: 0, phase: 'set', outcome: null, hints: 0, helped: false, wrong: null, mate: null, ms: 0, strict });
      if (puzzle) later(strict ? PACE.setupFast : PACE.setup, () => { move(1); think(); });
    },
    play: (uci) => {
      const { puzzle, phase, steps, at, outcome, strict } = get();
      if (!puzzle || phase !== 'think') return;
      const ms = spent();
      const [tried] = playUcis(steps[at - 1].fen, [uci]);
      if (!tried) return;
      const right = uci === steps[at].uci;
      if (right || isCheckmate(parseFen(tried.fen))) {
        set({ ms, wrong: null, hints: 0, mate: right ? null : tried });
        if (right) move(at + 1);
        else playMove(soundForSan(tried.san));
        if (!right || at + 1 === steps.length) return finish();
        set({ phase: 'wait' });
        return later(strict ? PACE.replyFast : PACE.reply, () => { move(at + 2); think(); });
      }
      set({ ms, phase: 'wrong', outcome: outcome ?? 'bad', wrong: { ...tried, reply: null } });
      playMove('failed');
      if (strict || terminalScore(tried.fen)) return;
      const mine = get().wrong;
      liveEngine.analyse({ fen: tried.fen, depth: REFUTE_DEPTH, multipv: 1 }).then((e) => {
        if (get().wrong === mine && mine && e?.lines[0]) set({ wrong: { ...mine, reply: e.lines[0].pv[0] } });
      }).catch(() => { /* The arrow is an extra. Without the engine there is none. */ });
    },
    retry: () => {
      if (get().phase !== 'wrong') return;
      liveEngine.stop();
      set({ wrong: null });
      think();
    },
    hint: () => {
      const { phase, hints } = get();
      if (phase === 'think') set({ hints: Math.min(2, hints + 1) as 1 | 2, helped: true });
    },
    show: () => {
      const { phase, outcome } = get();
      if (phase !== 'think' && phase !== 'wrong') return;
      liveEngine.stop();
      set({ ms: spent(), phase: 'show', outcome: outcome ?? 'bad', wrong: null });
      later(150, run);
    },
    go: (at) => {
      const { phase, steps, mate } = get();
      if (phase !== 'done' || at < 0 || at > steps.length) return;
      if (mate) set({ mate: null });
      if (at > get().at) move(at);
      else set({ at });
    },
  };
});

/** What the board shows right now. */
export function solveBoard(s: SolveState): { fen: string; lastMove: { from: string; to: string } | null } | null {
  if (!s.puzzle) return null;
  const step = s.wrong ?? s.mate ?? (s.at ? s.steps[s.at - 1] : null);
  return step ? { fen: step.fen, lastMove: { from: step.uci.slice(0, 2), to: step.uci.slice(2, 4) } } : { fen: s.puzzle.fen, lastMove: null };
}
