import { positionKey } from '../chess/position';

export interface BookData {
  /** "ECO|Name" */
  names: string[];
  /** Position key to index in `names`, or -1 for a position on a known line without its own name. */
  positions: Record<string, number>;
}

export interface OpeningName {
  eco: string;
  name: string;
}

export interface BookEntry {
  opening: OpeningName | null;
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
    return { opening: id < 0 ? null : this.names[id] };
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

  get size(): number {
    return this.positions.size;
  }
}
