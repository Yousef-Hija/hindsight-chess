import type { Score } from '../review/types';
import type { ColorChar } from '../types';

export interface UciInfo {
  depth: number;
  multipv: number;
  score: Score;
  /** Set on fail-high and fail-low lines, whose score is only a bound. */
  bound: boolean;
  nodes: number;
  nps: number;
  pv: string[];
}

/** Turns an engine score (side to move) into a score from White's side. */
export function whiteScore(kind: 'cp' | 'mate', value: number, turn: ColorChar): Score {
  const flip = turn === 'w' ? 1 : -1;
  // "mate 0" means the side to move is checkmated.
  if (kind === 'mate') return value === 0 ? { final: turn === 'w' ? 0 : 1 } : { mate: value * flip };
  return { cp: value * flip || 0 };
}

/** Parses an "info ... pv ..." line. Returns null for lines without a scored variation. */
export function parseInfo(line: string, turn: ColorChar): UciInfo | null {
  if (!line.startsWith('info ')) return null;
  const words = line.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let nodes = 0;
  let nps = 0;
  let score: Score | null = null;
  let bound = false;
  let pv: string[] = [];
  for (let i = 1; i < words.length; i++) {
    switch (words[i]) {
      case 'depth': depth = Number(words[++i]); break;
      case 'multipv': multipv = Number(words[++i]); break;
      case 'nodes': nodes = Number(words[++i]); break;
      case 'nps': nps = Number(words[++i]); break;
      case 'score': {
        const kind = words[++i];
        const value = Number(words[++i]);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) score = whiteScore(kind, value, turn);
        break;
      }
      case 'lowerbound':
      case 'upperbound': bound = true; break;
      case 'string': return null;
      case 'pv': pv = words.slice(i + 1).filter(Boolean); i = words.length; break;
    }
  }
  return score && pv.length ? { depth, multipv, score, bound, nodes, nps, pv } : null;
}

// ---- score helpers ------------------------------------------------------------------------

/** Text for chips and lists: "+1.24", "-0.30", "M4", "-M2", "1-0". */
export function formatScore(s: Score): string {
  if (s.final !== undefined) return s.final === 1 ? '1-0' : s.final === 0 ? '0-1' : '½-½';
  if (s.mate !== undefined) return s.mate > 0 ? `M${s.mate}` : `-M${-s.mate}`;
  const v = (s.cp ?? 0) / 100;
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(2)}`;
}

/** A single sortable number from the given side: mates rank above any centipawn score, faster mates higher. */
export function scoreValue(s: Score, side: ColorChar): number {
  const flip = side === 'w' ? 1 : -1;
  if (s.final !== undefined) return (s.final - 0.5) * 2 * 100_000 * flip;
  if (s.mate !== undefined) return (Math.sign(s.mate) * 100_000 - s.mate * 10) * flip;
  return (s.cp ?? 0) * flip;
}

/** Mate distance for `side` (positive when that side mates), or null. */
export function mateFor(s: Score, side: ColorChar): number | null {
  if (s.mate === undefined) return null;
  return side === 'w' ? s.mate : -s.mate;
}
