/** Works out endgame tables off the main thread, and answers from them. */
import { toFen } from '@/core/chess/position';
import type { Ending, Stage } from '@/core/endgames/catalog';
import { bestMove, look, randomStart, toughest } from '@/core/endgames/play';
import { mateIn, tableOf, type Material } from '@/core/endgames/tables';
import { quizPosition, whyResult } from '@/core/endgames/why';
import { serve } from './remote';

serve({
  prepare: (materials: readonly Material[]) => { for (const m of materials) tableOf(m); },
  start: (e: Ending, stage: Stage) => randomStart(e, stage, Math.random),
  look,
  answer: (e: Ending, fens: readonly string[]) => toughest(e, fens, Math.random),
  best: bestMove,
  quiz: () => {
    const pos = quizPosition(Math.random);
    return { fen: toFen(pos), wins: mateIn(pos) !== null, why: whyResult(pos) };
  },
});
