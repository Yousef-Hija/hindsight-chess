/** Rebuilds the reasoning behind stored labels. Reviews keep what the engine found, not how it was judged. */
import { RULES_VERSION } from '@/config/classification';
import type { OpeningBook } from '../openings/book';
import type { GameRecord } from '../types';
import { classify, moveFacts, staticFacts, type GameFacts, type MoveFacts } from './classify';
import { isDefensive, keyMoments, sidesOf } from './scores';
import { isThreat } from './threat';
import type { GameReview, TraceEntry } from './types';

function gameFacts(game: GameRecord, review: GameReview, book: OpeningBook | null): GameFacts {
  const fens = review.positions.map((p) => p.fen);
  return {
    fens, moves: game.moves, positions: review.positions,
    theory: fens.map((f, i) => (book ? (book.lookup(f)?.theory ?? false) : i > 0 && review.moves[i - 1].label === 'book')),
    openings: fens.map((f) => { const o = book?.lookup(f)?.opening; return o ? `${o.eco} ${o.name}` : null; }),
    ratings: { w: game.white.rating, b: game.black.rating },
  };
}

function factsAt(g: GameFacts, review: GameReview, i: number, previous: MoveFacts | null): MoveFacts {
  // A threat is kept with the move that answers it, so nothing is known about the last move of a game.
  return moveFacts(g, i, staticFacts(g, i), { previous, trap: review.moves[i].trap, threat: review.moves[i + 1]?.threat ?? null });
}

export interface Explanation {
  facts: MoveFacts;
  trace: TraceEntry[];
}

/** Every check behind one move's label, for the debug panel. */
export function explainMove(game: GameRecord, review: GameReview, index: number, book: OpeningBook | null = null): Explanation {
  const g = gameFacts(game, review, book);
  const facts = factsAt(g, review, index, index > 0 ? factsAt(g, review, index - 1, null) : null);
  return { facts, trace: classify(facts).trace };
}

/** Applies the current rules to a review made with older ones. Needs no engine. Without the opening book, book moves stay as they were. */
export function relabel(game: GameRecord, review: GameReview, book: OpeningBook | null = null): GameReview {
  const g = gameFacts(game, review, book);
  let previous: MoveFacts | null = null;
  const moves = review.moves.map((m, i) => {
    const facts: MoveFacts = factsAt(g, review, i, previous);
    previous = facts;
    const { label } = classify(facts);
    const quiet = label === 'book' || label === 'forced';
    const { sacrifice: old, threat, ...rest } = m;
    const threatened = threat !== undefined && isThreat(review.positions[i].fen, threat.pv, threat.score);
    const offer = facts.sacrifice && { ...facts.sacrifice, ...(old?.line && old.accept === facts.sacrifice.accept ? { line: old.line } : {}) };
    return {
      ...rest, ...(offer ? { sacrifice: offer } : {}), ...(threatened ? { threat } : {}), defensive: !facts.theory && isDefensive(facts.before, threatened),
      label, loss: quiet ? 0 : facts.loss, accuracy: quiet ? 100 : facts.accuracy,
    };
  });
  return {
    ...review, rules: RULES_VERSION, moves, moments: keyMoments(moves), sides: sidesOf(game, moves),
  };
}
