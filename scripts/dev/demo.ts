/** Writes a demo library for looking at training and insights: 70 reviewed real games, given to one player. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { GameReview } from '@/core/review/types';
import { parseTimeControl } from '@/core/pgn/time';
import type { GameRecord } from '@/core/types';
import { CACHE_DIR } from '../corpus/games';

const items = ['dump-a', 'dump-b'].flatMap((n) => JSON.parse(readFileSync(new URL(`${n}.json`, CACHE_DIR), 'utf8')) as { game: GameRecord; review: GameReview }[]);
const RIVALS = ['Tomas', 'Ines', 'knightowl', 'Priya', 'marcel_b', 'Juno', 'rook-lift', 'Anders', 'Sofia', 'pawnstar', 'Kei', 'Lena'];
const TIMES = ['180+0', '300+0', '600+0', '60+0', '900+10', '600+5'];
const now = Date.now();
const out = items.map(({ game, review }, i) => {
  // The side whose rating is nearer to a club player's, so the numbers hang together.
  const me = Math.abs((game.white.rating ?? 0) - 1500) <= Math.abs((game.black.rating ?? 0) - 1500) ? 'w' : 'b';
  const names = [{ name: 'you', rating: 0 }, { name: RIVALS[(i * 5) % RIVALS.length], rating: 0 }];
  const playedAt = now - Math.round((170 - i * 2.4 - ((i * 37) % 11) / 4) * 86_400_000);
  const white = { ...(me === 'w' ? names[0] : names[1]), rating: game.white.rating };
  const black = { ...(me === 'b' ? names[0] : names[1]), rating: game.black.rating };
  return {
    game: { ...game, white, black, userColor: me, playedAt, importedAt: now, date: new Date(playedAt).toISOString().slice(0, 10), timeControl: parseTimeControl(TIMES[(i * 7) % TIMES.length]), review: { state: 'done', preset: 'fast', at: now, white: review.sides.w.accuracy, black: review.sides.b.accuracy } } as GameRecord,
    review,
  };
});
mkdirSync(new URL('demo/', CACHE_DIR), { recursive: true });
writeFileSync(new URL('demo/library.json', CACHE_DIR), JSON.stringify(out));
console.log(out.length, 'games');
