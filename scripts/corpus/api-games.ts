/** Games from Chess.com's public API that were reviewed there, with every position evaluated. */
import { readFileSync } from 'node:fs';
import { ENGINE } from '@/config/engine';
import { gameFens } from '@/core/chess/replay';
import { EvalCache } from '@/core/engine/cache';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { evaluateAll } from '@/core/review/analyze';
import type { PositionEval } from '@/core/review/types';
import type { ColorChar, GameRecord } from '@/core/types';
import { nodePool } from '../lib/node-engine';
import { DiskDb } from './disk-db';
import { CACHE_DIR } from './games';

interface ApiGame {
  url: string;
  pgn: string;
  rules: string;
  accuracies?: { white: number; black: number };
}
export interface JudgedGame {
  record: GameRecord;
  positions: PositionEval[];
  /** What Chess.com says. */
  accuracy: Record<ColorChar, number>;
}

export interface Options {
  depth: number;
  engines: number;
  /** Stop starting new games after this long. */
  minutes: number;
  /** Another engine than the app's. */
  engine?: string;
  /** Length of the games to use, in half-moves. */
  from: number;
  to: number;
}

/** Reads the options that are given as name=value, with what to take for the others. */
export function options(args: readonly string[], otherwise: Partial<Options>): Options {
  const given = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')).map(([k, v]) => [k, k === 'engine' ? v : Number(v)]));
  return { depth: 14, engines: 4, minutes: 30, from: 0, to: Infinity, ...otherwise, ...given };
}

/** Evaluates the games in these files. What the engine finds is kept, so it can be stopped and run again. */
export async function judgedGames(files: readonly string[], { depth, engines, minutes, engine, from, to }: Options): Promise<JudgedGame[]> {
  const found = files.flatMap((f) => {
    const data = JSON.parse(readFileSync(f, 'utf8')) as ApiGame[] | { games: ApiGame[] };
    return Array.isArray(data) ? data : data.games;
  });
  const games = [...new Map(found.filter((g) => g.accuracies && (g.rules ?? 'chess') === 'chess').map((g) => [g.url, g])).values()];
  const pool = nodePool(engines, 32, engine);
  const cache = new EvalCache(new DiskDb(new URL(`evals-accuracy-${engine ? 'native-' : ''}${depth}.jsonl`, CACHE_DIR)), ENGINE.id);
  const judged: JudgedGame[] = [];
  const until = Date.now() + minutes * 60_000;
  let next = 0;
  await Promise.all(Array.from({ length: engines }, async () => {
    while (next < games.length && Date.now() < until) {
      const g = games[next++];
      const record = toRecord(parsePgn(g.pgn)[0], 'chesscom', { url: g.url });
      if (record.moves.length < from || record.moves.length > to) continue;
      const positions = await evaluateAll(gameFens(record).map((fen) => ({ fen, depth, multipv: 1, capMs: 20_000 })), { pool, cache });
      judged.push({ record, positions, accuracy: { w: g.accuracies!.white, b: g.accuracies!.black } });
    }
  }));
  pool.dispose();
  return judged;
}
