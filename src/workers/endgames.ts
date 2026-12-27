/** Referee and opponent for endings: exact tables in a worker, and the engine for everything bigger. */
import type { Ending, Stage } from '@/core/endgames/catalog';
import { isKnown, type Look, type Start } from '@/core/endgames/play';
import { refereeAnswer, refereeBest, type Search } from '@/core/endgames/referee';
import { abortError } from '@/core/engine/client';
import { liveEngine } from './engine';
import { Remote } from './remote';

const remote = new Remote(() => new Worker(new URL('./endgame.worker.ts', import.meta.url), { type: 'module' }));

const search: Search = async (request) => {
  const e = await liveEngine.analyse(request);
  if (!e) throw abortError();
  return e;
};

export interface Question {
  fen: string;
  wins: boolean;
  why: string;
}

export const umpire = {
  /** Works out the tables ahead of time, or starts the engine. */
  async prepare(e: Ending): Promise<void> {
    if (!isKnown(e, e.fen)) liveEngine.warm();
    if (e.tables) await remote.ask('prepare', e.tables);
  },
  start: (e: Ending, stage: Stage) => remote.ask<Start>('start', e, stage),
  /** Judges the position after the reader's move, the last of `fens`, and says what the other side answers. */
  async judge(e: Ending, fens: readonly string[]): Promise<Look & { reply: string }> {
    const fen = fens.at(-1)!;
    if (!isKnown(e, fen)) return refereeAnswer(e, fen, search);
    const [look, reply] = await Promise.all([remote.ask<Look>('look', e, fen), remote.ask<string>('answer', e, fens)]);
    return { ...look, reply };
  },
  /** Moves to mate from here, if a table knows. */
  look: (e: Ending, fen: string): Promise<Look | null> => (isKnown(e, fen) ? remote.ask<Look>('look', e, fen) : Promise.resolve(null)),
  best: (e: Ending, fen: string): Promise<{ uci: string; n: number | null } | null> => (isKnown(e, fen) ? remote.ask('best', e, fen) : refereeBest(fen, search)),
  quiz: () => remote.ask<Question>('quiz'),
  stop: () => liveEngine.stop(),
};
