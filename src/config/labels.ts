/** The twelve move labels: identity, usual colour, wording and annotation symbols. */
export type LabelId =
  | 'book' | 'forced' | 'brilliant' | 'great' | 'miss' | 'tricky'
  | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface LabelMeta {
  id: LabelId;
  name: string;
  /** Annotation symbol shown in text. Empty when the label has none. */
  symbol: string;
  /** Numeric annotation glyph for PGN export. */
  nag?: number;
  color: string;
  /** Reads as "Nf3 is ..." */
  phrase: string;
  /** One line for tooltips and the legend. */
  hint: string;
}

export const LABELS: Record<LabelId, LabelMeta> = {
  brilliant: { id: 'brilliant', name: 'Brilliant', symbol: '!!', nag: 3, color: '#26c2a3', phrase: 'is brilliant', hint: 'A sound sacrifice that was the best, or nearly the best, move' },
  great: { id: 'great', name: 'Great', symbol: '!', nag: 1, color: '#749bbf', phrase: 'is a great move', hint: 'The only good move, or one that changed the outcome' },
  best: { id: 'best', name: 'Best', symbol: '', color: '#81b64c', phrase: 'is best', hint: "The engine's first choice, or a move just as good" },
  excellent: { id: 'excellent', name: 'Excellent', symbol: '', color: '#81b64c', phrase: 'is excellent', hint: 'As good as the best move for practical purposes' },
  good: { id: 'good', name: 'Good', symbol: '', color: '#95b776', phrase: 'is good', hint: 'A small step down from the best move' },
  book: { id: 'book', name: 'Book', symbol: '', color: '#d5a47d', phrase: 'is a book move', hint: 'A known opening position' },
  forced: { id: 'forced', name: 'Forced', symbol: '□', nag: 7, color: '#96af8b', phrase: 'was forced', hint: 'The only legal move' },
  tricky: { id: 'tricky', name: 'Tricky', symbol: '!?', nag: 5, color: '#7b67f1', phrase: 'is tricky', hint: 'Not quite best, but it sets a trap that is easy to fall into' },
  inaccuracy: { id: 'inaccuracy', name: 'Inaccuracy', symbol: '?!', nag: 6, color: '#f7c631', phrase: 'is an inaccuracy', hint: 'Gives up a little' },
  miss: { id: 'miss', name: 'Miss', symbol: '', color: '#ff7769', phrase: 'is a miss', hint: "Let the opponent's error, a win or a mate slip away" },
  mistake: { id: 'mistake', name: 'Mistake', symbol: '?', nag: 2, color: '#ffa459', phrase: 'is a mistake', hint: 'Gives up a real share of the point' },
  blunder: { id: 'blunder', name: 'Blunder', symbol: '??', nag: 4, color: '#fa412d', phrase: 'is a blunder', hint: 'Changes the likely result of the game' },
};

/** Display order in tables, best to worst. */
export const LABEL_ORDER: readonly LabelId[] = [
  'brilliant', 'great', 'tricky', 'book', 'best', 'excellent', 'good', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder',
];

/** Labels that mark an error worth retrying. */
export const ERROR_LABELS: ReadonlySet<LabelId> = new Set(['inaccuracy', 'miss', 'mistake', 'blunder']);
export const SERIOUS_ERRORS: ReadonlySet<LabelId> = new Set(['miss', 'mistake', 'blunder']);
