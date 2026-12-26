import { positionKey } from '../chess/position';
import type { Db } from '@/db/db';
import type { EngineLine, PositionEval, Score } from '../review/types';

interface Stored {
  depth: number;
  asked: number;
  multipv: number;
  lines: EngineLine[];
  score: Score;
}

/** Searches with more lines than a review uses are kept apart, so a wide shallow one never competes with a deep one. */
const WIDE_FROM = 4;

/**
 * Evaluations keyed by position, so transpositions, repeated openings and a resumed review are free.
 * A stored entry answers any request that is no deeper and no wider than the search that made it.
 */
export class EvalCache {
  private readonly memory = new Map<string, Stored>();
  hits = 0;

  constructor(private readonly db: Db | null, private readonly engine: string) {}

  private keys(fen: string): [narrow: string, wide: string] {
    const key = `${this.engine}|${positionKey(fen)}`;
    return [key, `${key}|wide`];
  }

  /** Loads entries for these positions into memory in one transaction. */
  async warm(fens: string[]): Promise<void> {
    if (!this.db) return;
    const keys = [...new Set(fens.flatMap((f) => this.keys(f)))].filter((k) => !this.memory.has(k));
    const found = await this.db.getMany<Stored>('evals', keys);
    found.forEach((s, i) => s && this.memory.set(keys[i], s));
  }

  peek(fen: string, depth: number, multipv: number): PositionEval | null {
    const s = this.keys(fen).map((k) => this.memory.get(k)).find((x) => x !== undefined && x.asked >= depth && x.multipv >= multipv);
    if (!s) return null;
    this.hits++;
    return { fen, ...s };
  }

  /** The deepest evaluation known, for showing something at once while a new search runs. */
  best(fen: string): PositionEval | null {
    const [a, b] = this.keys(fen).map((k) => this.memory.get(k));
    const s = a && b ? (b.depth > a.depth ? b : a) : (a ?? b);
    return s ? { fen, ...s } : null;
  }

  /** Forgets every evaluation, here and in storage. */
  async clear(): Promise<void> {
    this.memory.clear();
    await this.db?.clear('evals');
  }

  async put(e: PositionEval): Promise<void> {
    const [narrow, wide] = this.keys(e.fen);
    const key = e.multipv >= WIDE_FROM ? wide : narrow;
    const old = this.memory.get(key);
    // Never replace a deeper result with a shallower one.
    if (old && (old.asked > e.asked || (old.asked === e.asked && old.multipv >= e.multipv))) return;
    const { fen: _fen, ...stored } = e;
    this.memory.set(key, stored);
    await this.db?.put('evals', key, stored);
  }
}
