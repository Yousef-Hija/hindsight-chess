/** Prints a coach's comments on a dumped game, or checks all games and coaches for broken sentences. */
import { readFileSync } from 'node:fs';
import { coachScript } from '@/core/coach/comment';
import { plainText } from '@/core/coach/say';
import { gameStory } from '@/core/coach/story';
import { COACH_ORDER, type CoachId } from '@/core/coach/voices';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';

const all = JSON.parse(readFileSync(new URL('../../.corpus/dump-a.json', import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview }[];
const [which, coach] = [process.argv[2] ?? 'check', (process.argv[3] ?? 'marlow') as CoachId];
if (which === 'check') {
  const bad = /undefined|null|NaN|\{|\}|\s{2}|[^\d.]\.\.(?!\.)|\bit it\b|\bthe the\b| ,|\[\[\]\]|[^.!?]$/;
  const started = Date.now();
  let n = 0;
  for (const { game, review } of all) for (const c of COACH_ORDER) coachScript(game, review, c).forEach((text, ply) => {
    n++;
    if (bad.test(plainText(text)) || text.length > 420) console.log(`${game.id} ${ply} ${c}: ${text}`);
  });
  for (const { game, review } of all) for (const c of COACH_ORDER) for (const side of ['w', 'b'] as const) {
    const s = gameStory({ ...game, userColor: side }, review, c);
    const texts = [s.intro, s.workIntro, ...s.parts.map((p) => p.text), ...s.work.map((w) => w.text)];
    if (s.work.length !== 3 || new Set(s.work.map((w) => w.id)).size !== 3) console.log(`${game.id} ${s.work.length} things to work on`);
    for (const t of texts) if (bad.test(plainText(t))) console.log(`${game.id} story ${c}: ${t}`);
  }
  console.log(`${n} comments and ${all.length * 8} stories in ${Date.now() - started} ms`);
} else if (coach && process.argv[4] === 'story') {
  const { game, review } = all[Number(which)];
  for (const side of ['w', 'b'] as const) {
    const s = gameStory({ ...game, userColor: side }, review, coach);
    console.log(`\n${game.id} for ${side}: ${s.intro}`);
    for (const p of s.parts) console.log(`  ${p.title}: ${plainText(p.text)}`);
    console.log(`  ${s.workIntro}`);
    for (const w of s.work) console.log(`   - ${w.title}: ${plainText(w.text)} [${w.plies.map((p) => moveName(review, p - 1)).join(', ')}]`);
  }
} else {
  const { game, review } = all[Number(which)];
  coachScript(game, review, coach).forEach((text, ply) => console.log(ply ? `${moveName(review, ply - 1)} (${review.moves[ply - 1].label}): ${plainText(text)}` : plainText(text)));
}
