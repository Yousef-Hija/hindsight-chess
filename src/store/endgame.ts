/** One ending on the board, played out against the tables or the engine. */
import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { playUcis } from '@/core/chess/replay';
import { endingFeat, type Ending } from '@/core/endgames/catalog';
import { fromLine, reachedGoal, ruleEnd, type RuleEnd, type Start } from '@/core/endgames/play';
import { isAbort } from '@/core/engine/client';
import type { Outcome } from '@/core/puzzles/log';
import { umpire } from '@/workers/endgames';
import { useFeats } from './feats';

/** How long the other side takes, in milliseconds, and how many own moves a defence is shown for. */
const PACE = { reply: 420, show: 800, holds: 8 } as const;

export interface EndStep {
  uci: string;
  san: string;
  /** After the move. */
  fen: string;
  /** Moves to mate from here, if a table knows. */
  n: number | null;
  /** The reader's moves: how many moves the way to the mate got longer than it had to be. */
  lost?: number;
}

/** How it ended: by the rules, or because the ending has reached its point. */
export type EndReason = RuleEnd | 'queen' | 'alone' | 'held';

export interface Slip {
  /** The rule that ended the game, if one did. */
  end: RuleEnd | null;
  /** What the other side answers. */
  reply: { uci: string; san: string } | null;
  /** The opponent mates in so many moves. */
  n: number | null;
  /** Half-moves to take back. */
  plies: number;
}

