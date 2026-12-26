/** Lists dumped games by the special labels they contain. */
import { readFileSync } from 'node:fs';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
for (const n of ['a', 'b']) for (const { game, review } of JSON.parse(readFileSync(new URL(`../../.corpus/dump-${n}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview }[]) {
  const of = (l: string) => review.moves.filter((m) => m.label === l).map((m) => `${moveName(review, m.index)}${m.trap ? (m.trap.sprung ? '(sprung)' : '(seen)') : ''}`);
  if (of('tricky').length || of('brilliant').length) console.log(n, game.id, game.white.rating, game.black.rating, game.moves.length, game.result, 'B', of('brilliant').join(','), 'G', of('great').join(','), 'T', of('tricky').join(','), 'miss', of('miss').length, 'bl', of('blunder').length);
}
