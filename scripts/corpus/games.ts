/**
 * Real rated games for tuning and audits: 20,058 Lichess games published with TidyTuesday.
 * Downloaded once into .corpus/ (not part of the app).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { parseTimeControl } from '../../src/core/pgn/time';
import type { GameRecord, GameResult } from '../../src/core/types';
import { START_FEN } from '../../src/core/chess/position';

const URL_ = 'https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2024/2024-10-01/chess.csv';
export const CACHE_DIR = new URL('../../.corpus/', import.meta.url);

export interface CorpusGame {
  id: string;
  white: number;
  black: number;
  sans: string[];
  result: GameResult;
  end: string;
  eco: string;
  opening: string;
  time: string;
}

export async function loadCorpus(): Promise<CorpusGame[]> {
  const file = new URL('lichess-games.csv', CACHE_DIR);
  if (!existsSync(file)) {
    mkdirSync(CACHE_DIR, { recursive: true });
    const res = await fetch(URL_);
    if (!res.ok) throw new Error(`Corpus download failed: ${res.status}`);
    writeFileSync(file, await res.text());
  }
  const [head, ...rows] = readFileSync(file, 'utf8').trim().split('\n');
  const col = Object.fromEntries(head.split(',').map((h, i) => [h, i]));
  const seen = new Set<string>();
  return rows
    .map((r) => (r.includes('"') ? r.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '')) : r.split(',')))
    .filter((c) => {
      const fresh = c[col.rated] === 'TRUE' && !seen.has(c[col.game_id]);
      seen.add(c[col.game_id]);
      return fresh;
    })
    .map((c) => ({
      id: c[col.game_id], white: Number(c[col.white_rating]), black: Number(c[col.black_rating]), sans: c[col.moves].split(' '),
      result: (c[col.winner] === 'white' ? '1-0' : c[col.winner] === 'black' ? '0-1' : '1/2-1/2') as GameResult,
      end: c[col.victory_status], eco: c[col.opening_eco], opening: c[col.opening_name], time: c[col.time_increment],
    }));
}

/** A fixed pseudo-random sample, so runs are comparable. */
export function sample<T>(list: T[], n: number, seed = 1): T[] {
  let s = seed;
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const pool = [...list];
  for (let i = 0; i < Math.min(n, pool.length); i++) {
    const j = i + Math.floor(next() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}

export function toGameRecord(g: CorpusGame): GameRecord {
  const chess = new Chess();
  const moves = g.sans.map((san) => {
    const m = chess.move(san);
    return { san: m.san, uci: m.from + m.to + (m.promotion ?? '') };
  });
  const [min, inc] = g.time.split('+').map(Number);
  return {
    id: g.id, source: 'lichess', url: `https://lichess.org/${g.id}`, headers: {}, white: { name: 'White', rating: g.white }, black: { name: 'Black', rating: g.black },
    result: g.result, date: null, playedAt: 0, importedAt: 0, timeControl: parseTimeControl(`${min * 60}+${inc}`), eco: g.eco, opening: g.opening,
    initialFen: START_FEN, moves, userColor: null, review: { state: 'none' },
  };
}
