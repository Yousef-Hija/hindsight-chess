import { positionKey } from '../chess/position';

export interface BookData {
  /** "ECO|Name" */
  names: string[];
  /**
   * Position key to index in `names`, or -1 for a position on a known line without its own name. A name that is only
   * reached through a move too bad to be theory is stored as -2 - index.
   */
  positions: Record<string, number>;
}

export interface OpeningName {
  eco: string;
  name: string;
}

export interface BookEntry {
  opening: OpeningName | null;
  /** False for openings with a name that no good move leads to: they are recognised, but not book moves. */
  theory: boolean;
}

export class OpeningBook {
  private readonly names: OpeningName[];
  private readonly positions: Map<string, number>;

  constructor(data: BookData) {
    this.names = data.names.map((n) => {
      const cut = n.indexOf('|');
      return { eco: n.slice(0, cut), name: n.slice(cut + 1) };
    });
    this.positions = new Map(Object.entries(data.positions));
  }

  /** The entry for a position, or null when it is not on any known line. */
  lookup(fen: string): BookEntry | null {
    return this.byKey(positionKey(fen));
  }

  /** The same for a position key that was worked out before. */
  byKey(key: string): BookEntry | null {
    const id = this.positions.get(key);
    if (id === undefined) return null;
    if (id <= -2) return { opening: this.names[-2 - id], theory: false };
    return { opening: id < 0 ? null : this.names[id], theory: true };
  }

  /** The most specific name reached by a sequence of positions, with the ply it was reached at. */
  identify(fens: string[]): (OpeningName & { ply: number }) | null {
    let found: (OpeningName & { ply: number }) | null = null;
    fens.forEach((fen, ply) => {
      const entry = this.lookup(fen);
      if (entry?.opening) found = { ...entry.opening, ply };
    });
    return found;
  }

  /** The first position with exactly this name, as "pieces turn castling en-passant", or null. */
  positionOf(name: string): string | null {
    // Several move orders may share a name. The one with most men at home comes first in a game.
    const atHome = (key: string): number => key.split(' ')[0].split('/').filter((_, rank) => rank < 2 || rank > 5).join('').replace(/\d/g, '').length;
    let found: string | null = null;
    for (const [key, id] of this.positions) {
      const i = id <= -2 ? -2 - id : id;
      if (i >= 0 && this.names[i].name === name && (!found || atHome(key) > atHome(found))) found = key;
    }
    return found;
  }

  get size(): number {
    return this.positions.size;
  }
}
