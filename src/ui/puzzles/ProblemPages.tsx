/** Pages of the composed problems: all kinds, and one kind with its rules and its problems. */
import { useEffect, useMemo, useState } from 'react';
import { isEndingFeat } from '@/core/endgames/catalog';
import { FAIRY_PIECES, formOf, problemType, TWISTS, type Problem, type ProblemIndex, type ProblemType } from '@/core/problems/catalog';
import { levelOf, LEVELS } from '@/core/puzzles/level';
import { fitsView, nextProblem, PAGE, useProblemsView } from '@/store/problemsView';
import { useFeats, type Feat } from '@/store/feats';
import { navigate } from '@/store/route';
import { Board } from '@/ui/board/Board';
import { MiniBoard } from '@/ui/board/MiniBoard';
import { Empty, Toggle } from '@/ui/common/bits';
import { Icon } from '@/ui/common/Icon';
import { PieceGuide } from '@/ui/problems/PieceGuide';
import { ProblemCard } from '@/ui/problems/ProblemCard';
import { problemRules } from '@/ui/problems/rules';
import { problemFiles } from '@/workers/problems';
import { LevelBars } from './LevelTag';
import { BackTo } from './SetPage';

/** Something read from the site, with a way to try again. */
function useLoaded<T>(read: () => Promise<T>, key: string): { value: T | null; error: string | null; again: () => void } {
  const [got, setGot] = useState<{ key: string; value: T | null; error: string | null }>({ key, value: null, error: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setGot({ key, value: null, error: null });
    read().then((value) => live && setGot({ key, value, error: null })).catch((e: Error) => live && setGot({ key, value: null, error: e.message }));
    return () => { live = false; };
  }, [key, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return { value: got.key === key ? got.value : null, error: got.key === key ? got.error : null, again: () => setRound((r) => r + 1) };
}

export const useProblemIndex = () => useLoaded<ProblemIndex>(problemFiles.index, 'index');
export const useProblemSet = (type: ProblemType) => useLoaded<Problem[]>(() => problemFiles.read(type), type);

const DidNotLoad = ({ error, again }: { error: string; again: () => void }) => (
  <Empty main title="The problems didn't load" action={<button type="button" className="btn btn-solid" onClick={again}>Try again</button>}>{error}.</Empty>
);

/** Solved problems by type. */
export function solvedByType(feats: ReadonlyMap<string, Feat>): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of feats.values()) {
    if (f.best === 'bad' || isEndingFeat(f.id)) continue;
    const type = f.id.slice(0, f.id.lastIndexOf('-'));
    out.set(type, (out.get(type) ?? 0) + 1);
  }
  return out;
}

const FAMILIES: { name: string; text: string; types: ProblemType[] }[] = [
  { name: 'White mates', text: 'Black defends as well as possible.', types: ['mate2', 'mate3', 'mate4'] },
  { name: 'Another goal', text: 'Both sides together, or everything the other way round.', types: ['help', 'self', 'reflex', 'series', 'proof'] },
  { name: 'Fairy chess', text: 'New pieces, other boards, changed rules.', types: ['pieces', 'boards', 'rules'] },
];

/** One kind of problem to choose. */
export function KindCard({ id, index, done }: { id: ProblemType; index: ProblemIndex | null; done: number }) {
  const t = problemType(id);
  const n = index?.types[id].n ?? 0;
  return (
    <button type="button" className="panel flex items-center gap-3.5 p-2.5 pr-3 text-left hover:bg-raised" onClick={() => navigate({ screen: 'puzzles', id: `problems-${id}` })}>
      {index ? <MiniBoard fen={index.types[id].picture} size={92} /> : <span className="size-[92px] shrink-0 rounded bg-raised" />}
      <span className="grid flex-1 gap-0.5">
        <span className="text-[1.08rem] leading-snug font-bold">{t.name}</span>
        <span className="text-sm leading-snug text-muted">{t.short}</span>
        <span className="num mt-1 text-sm">{done ? <><strong>{done}</strong> of {n.toLocaleString('en')} solved</> : index ? `${n.toLocaleString('en')} problems` : ''}</span>
      </span>
    </button>
  );
}