interface EndgameState {
  ending: Ending | null;
  /** Which of the ending's kinds of starts. */
  stage: number;
  /** Null while it is being worked out. */
  start: Start | null;
  steps: EndStep[];
  at: number;
  phase: 'load' | 'think' | 'wait' | 'slip' | 'show' | 'done';
  outcome: Outcome | null;
  end: EndReason | null;
  slip: Slip | null;
  hints: 0 | 1 | 2;
  hint: { from: string; to: string; promo?: string } | null;
  helped: boolean;
  /** Moves that let the result slip. */
  tries: number;
  error: string | null;
  ms: number;
  since: number;
  load: (e: Ending | null, stage?: number) => void;
  /** The same position once more. */
  again: () => void;
  /** A new one, where starts are random. */
  another: () => void;
  play: (uci: string) => void;
  /** Takes the wrong move back. */
  retry: () => void;
  /** Takes back the last move and its answer. */
  back: () => void;
  ask: () => void;
  show: () => void;
  /** Ends the demonstration. */
  halt: () => void;
  go: (at: number) => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;
const later = (ms: number, act: () => void) => {
  clearTimeout(timer);
  timer = setTimeout(act, ms);
};
/** Goes up with every change that makes answers on their way useless. */
let turn = 0;

const clean = (): Pick<EndgameState, 'steps' | 'at' | 'outcome' | 'end' | 'slip' | 'hints' | 'hint' | 'helped' | 'tries' | 'error' | 'ms'> =>
  ({ steps: [], at: 0, outcome: null, end: null, slip: null, hints: 0, hint: null, helped: false, tries: 0, error: null, ms: 0 });

export const useEndgame = create<EndgameState>((set, get) => {
  const spent = () => {
    const { phase, ms, since } = get();
    return phase === 'think' ? ms + performance.now() - since : ms;
  };
  const think = () => set({ phase: 'think', since: performance.now(), hints: 0, hint: null, slip: null });
  const fens = (): string[] => [get().start!.fen, ...get().steps.map((s) => s.fen)];
  const ucis = (): string[] => get().steps.map((s) => s.uci);
  const here = (): string => fens().at(-1)!;
  /** Moves to mate before the next move. */
  const known = (): number | null => (get().steps.length ? get().steps.at(-1)!.n : get().start!.n);
  const add = (uci: string, n: number | null, lost?: number) => {
    const { steps } = get();
    const [move] = playUcis(here(), [uci]);
    set({ steps: [...steps, { uci: move.uci, san: move.san, fen: move.fen, n, ...(lost !== undefined ? { lost } : {}) }], at: steps.length + 1 });
    playMove(soundForSan(move.san));
  };
  /** Waits for the referee, unless the reader has moved on by then. */
  const ask = async <T>(question: Promise<T>, then: (value: T) => void) => {
    const mine = turn;
    try {
      const value = await question;
      if (mine === turn) then(value);
    } catch (e) {
      if (mine !== turn || isAbort(e)) return;
      set({ error: e instanceof Error ? e.message : 'The engine failed', phase: get().start ? 'slip' : 'load', slip: { end: null, reply: null, n: null, plies: 0 } });
    }
  };
  const finish = (end: EndReason | null, outcome: Outcome) => {
    const { ending, stage, start, steps, outcome: before } = get();
    // The first result of a position stands. Playing it again afterwards is for fun.
    set({ phase: 'done', end, outcome: before ?? outcome, hints: 0, hint: null });
    if (outcome !== 'bad') playMove('solved');
    if (before) return;
    const own = steps.filter((_, i) => i % 2 === 0).length;
    const over = end === 'mate' && start!.n !== null && ending!.goal === 'mate' && outcome === 'good' ? own - start!.n : undefined;
    useFeats.getState().record(endingFeat(ending!.id, stage), outcome, get().ms, over !== undefined ? { over } : {});
  };
  const won = (end: EndReason) => finish(end, get().helped || get().tries ? 'help' : 'good');
  const slipped = (slip: Slip) => {
    set({ phase: 'slip', slip, tries: get().tries + 1 });
    playMove('failed');
  };
  const fine = (end: RuleEnd): boolean => end === 'mate' || (get().ending!.goal === 'draw' && end !== 'mated');
  /** After the opponent's answer: it is over, or the reader goes on. */
  const settled = (): EndReason | null => {
    const { ending, start, steps } = get();
    if (reachedGoal(ending!, start!.fen, here())) return ending!.goal === 'queen' ? 'queen' : 'alone';
    return ending!.goal === 'draw' && Math.ceil(steps.length / 2) >= ending!.hold! ? 'held' : null;
  };
  const begin = (e: Ending, stage: number, keep: Start | null) => {
    clearTimeout(timer);
    umpire.stop();
    turn++;
    set({ ...clean(), ending: e, stage, start: keep, phase: 'load' });
    if (keep) return think();
    if (!e.random) {
      void ask(umpire.prepare(e).then(() => umpire.look(e, e.fen)), (look) => { set({ start: { fen: e.fen, n: look?.n ?? null } }); think(); });
      return;
    }
    void ask(umpire.prepare(e).then(() => umpire.start(e, e.random!.stages[stage])), (start) => { set({ start }); think(); });
  };

  return {
    ending: null, stage: 0, start: null, phase: 'load', since: 0, ...clean(),
    load: (e, stage = e?.random ? e.random.stages.length - 1 : 0) => {
      if (e) return begin(e, stage, null);
      clearTimeout(timer);
      umpire.stop();
      turn++;
      set({ ...clean(), ending: null, start: null, phase: 'load' });
    },
    again: () => {
      const { ending, stage, start, phase, outcome, helped, tries } = get();
      if (!ending || phase === 'load') return;
      begin(ending, stage, start);
      // A result that has been written down stands, and starting over doesn't undo a slip.
      set({ outcome, helped, tries });
    },
    another: () => {
      const { ending, stage } = get();
      if (ending) begin(ending, stage, null);
    },
    play: (uci) => {
      const { ending: e, phase } = get();
      if (!e || phase !== 'think') return;
      set({ ms: spent(), error: null });
      const before = known();
      add(uci, null);
      const end = ruleEnd(fens(), e.side);
      if (end) return fine(end) ? won(end) : slipped({ end, reply: null, n: null, plies: 1 });
      set({ phase: 'wait' });
      const from = performance.now();
      turn++;
      void ask(umpire.judge(e, fens()), ({ keeps, n, reply }) => {
        const answer = fromLine(e, ucis()) ?? reply;
        if (!keeps) return slipped({ end: null, reply: { uci: answer, san: playUcis(here(), [answer])[0].san }, n: e.goal === 'draw' ? n : null, plies: 1 });
        const { steps } = get();
        const lost = e.goal === 'mate' && n !== null && before !== null ? n - (before - 1) : undefined;
        set({ steps: [...steps.slice(0, -1), { ...steps.at(-1)!, n, ...(lost !== undefined ? { lost } : {}) }] });
        later(Math.max(0, PACE.reply - (performance.now() - from)), () => {
          add(answer, n);
          const over = ruleEnd(fens(), e.side);
          if (over) return fine(over) ? won(over) : slipped({ end: over, reply: null, n: null, plies: 2 });
          const reached = settled();
          if (reached) won(reached);
          else think();
        });
      });
    },
    retry: () => {
      const { phase, steps, slip } = get();
      if (phase !== 'slip' || !slip) return;
      const left = steps.slice(0, Math.max(0, steps.length - slip.plies));
      // After a failure of the engine: judge the same move again.
      if (!slip.plies && steps.length % 2 === 1) {
        const last = steps.at(-1)!.uci;
        set({ steps: steps.slice(0, -1), at: steps.length - 1, error: null });
        think();
        return get().play(last);
      }
      set({ steps: left, at: left.length, error: null });
      think();
    },
    back: () => {
      const { phase, steps } = get();
      if (phase !== 'think' || steps.length < 2) return;
      set({ ms: spent(), steps: steps.slice(0, -2), at: steps.length - 2, helped: true });
      think();
      playMove('move');
    },
    ask: () => {
      const { ending: e, phase, hints, hint } = get();
      if (!e || phase !== 'think' || hints === 2) return;
      if (hint) return set({ hints: 2 });
      set({ helped: true });
      const next = fromLine(e, ucis());
      const tell = (uci: string) => set({ hints: 1, hint: { from: uci.slice(0, 2), to: uci.slice(2, 4), promo: uci[4] } });
      if (next) tell(next);
      else void ask(umpire.best(e, here()), (best) => best && get().phase === 'think' && tell(best.uci));
    },
    show: () => {
      const { ending: e, phase, steps, slip } = get();
      if (!e || (phase !== 'think' && phase !== 'slip')) return;
      clearTimeout(timer);
      umpire.stop();
      turn++;
      const keep = phase === 'slip' && slip ? steps.slice(0, Math.max(0, steps.length - (slip.plies || steps.length % 2))) : steps;
      set({ ms: spent(), phase: 'show', steps: keep, at: keep.length, slip: null, hints: 0, hint: null, error: null });
      const from = keep.length;
      const over = (): boolean => {
        const end = ruleEnd(fens(), e.side);
        const reached = end ?? (get().steps.length % 2 === 0 ? settled() : null);
        const enough = e.goal === 'draw' && get().steps.length - from >= 2 * PACE.holds;
        if (reached || enough) finish(reached, 'bad');
        return !!reached || enough;
      };
      const own = () => {
        const next = fromLine(e, ucis());
        void ask(next ? Promise.resolve({ uci: next, n: null }) : umpire.best(e, here()), (best) => {
          if (!best) return finish(null, 'bad');
          add(best.uci, best.n);
          if (!over()) later(PACE.show, other);
        });
      };
      const other = () => {
        const next = fromLine(e, ucis());
        void ask<{ reply: string; n: number | null }>(next ? Promise.resolve({ reply: next, n: null }) : umpire.judge(e, fens()), ({ reply, n }) => {
          add(reply, n);
          if (!over()) later(PACE.show, own);
        });
      };
      later(250, own);
    },
    halt: () => {
      if (get().phase !== 'show') return;
      clearTimeout(timer);
      umpire.stop();
      turn++;
      finish(null, 'bad');
    },
    go: (at) => {
      const { phase, steps, at: now } = get();
      if (phase !== 'done' || at < 0 || at > steps.length || at === now) return;
      set({ at });
      if (at > now) playMove(soundForSan(steps[at - 1].san));
    },
  };
});

/** The position on the board right now, with the move that led to it. */
export function endgameBoard(s: Pick<EndgameState, 'start' | 'steps' | 'at'>): { fen: string; lastMove: { from: string; to: string } | null } | null {
  if (!s.start) return null;
  const step = s.at ? s.steps[s.at - 1] : null;
  return step ? { fen: step.fen, lastMove: { from: step.uci.slice(0, 2), to: step.uci.slice(2, 4) } } : { fen: s.start.fen, lastMove: null };
}
