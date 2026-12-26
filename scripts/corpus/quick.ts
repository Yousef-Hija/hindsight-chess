/** Accuracy from evaluations alone, by the same code as a review but without its deeper second look. */
import { classify, moveFacts, staticFacts, type GameFacts, type MoveFacts } from '@/core/review/classify';
import { gameAccuracy } from '@/core/review/scores';
import type { PositionEval } from '@/core/review/types';
import type { ColorChar, GameRecord } from '@/core/types';
import { nodeBook } from '../lib/node-data';

const book = nodeBook();

export function quickSides(game: GameRecord, positions: readonly PositionEval[]): Record<ColorChar, { accuracy: number; judged: number }> {
  const fens = positions.map((p) => p.fen);
  const facts: GameFacts = {
    fens, moves: game.moves, positions, theory: fens.map((f) => book.lookup(f)?.theory ?? false), openings: fens.map(() => null),
    ratings: { w: game.white.rating, b: game.black.rating },
  };
  const moves: MoveFacts[] = game.moves.map((_, i) => moveFacts(facts, i, staticFacts(facts, i)));
  const side = (color: ColorChar) => {
    const mine = moves.filter((m) => m.color === color).map((m) => ({ label: classify(m).label, accuracy: m.accuracy })).filter((m) => m.label !== 'forced');
    return { accuracy: gameAccuracy(mine.map((m) => (m.label === 'book' ? 100 : m.accuracy))), judged: mine.filter((m) => m.label !== 'book').length };
  };
  return { w: side('w'), b: side('b') };
}
