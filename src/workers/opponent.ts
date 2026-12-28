import { ENGINE } from '@/config/engine';
import { gameFens } from '@/core/chess/replay';
import type { Taste } from '@/core/coach/voices';
import type { EngineClient } from '@/core/engine/client';
import { scoreValue } from '@/core/engine/uci';
import { appeal, LIMITED_LINES, limitedDepth, pickLimited, sampleMove, strengthFor } from '@/core/play/opponent';
import type { PositionEval } from '@/core/review/types';
import type { ColorChar, GameMove } from '@/core/types';
import { createEngine } from './engine';
import { maia } from './maia';

export interface PlayPosition {
  initialFen: string;
  moves: readonly GameMove[];
}

/** Longest thought about one move, in ms. */
const MOST_MS = 1500;
/** What a move that is just to an opponent's taste may cost, in centipawns. */
const TASTE_CP = 14;

/** The computer player. Holds its own engine, so a review running at the same time is unaffected. */
export class Opponent {
  private engine: EngineClient | null = null;
  /** The engine does one thing at a time. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly rating: number, private readonly taste: Taste | null = null) {}

  private search(p: PlayPosition, ask: { depth: number; multipv: number; capMs: number }): Promise<PositionEval> {
    const run = () => {
      if (!this.engine || this.engine.broken) this.engine = createEngine(1, ENGINE.hashMb);
      return this.engine.search({ fen: gameFens({ ...p, moves: [...p.moves] }).at(-1)!, path: { fen: p.initialFen, moves: p.moves.map((m) => m.uci) }, ...ask });
    };
    const result = this.tail.then(run, run);
    this.tail = result.catch(() => {});
    return result;
  }

  async move(p: PlayPosition, moveMs: number): Promise<string> {
    const strength = strengthFor(this.rating);
    const fens = gameFens({ ...p, moves: [...p.moves] });
    const fen = fens.at(-1)!;
    const lean = (uci: string) => (this.taste ? appeal(fen, uci, this.taste) : 0);
    if (strength.kind === 'maia') return sampleMove(await maia.predict(fens.slice(-8), strength.level), strength.temperature, strength.floor, Math.random, lean);
    const capMs = Math.round(Math.max(60, Math.min(MOST_MS, moveMs)));
    if (strength.kind === 'full') return (await this.search(p, { depth: 60, multipv: 1, capMs })).lines[0].pv[0];
    const { lines } = await this.search(p, { depth: limitedDepth(strength.level), multipv: LIMITED_LINES, capMs: MOST_MS });
    const side = fen.split(' ')[1] as ColorChar;
    return pickLimited(lines.map((l) => ({ uci: l.pv[0], value: scoreValue(l.score, side) })), strength.level, Math.random, (uci) => TASTE_CP * lean(uci));
  }

  /** A quick look at a position, for a remark about it. */
  look(p: PlayPosition): Promise<PositionEval> {
    return this.search(p, { depth: 11, multipv: 2, capMs: 450 });
  }

  /** Whether a draw is as much as this side can hope for. */
  async considersDraw(p: PlayPosition, side: ColorChar): Promise<boolean> {
    return scoreValue((await this.search(p, { depth: 12, multipv: 1, capMs: 1500 })).score, side) <= 30;
  }

  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
  }
}
