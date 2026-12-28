/** Recognises a game that came in before. The same game from another export can carry other links, dates and clocks. */
import type { GameRecord } from '../types';
import { startOf } from './parse';

const DAY = 86_400_000;

const contentOf = (g: GameRecord): string => [g.white.name, g.black.name, g.initialFen, ...g.moves.map((m) => m.uci)].join(' ').toLowerCase();

/** Without exact times the day decides, give or take a time zone. */
function sameStart(a: GameRecord, b: GameRecord): boolean {
  const [x, y] = [startOf(a.headers), startOf(b.headers)];
  if (!x || !y) return true;
  return x.exact && y.exact ? x.at === y.at : Math.abs(x.at - y.at) <= 1.5 * DAY;
}

/** How well an export knows its game: the exact start counts most, then the clocks. */
export const detail = (g: GameRecord): number => (startOf(g.headers)?.exact ? 2 : 0) + (g.moves.some((m) => m.clock !== undefined) ? 1 : 0);

/** A game that comes in again keeps its place, its side and its review. The better informed copy supplies the rest. */
const merge = (old: GameRecord, again: GameRecord): GameRecord => ({
  ...(detail(again) >= detail(old) ? again : old),
  id: old.id,
  source: old.source,
  importedAt: old.importedAt,
  userColor: old.userColor ?? again.userColor,
  review: old.review,
  // A review has already looked the opening up.
  ...(old.review.state === 'none' ? {} : { eco: old.eco, opening: old.opening }),
});

export class Shelf {
  private readonly byId = new Map<string, GameRecord>();
  private readonly byContent = new Map<string, string[]>();

  constructor(games: readonly GameRecord[] = []) {
    for (const g of games) this.put(g);
  }

  get games(): GameRecord[] {
    return [...this.byId.values()];
  }

  /** The copy that is already here. */
  find(g: GameRecord): GameRecord | undefined {
    return this.byId.get(g.id) ?? this.byContent.get(contentOf(g))?.map((id) => this.byId.get(id)!).find((x) => sameStart(x, g));
  }

  /** Puts a game in, or into the copy that is already here, and returns what the shelf now holds. */
  add(g: GameRecord): GameRecord {
    const old = this.find(g);
    return this.put(old ? merge(old, g) : g);
  }

  private put(g: GameRecord): GameRecord {
    if (!this.byId.has(g.id)) {
      const content = contentOf(g);
      this.byContent.set(content, [...(this.byContent.get(content) ?? []), g.id]);
    }
    this.byId.set(g.id, g);
    return g;
  }
}
