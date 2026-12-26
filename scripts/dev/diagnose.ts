/** Prints what the coach makes of every error in the dumped reviews, for checking by hand. */
import { readFileSync } from 'node:fs';
import { ERROR_LABELS } from '@/config/labels';
import { lineText, playUcis } from '@/core/chess/replay';
import { diagnose } from '@/core/coach/ideas';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';

const [from, to] = (process.argv[2] ?? '0-3').split('-').map(Number);
const all = JSON.parse(readFileSync(new URL('../../.corpus/dump-a.json', import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview }[];
const themes: Record<string, number> = {};
all.forEach(({ review }, g) => {
  for (const m of review.moves) {
    if (!ERROR_LABELS.has(m.label)) continue;
    const d = diagnose(review, m.index);
    const key = `${d.theme}${d.about === 'neither' ? '' : ` ${d.about}`}`;
    themes[key] = (themes[key] ?? 0) + 1;
    if (d.theme === 'quiet' && d.about === 'neither') themes[`  quiet: ${d.principle?.kind ?? (d.ignored ? 'ignored' : 'no reason')}`] = (themes[`  quiet: ${d.principle?.kind ?? (d.ignored ? 'ignored' : 'no reason')}`] ?? 0) + 1;
    if (g < from || g > to) continue;
    const t = (fen: string, pv: string[]) => lineText(fen, playUcis(fen, pv.slice(0, 7)).map((x) => x.san));
    const idea = (i: typeof d.missed) => i && `${i.san}${i.mate ? ` mate ${i.mate}` : ''} ${i.motif ? `${i.motif.kind} by ${i.motif.by.piece} ${i.motif.targets.map((x) => `${x.piece} ${x.square}`).join('+')}` : ''}${i.next ? ` then ${i.next.reply} ${i.next.san} ${i.next.motif.kind}` : ''} gain ${i.gain} (${i.wins})`;
    console.log(`${moveName(review, m.index)} ${m.label} E ${m.before.toFixed(2)}>${m.after.toFixed(2)}  THEME ${key}${d.hanging ? ` ${d.hanging.how} ${d.hanging.piece} ${d.hanging.square} loose ${d.hanging.loose}` : ''}${d.ignored ? ' IGNORED' : ''}${d.king ? ` king:${d.king}` : ''} attackers ${d.attackers}${d.structure ? ` ${JSON.stringify(d.structure)}` : ''}${d.principle ? ` PRINCIPLE ${JSON.stringify(d.principle)}` : ''}`);
    console.log(`   ${review.positions[m.index].fen}`);
    console.log(`   missed  ${idea(d.missed)} | ${t(review.positions[m.index].fen, m.bestLine)}`);
    console.log(`   allowed ${idea(d.allowed)} | ${t(review.positions[m.index + 1].fen, m.reply)}`);
  }
});
console.log(Object.entries(themes).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
