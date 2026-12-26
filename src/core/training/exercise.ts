/** Builds exercises out of reviewed games. */
import { kFor } from '../review/expected';
import type { GameReview } from '../review/types';
import type { GameRecord } from '../types';
import type { Exercise } from './solver';

const squares = (uci: string | undefined) => (uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null);

/** The position before an error: find something better than the move played. */
export function mistakeExercise(game: GameRecord, review: GameReview, index: number): Exercise {
  const m = review.moves[index];
  const e = review.positions[index];
  return {
    id: `${game.id}:${index}`, kind: 'mistake', fen: e.fen, side: m.color, lastMove: squares(game.moves[index - 1]?.uci), lines: e.lines, avoid: m.uci,
    known: [{ uci: m.uci, loss: m.loss, reply: review.positions[index + 1].lines[0]?.pv ?? [] }],
    k: kFor(m.color === 'w' ? game.white.rating : game.black.rating),
  };
}

/** The position after a Tricky move, seen by the opponent: answer without falling for it. */
export function trapExercise(game: GameRecord, review: GameReview, index: number): Exercise {
  const m = review.moves[index];
  const e = review.positions[index + 1];
  const side = m.color === 'w' ? 'b' : 'w';
  return {
    id: `${game.id}:${index}:trap`, kind: 'trap', fen: e.fen, side, lastMove: squares(m.uci), lines: e.lines, avoid: m.trap?.replies[0]?.uci ?? null,
    known: m.trap?.replies.map((r) => ({ uci: r.uci, loss: r.loss, reply: r.line.slice(1) })),
    k: kFor(side === 'w' ? game.white.rating : game.black.rating),
  };
}
