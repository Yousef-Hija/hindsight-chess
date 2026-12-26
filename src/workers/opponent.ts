import { ENGINE } from '@/config/engine';
import { gameFens } from '@/core/chess/replay';
import { scoreValue } from '@/core/engine/uci';
import type { EngineClient } from '@/core/engine/client';
import { sampleMove, strengthFor } from '@/core/play/opponent';
import type { ColorChar, GameMove } from '@/core/types';
import { createEngine } from './engine';
import { maia } from './maia';

export interface PlayPosition {
  initialFen: string;
  moves: GameMove[];
}

/** The computer player. Holds its own engine, so a review running at the same time is unaffected. */
export class Opponent {
  private engine: EngineClient | null = null;

  constructor(private readonly rating: number) {}

  private stockfish(): EngineClient {
    if (!this.engine || this.engine.broken) this.engine = createEngine(1, ENGINE.hashMb);
    return this.engine;
  }

  async move(p: PlayPosition, moveMs: number): Promise<string> {
    const strength = strengthFor(this.rating);
    if (strength.kind === 'maia') {
      const policy = await maia.predict(gameFens(p).slice(-8), strength.level);
      return sampleMove(policy, strength.temperature, strength.floor, Math.random);
    }
    const engine = this.stockfish();
    engine.setOption('UCI_LimitStrength', strength.kind === 'limited');
    if (strength.kind === 'limited') engine.setOption('UCI_Elo', strength.elo);
    return engine.bestMove(p.initialFen, p.moves.map((m) => m.uci), `movetime ${Math.round(Math.max(60, Math.min(1500, moveMs)))}`);
  }

  /** A quick look at the position, used to answer draw offers. */
  async considersDraw(fen: string, side: ColorChar): Promise<boolean> {
    const engine = this.stockfish();
    engine.setOption('UCI_LimitStrength', false);
    const e = await engine.search({ fen, depth: 12, multipv: 1, capMs: 1500 });
    return scoreValue(e.score, side) <= 30;
  }

  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
  }
}
