/** Labels moves from hand-written engine lines, so each rule can be tested without an engine. */
import { Chess } from 'chess.js';
import { START_FEN } from '@/core/chess/position';
import { terminalEval, terminalScore } from '@/core/engine/terminal';
import { classify, moveFacts, staticFacts, type GameFacts, type MoveFacts } from '@/core/review/classify';
import type { PositionEval, Score, ThreatInfo, TraceEntry, TrapCheck } from '@/core/review/types';
import type { LabelId } from '@/config/labels';
import type { GameMove } from '@/core/types';

/** Engine lines, best first: SAN to a score from White's side, in centipawns or as "#3" / "#-3". */
export type Lines = Record<string, number | string>;

export const score = (v: number | string): Score => (typeof v === 'number' ? { cp: v } : { mate: Number(v.slice(1)) });

export function evaluation(fen: string, lines: Lines, depth = 18): PositionEval {
  const over = terminalScore(fen);
  if (over) return terminalEval(fen, over);
  const out = Object.entries(lines).map(([san, v]) => {
    const m = new Chess(fen).move(san);
    return { score: score(v), depth, pv: [m.from + m.to + (m.promotion ?? '')] };
  });
  return { fen, depth, asked: depth, multipv: 3, lines: out, score: out[0].score };
}

export interface Judged {
  labels: LabelId[];
  facts: MoveFacts[];
  traces: TraceEntry[][];
  /** The checks of one rule for one move, as text. */
  why: (index: number, label: LabelId) => { passed: boolean; failed: string[] };
}

export function judge(o: {
  fen?: string;
  /** Moves that lead to the position under test. */
  setup?: string;
  /** Each move under test with the engine's view of the position before it. */
  play: { move: string; lines: Lines }[];
  /** The engine's view of the final position. */
  then?: Lines;
  ratings?: [number | null, number | null];
  theory?: boolean[];
  traps?: (TrapCheck | null)[];
  /** What each move threatens. Without it, nobody has looked. */
  threats?: (ThreatInfo | null)[];
}): Judged {
  const chess = new Chess(o.fen ?? START_FEN);
  for (const san of o.setup?.split(' ') ?? []) chess.move(san);
  const fens = [chess.fen()];
  const moves: GameMove[] = [];
  for (const { move } of o.play) {
    const m = chess.move(move);
    moves.push({ san: m.san, uci: m.from + m.to + (m.promotion ?? '') });
    fens.push(chess.fen());
  }
  const g: GameFacts = {
    fens, moves,
    positions: fens.map((fen, i) => evaluation(fen, i < o.play.length ? o.play[i].lines : (o.then ?? {}))),
    theory: fens.map((_, i) => o.theory?.[i] ?? false),
    openings: fens.map(() => null),
    ratings: { w: o.ratings?.[0] ?? 1500, b: o.ratings?.[1] ?? 1500 },
  };
  const facts: MoveFacts[] = [];
  moves.forEach((_, i) => facts.push(moveFacts(g, i, staticFacts(g, i), { previous: facts[i - 1], trap: o.traps?.[i], threat: o.threats?.[i] })));
  const judged = facts.map(classify);
  return {
    labels: judged.map((j) => j.label), facts, traces: judged.map((j) => j.trace),
    why: (i, label) => {
      const t = judged[i].trace.find((x) => x.label === label)!;
      return { passed: t.passed, failed: t.parts.filter((p) => !p.ok).map((p) => p.text) };
    },
  };
}
