/** The list of endings to play out, with how each one went. */
import { useMemo } from 'react';
import { endingFeat, ENDING_GROUPS, endingOf, endingsIn, ENDINGS, isEndingFeat, QUIZ, type EndingGroup } from '@/core/endgames/catalog';
import { plural } from '@/core/plural';
import { themesIn } from '@/core/puzzles/themes';
import { useFeats, type Feat } from '@/store/feats';
import { navigate } from '@/store/route';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { Icon } from '@/ui/common/Icon';
import { LevelTag } from './LevelTag';
import { OutcomeMark } from './PuzzleCard';
import { BackTo } from './SetPage';

/** How unsure the difficulty of an ending is, in Elo points. */
export const ENDING_SPREAD = 150;

/** Endings that went well at least once. Earlier stages don't count. */
export const endingsDone = (feats: ReadonlyMap<string, Feat>): number =>
  [...feats.values()].filter((f) => isEndingFeat(f.id) && !f.id.includes('~') && f.best !== 'bad').length;
export const ENDING_COUNT = ENDINGS.length + 1;

const noteOf = (f: Feat | undefined): string | null => {
  if (!f) return null;
  if (f.row !== undefined) return `Best row: ${f.row}`;
  if (f.over !== undefined) return f.over ? `Best: ${plural(f.over, 'move')} longer than needed` : 'Best: the shortest way';
  return f.best === 'good' ? 'Done' : f.best === 'help' ? 'Done with help' : 'Seen';
};

function Card({ id, name, short, rating, fen, side, feat }: { id: string; name: string; short: string; rating: number; fen: string; side: 'w' | 'b'; feat?: Feat }) {
  const note = noteOf(feat);
  return (
    <button type="button" className="panel flex items-center gap-3.5 p-2.5 pr-3 text-left hover:bg-raised" onClick={() => navigate({ screen: 'endgame', id })}>
      <span className="relative shrink-0"><MiniBoard fen={fen} orientation={side} size={92} />{feat && <span className="absolute -top-1.5 -right-1.5"><OutcomeMark result={feat.best} size={24} /></span>}</span>
      <span className="grid flex-1 gap-0.5">
        <span className="text-[1.05rem] leading-snug font-bold">{name}</span>
        <span className="text-sm leading-snug text-muted">{note ?? short}</span>
        <LevelTag rating={rating} spread={ENDING_SPREAD} estimate className="mt-1 flex-wrap whitespace-normal! text-[0.8rem]!" />
      </span>
    </button>
  );
}

/** An ending, or the quiz, by its id. */
export function EndingCard({ id, feats }: { id: string; feats: ReadonlyMap<string, Feat> }) {
  const e = endingOf(id);
  const feat = feats.get(endingFeat(id));
  if (!e) return <Card {...QUIZ} side="w" feat={feat} />;
  return <Card id={id} name={e.name} short={e.by ? `${e.short}. ${e.by}` : e.short} rating={e.rating} fen={e.fen} side={e.side} feat={feat} />;
}

export function EndgamesPage() {
  const feats = useFeats((s) => s.feats);
  const done = useMemo(() => endingsDone(feats), [feats]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-3xl md:text-4xl">Endgames</h1>
        <p className="num text-muted">{done} of {ENDING_COUNT} done</p>
      </div>
      <p className="mt-2 max-w-3xl text-[1.02rem] text-muted">Play them out from start to finish against the best defence. Every move is checked: you hear at once when a win or a draw slips away.</p>
      {(Object.keys(ENDING_GROUPS) as EndingGroup[]).map((g) => (
        <section key={g} className="mt-7" aria-label={ENDING_GROUPS[g].name}>
          <h2 className="text-2xl">{ENDING_GROUPS[g].name}</h2>
          <p className="text-muted">{ENDING_GROUPS[g].text}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {endingsIn(g).map((e) => <EndingCard key={e.id} id={e.id} feats={feats} />)}
            {g === 'pawns' && <EndingCard id={QUIZ.id} feats={feats} />}
          </div>
        </section>
      ))}
      <section className="mt-9" aria-label="Endgame puzzles from games">
        <h2 className="text-2xl">Endgame puzzles from games</h2>
        <p className="text-muted">Thousands of rated positions, by kind.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {themesIn('endgame').map((t) => <button key={t.id} type="button" className="chip" onClick={() => navigate({ screen: 'puzzles', id: `theme-${t.id}` })}>{t.name}<Icon name="next" size={12} /></button>)}
        </div>
      </section>
    </div>
  );
}
