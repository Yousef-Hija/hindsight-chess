/** Deals out phrases in a shuffled order and only repeats one when all have been used. The same seed deals the same way. */
export class Phrases {
  private state: number;
  private readonly decks = new Map<string, string[]>();

  constructor(seed: string) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    this.state = h >>> 0 || 1;
  }

  next(): number {
    // mulberry32
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private deck(key: string, options: readonly string[]): string[] {
    let deck = this.decks.get(key);
    if (!deck?.length) {
      deck = [...options];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      this.decks.set(key, deck);
    }
    return deck;
  }

  pick(key: string, options: readonly string[]): string {
    return this.deck(key, options).pop()!;
  }

  /** What `pick` will deal next. */
  peek(key: string, options: readonly string[]): string {
    return this.deck(key, options).at(-1)!;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}
