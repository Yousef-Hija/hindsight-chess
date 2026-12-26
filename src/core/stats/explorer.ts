/** The opening explorer: what happened in your games from any position, whatever the move order. */
import type { LabelId } from '@/config/labels';
import { applyMove, parseFen, positionKey, toFen, uciToMove } from '../chess/position';
import { outcomeFor } from '../import/online';
import type { OpeningBook, OpeningName } from '../openings/book';
import type { ColorChar, GameRecord } from '../types';
import { EARLY_PLIES, earlyLabel } from './digest';

export type Outcome = 'win' | 'draw' | 'loss' | 'unknown';

const cache = new WeakMap<GameRecord['moves'], string[]>();

/** Position keys for the first moves of a game, worked out once. */
export function gameKeys(game: Pick<GameRecord, 'initialFen' | 'moves'>): string[] {
  let keys = cache.get(game.moves);
  if (!keys) {
    let pos = parseFen(game.initialFen);
    keys = [positionKey(game.initialFen)];
    for (const m of game.moves.slice(0, EARLY_PLIES)) {
      pos = applyMove(pos, uciToMove(m.uci));
      keys.push(positionKey(toFen(pos)));
    }
    cache.set(game.moves, keys);
  }
  return keys;
}

export const hasKeys = (game: GameRecord): boolean => cache.has(game.moves);

export interface Tally {
  games: number;
  win: number;
  draw: number;
  loss: number;
}

export interface ExplorerMove extends Tally {
  uci: string;
  san: string;
  /** Label of this move in the most recently played game with a review. */
  label: LabelId | null;
}

export interface ExplorerView extends Tally {
  moves: ExplorerMove[];
  /** Games that reached the position, newest first, with the ply they reached it at. */
  found: { game: GameRecord; ply: number; outcome: Outcome }[];
}

const empty = (): Tally => ({ games: 0, win: 0, draw: 0, loss: 0 });
function count(t: Tally, o: Outcome): void {
  t.games++;
  if (o !== 'unknown') t[o]++;
}

/** Results are counted for the reader's side, or for White when that isn't known. */
export function explore(games: readonly GameRecord[], fen: string): ExplorerView {
  const key = positionKey(fen);
  const total = empty();
  const moves = new Map<string, ExplorerMove & { at: number }>();
  const found: ExplorerView['found'] = [];
  for (const game of games) {
    const ply = gameKeys(game).indexOf(key);
    if (ply < 0) continue;
    const outcome = outcomeFor(game, game.userColor ?? 'w');
    count(total, outcome);
    found.push({ game, ply, outcome });
    const next = game.moves[ply];
    if (!next || ply >= EARLY_PLIES) continue;
    let m = moves.get(next.uci);
    if (!m) moves.set(next.uci, (m = { uci: next.uci, san: next.san, label: null, at: -1, ...empty() }));
    count(m, outcome);
    const label = game.review.state === 'done' ? earlyLabel(game.review.digest, ply) : null;
    if (label && game.playedAt >= m.at) {
      m.label = label;
      m.at = game.playedAt;
    }
  }
  return {
    ...total,
    moves: [...moves.values()].map(({ at: _, ...m }) => m).sort((a, b) => b.games - a.games || a.san.localeCompare(b.san)),
    found: found.sort((a, b) => b.game.playedAt - a.game.playedAt),
  };
}

/** Points per game as a share, or null when no result is known. */
export const scoreOf = (t: Tally): number | null => {
  const n = t.win + t.draw + t.loss;
  return n ? (t.win + t.draw / 2) / n : null;
};

/** "Sicilian Defense" for "Sicilian Defense: Najdorf Variation". */
export const familyOf = (name: string): string => name.split(':')[0].trim();

/** The most specific opening a game reached, by position. */
export function openingOf(game: GameRecord, book: OpeningBook): (OpeningName & { ply: number }) | null {
  let found: (OpeningName & { ply: number }) | null = null;
  gameKeys(game).forEach((key, ply) => {
    const o = book.byKey(key)?.opening;
    if (o) found = { ...o, ply };
  });
  return found;
}

/** The moves of a game up to where its opening family first gets its name. */
export function familyLine(game: GameRecord, book: OpeningBook, family: string): string[] {
  const ply = gameKeys(game).findIndex((k) => { const o = book.byKey(k)?.opening; return Boolean(o && familyOf(o.name) === family); });
  return ply < 0 ? [] : game.moves.slice(0, ply).map((m) => m.uci);
}

export const sideToShow = (games: readonly GameRecord[]): ColorChar => (games.filter((g) => g.userColor === 'b').length > games.filter((g) => g.userColor === 'w').length ? 'b' : 'w');
