/** Errors in the first few moves, where a wrong label would be easiest to notice. */
import { readFileSync } from 'node:fs';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
const upTo = Number(process.argv[3] ?? 10);
for (const { game, review } of JSON.parse(readFileSync(new URL(`../../.corpus/dump-${process.argv[2] ?? 'a'}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview }[])
  for (const m of review.moves.slice(0, upTo)) if (['inaccuracy', 'mistake', 'blunder', 'miss'].includes(m.label))
    console.log(`${game.id} ${game.white.rating}v${game.black.rating} ${game.moves.slice(0, m.index).map((x) => x.san).join(' ')} | ${moveName(review, m.index)} ${m.label} L=${m.loss.toFixed(3)} E ${m.before.toFixed(2)}>${m.after.toFixed(2)} best ${m.bestSan} score ${JSON.stringify(m.score)} was ${JSON.stringify(review.positions[m.index].score ?? review.positions[m.index].lines?.[0]?.score)}`);