/** All kinds of problems. */
export function ProblemsPage() {
  const { value: index, error, again } = useProblemIndex();
  const feats = useFeats((s) => s.feats);
  const solved = useMemo(() => solvedByType(feats), [feats]);
  if (error) return <DidNotLoad error={error} again={again} />;
  return (
    <div className="mx-auto max-w-6xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles' }}>All puzzles</BackTo>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-3xl md:text-4xl">Chess problems</h1>
        {index && <p className="num text-muted">{index.total.toLocaleString('en')} problems, each with one solution</p>}
      </div>
      <p className="mt-2 max-w-3xl text-[1.02rem] text-muted">Composed positions instead of moments from games. Each one asks a precise question, and exactly one move or one line answers it. Two different solvers have checked every one of them.</p>
      {FAMILIES.map((f) => (
        <section key={f.name} className="mt-7" aria-label={f.name}>
          <h2 className="text-2xl">{f.name}</h2>
          <p className="text-muted">{f.text}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {f.types.map((id) => <KindCard key={id} id={id} index={index} done={solved.get(id) ?? 0} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

const counted = <T extends string>(all: readonly Problem[], of: (p: Problem) => T): [T, number][] => {
  const by = new Map<T, number>();
  for (const p of all) by.set(of(p), (by.get(of(p)) ?? 0) + 1);
  return [...by];
};

/** One kind of problem: how it works, filters, and the problems from easy to hard. */
export function ProblemTypePage({ type }: { type: ProblemType }) {
  const info = problemType(type);
  const { value: all, error, again } = useProblemSet(type);
  const { value: index } = useProblemIndex();
  const view = useProblemsView();
  const feats = useFeats((s) => s.feats);
  useEffect(() => useProblemsView.getState().visit(type), [type]);
  const forms = useMemo(() => counted(all ?? [], formOf).sort(([a], [b]) => (type === 'pieces' || type === 'rules' ? 0 : a.localeCompare(b, 'en', { numeric: true }))), [all, type]);
  const inForm = useMemo(() => (all ?? []).filter((p) => fitsView(p, { form: view.form, level: null })), [all, view.form]);
  const levels = useMemo(() => new Map(counted(inForm, (p) => levelOf(p.rating).id)), [inForm]);
  const list = useMemo(() => inForm.filter((p) => fitsView(p, view) && !(view.open && feats.get(p.id)?.best === 'good')), [inForm, view, feats]);
  if (error) return <DidNotLoad error={error} again={again} />;
  const done = (all ?? []).filter((p) => (feats.get(p.id)?.best ?? 'bad') !== 'bad').length;
  const picture = index?.types[type].picture;
  const example = picture && all?.find((p) => p.fen.startsWith(picture));
  const begin = () => {
    const p = all && nextProblem(all, null);
    if (p) navigate({ screen: 'problem', id: p.id });
  };
  return (
    <div className="mx-auto max-w-5xl px-4 py-4 md:py-7">
      <BackTo to={{ screen: 'puzzles', id: 'problems' }}>Chess problems</BackTo>
      <div className="mt-2 grid items-start gap-5 md:grid-cols-[minmax(0,18rem)_1fr]">
        <div className="max-md:mx-auto max-md:w-full max-md:max-w-[16rem]">
          {example ? <Board fen={example.fen} rules={example.kind === 'proof' ? undefined : problemRules(example, 0)} still description={`An example of ${info.name}`} /> : <div className="aspect-square rounded bg-raised" />}
        </div>
        <div className="grid gap-3.5">
          <h1 className="text-3xl md:text-4xl">{info.name}</h1>
          <p className="text-[1.05rem]">{info.text}</p>
          <p className="text-muted">{info.tip}</p>
          {done > 0 && all && <p className="num font-semibold">{done.toLocaleString('en')} of {all.length.toLocaleString('en')} solved</p>}
          <button type="button" className="btn btn-solid btn-lg justify-self-start px-10!" disabled={!all} onClick={begin}>{done ? 'Go on' : 'Start'}</button>
        </div>
      </div>
      {type === 'pieces' && (
        <section className="mt-8" aria-label="How the pieces move">
          <h2 className="text-xl">How the pieces move</h2>
          <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">{FAIRY_PIECES.map((p) => <PieceGuide key={p.letter} piece={p} />)}</div>
        </section>
      )}
      {(type === 'rules' || type === 'boards') && (
        <section className="mt-8" aria-label="The rules">
          <h2 className="text-xl">{type === 'rules' ? 'What changes' : 'The boards'}</h2>
          <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {(type === 'rules' ? [TWISTS.circe, TWISTS.andernach, TWISTS.madrasi, TWISTS.grid] : [{ name: '5 × 5 and 6 × 6', text: 'Fewer squares, the same pieces. Pawns move one square at a time and are promoted on the last rank.' }, TWISTS.cylinder]).map((t) => (
              <div key={t.name}><dt className="text-lg font-bold">{t.name}</dt><dd className="mt-0.5">{t.text}</dd></div>
            ))}
          </dl>
        </section>
      )}
      <section className="mt-8" aria-label="All problems">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl">Or pick one</h2>
          <Toggle id="open-problems" label="Hide solved ones" checked={view.open} onChange={(open) => view.set({ open })} />
        </div>
        {forms.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Kind">
            <Choice on={!view.form} onClick={() => view.set({ form: null })}>All</Choice>
            {forms.map(([form, n]) => <Choice key={form} on={view.form === form} n={n} onClick={() => view.set({ form: view.form === form ? null : form })}>{form}</Choice>)}
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Difficulty">
          <Choice on={!view.level} onClick={() => view.set({ level: null })}>All levels</Choice>
          {LEVELS.filter((l) => levels.has(l.id)).map((l) => (
            <Choice key={l.id} on={view.level === l.id} n={levels.get(l.id)} onClick={() => view.set({ level: view.level === l.id ? null : l.id })}><LevelBars rating={l.from} size={13} />{l.name}<span className="num font-normal text-muted">{l.from}–{l.to}</span></Choice>
          ))}
        </div>
        {!all ? <p className="mt-5 text-muted">Loading the problems</p> : !list.length ? <p className="mt-5 text-muted">{view.open ? 'Everything here is solved.' : 'None of this kind.'}</p> : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.slice(0, view.limit).map((p) => <ProblemCard key={p.id} problem={p} result={feats.get(p.id)?.best} />)}
          </div>
        )}
        {list.length > view.limit && <button type="button" className="btn mt-4" onClick={() => view.set({ limit: view.limit + 2 * PAGE })}>Show more<Icon name="down" size={16} /></button>}
      </section>
    </div>
  );
}

const Choice = ({ on, n, onClick, children }: { on: boolean; n?: number; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="choice flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-semibold">{children}{n !== undefined && <span className="num font-normal text-muted">{n.toLocaleString('en')}</span>}</button>
);
