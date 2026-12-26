/** Rebuilds the reasoning behind stored labels. Reviews keep what the engine found, not how it was judged. */
import { RULES_VERSION } from '@/config/classification';
import type { OpeningBook } from '../openings/book';
import type { GameRecord } from '../types';
import { classify, moveFacts, staticFacts, type GameFacts, type MoveFacts } from './classify';
import { moveAccuracy } from './expected';
import { isDefensive, keyMoments, sidesOf } from './scores';
import { isThreat } from './threat';
import type { GameReview, TraceEntry } from './types';

function gameFacts(game: GameRecord, review: GameReview, book: OpeningBook | null): GameFacts {
  const fens = review.positions.map((p) => p.fen);
  return {
    fens, moves: game.moves, positions: review.positions,
    theory: fens.map((f, i) => (book ? book.lookup(f) !== null : i > 0 && review.moves[i - 1].label === 'book')),
    openings: fens.map((f) => { const o = book?.lookup(f)?.opening; return o ? `${o.eco} ${o.name}` : null; }),
    ratings: { w: game.white.rating, b: game.black.rating },
  };
}

function factsAt(g: GameFacts, review: GameReview, i: number, previous: MoveFacts | null): MoveFacts {
  const { likelihood, glance, trap } = review.moves[i];
  return moveFacts(g, i, staticFacts(g, i), { previous, likelihood, glance, trap });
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

/** Applies the current rules to a review made with older ones. Needs no engine. */
export function relabel(game: GameRecord, review: GameReview): GameReview {
  const g = gameFacts(game, review, null);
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
      label, loss: quiet ? 0 : facts.loss, accuracy: quiet ? 100 : moveAccuracy(facts.loss),
    };
  });
  return {
    ...review, rules: RULES_VERSION, moves, moments: keyMoments(moves), sides: sidesOf(game, moves, review.positions),
  };
}
