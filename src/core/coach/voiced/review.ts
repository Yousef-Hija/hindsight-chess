/** Everything a voiced coach says in one review: a greeting above the report, a remark about every move, and a summary. */
import { SERIOUS_ERRORS } from '@/config/labels';
import type { GameReview, MoveReview, Phase } from '../../review/types';
import type { ColorChar, GameRecord } from '../../types';
import { reasonFor } from '../comment';
import { workItems } from '../story';
import { comeAndGo, Talk, type Comment, type Heard, type LineBook } from './deal';
import { ACCURACY_BANDS, course, outcomeFor, reportTruths, truths, turns } from './facts';
import type { JokeLevel, OtherMode } from './pack';
import type { Situation } from './situations';

/** One step of the summary: what is true there, and what stands beside the words without being said. */
export interface SummaryStep {
  truths: Situation[];
  title?: string;
  note?: string;
  /** Goes on the board while the coach talks about it, by half-moves played. */
  ply?: number;
  /** Something to work on, with the moves that say so. */
  work?: { plies: number[] };
}

const PHASES: readonly Phase[] = ['opening', 'middlegame', 'endgame'];
/** Percentage points of accuracy between two phases before anybody would notice. */
const CLEARLY = 5;
/** A phase with fewer moves says nothing. */
const ENOUGH = 4;

/** The move to be proud of: the rarest label, and among equals the one that mattered most. */
function bestMove(review: GameReview, you: ColorChar): MoveReview | null {
  const rank = (m: MoveReview) => ['brilliant', 'great', 'best'].indexOf(m.label);
  const gap = (m: MoveReview) => (m.second === null ? 0 : m.after - m.second);
  const found = review.moves.filter((m) => m.color === you && rank(m) >= 0 && (m.label !== 'best' || gap(m) >= 0.05));
  return found.sort((a, b) => rank(a) - rank(b) || gap(b) - gap(a))[0] ?? null;
}

/** The move that changed the game most, by either side. */
function turningPoint(review: GameReview, you: ColorChar): MoveReview | null {
  const e = course(review, you);
  const band = (x: number) => (x < 0.2 ? 0 : x < 0.4 ? 1 : x <= 0.6 ? 2 : x <= 0.8 ? 3 : 4);
  return review.moves.filter((m) => SERIOUS_ERRORS.has(m.label) && band(e[m.index]) !== band(e[m.index + 1])).sort((a, b) => b.loss - a.loss)[0] ?? null;
}

/** The phases that stand out, by accuracy. */
function phaseSteps(review: GameReview, you: ColorChar): SummaryStep[] {
  const { areas } = review.sides[you];
  const rated = PHASES.filter((p) => areas[p].accuracy !== null && areas[p].moves >= ENOUGH).sort((a, b) => areas[b].accuracy! - areas[a].accuracy!);
  if (rated.length < 2) return [];
  const [first, second] = rated;
  const [last, before] = rated.toReversed();
  const note = (p: Phase) => `Accuracy in the ${p}: ${areas[p].accuracy!.toFixed(1)}`;
  const out: SummaryStep[] = [];
  if (areas[first].accuracy! - areas[second].accuracy! >= CLEARLY && areas[first].accuracy! >= ACCURACY_BANDS.middling) out.push({ truths: [`sum.strong.${first}`], title: 'Your strongest part', note: note(first) });
  if (areas[before].accuracy! - areas[last].accuracy! >= CLEARLY && areas[last].accuracy! < ACCURACY_BANDS.high) out.push({ truths: [`sum.weak.${last}`], title: 'Your weakest part', note: note(last) });
  // With two of them, one says it all.
  return rated.length === 2 ? out.slice(-1) : out;
}

export function summarySteps(game: GameRecord, review: GameReview, you: ColorChar): SummaryStep[] {
  const { accuracy } = review.sides[you];
  const errors = review.moves.some((m) => m.color === you && SERIOUS_ERRORS.has(m.label));
  const outcome = game.userColor === you ? outcomeFor(game, you) : null;
  const opening: Situation[] = ['sum.done'];
  if (outcome) {
    opening.push(outcome === 'won' ? 'sum.won' : outcome === 'lost' ? 'sum.lost' : 'sum.drew');
    const { comeback, thrown } = turns(game, review, you);
    if (comeback) opening.push('sum.comeback');
    if (thrown) opening.push('sum.thrown');
  }
  const level = accuracy < ACCURACY_BANDS.middling ? 'sum.low' : accuracy >= ACCURACY_BANDS.high && !errors ? 'sum.high' : 'sum.mid';
  // What is said about the numbers above the report may also be said here.
  const about = reportTruths(game, review, you).filter((s) => /^(low|high|no\.)/.test(s));
  const steps: SummaryStep[] = [{ truths: opening }, { truths: [level, ...about], title: 'Your accuracy', note: accuracy.toFixed(1) }];
  const best = bestMove(review, you);
  if (best) steps.push({ truths: ['sum.best'], title: 'Your best move', ply: best.index + 1 });
  const turn = turningPoint(review, you);
  if (turn && turn !== best) steps.push({ truths: ['sum.turn'], title: 'The turning point', note: reasonFor(game, review, turn.index), ply: turn.index + 1 });
  steps.push(...phaseSteps(review, you), ...workItems(game, review, you).map(({ id, title, text, plies }) => ({ truths: [`tip.${id}` as const], title, note: text, work: { plies } })));
  return [...steps, { truths: ['sum.end'] }];
}

/** Working out what is true takes a moment, and doesn't depend on who talks. */
const known = new WeakMap<GameReview, Partial<Record<ColorChar, Situation[][]>>>();
export function truthsOf(game: GameRecord, review: GameReview, you: ColorChar): Situation[][] {
  const sides = known.get(review) ?? {};
  known.set(review, sides);
  return (sides[you] ??= truths(game, review, you));
}

interface ReviewTalkOptions {
  game: GameRecord;
  review: GameReview;
  /** Whom the coach talks to. */
  you: ColorChar;
  book: LineBook;
  heard: Heard;
  jokes: JokeLevel;
  /** For a coach with two personalities: which of them talks. */
  other?: OtherMode;
  random?: () => number;
}

/** The parts of a summary that suit a second personality, and how often it helps itself to them. */
const GLOOM = /^sum\.(low|turn|weak)/;
const [GRABS, LAST_WORD] = [0.75, 0.3];

/** A comment that is on the screen, with whoever has to know that it was said. */
export interface Remark {
  comment: Comment;
  /** It was heard, or read, before. */
  old: boolean;
  said: () => void;
}

export class ReviewTalk {
  /** A single comment, above the report. */
  private readonly hello: Talk;
  /** One comment for each number of half-moves played. */
  private readonly moves: Talk;
  private readonly summaries: Partial<Record<ColorChar, { steps: (SummaryStep & { comment: Comment | null })[]; talk: Talk }>> = {};

  constructor(private readonly o: ReviewTalkOptions) {
    const { game, review, you, book, heard, jokes, random } = o;
    const facts = truthsOf(game, review, you);
    const other = this.auto ? comeAndGo(facts, random) : facts.map(() => this.onlyOther);
    this.hello = new Talk({ truths: [reportTruths(game, review, you)], book, heard, jokes, other, random });
    this.moves = new Talk({ truths: facts, book, heard, jokes, jokesFrom: 1, other, entrances: true, random });
  }

  /** Two personalities come and go by themselves. */
  private get auto(): boolean {
    return this.o.book.two && this.o.other === 'auto';
  }
  private get onlyOther(): boolean {
    return this.o.book.two && this.o.other === 'on';
  }

  /** Who talks at a position: the second personality, or not. */
  otherAt(ply: number): boolean {
    return (ply ? this.moves : this.hello).otherAt(ply);
  }

  /** The reader calls the other personality at a position. */
  turn(ply: number): void {
    (ply ? this.moves : this.hello).turn(ply);
  }

  /** What is said at a position. Before the first move the greeting still stands. */
  at(ply: number): Remark | null {
    const talk = ply ? this.moves : this.hello;
    const comment = talk.enter(ply);
    return comment && { comment, old: talk.wasSaid(comment), said: () => talk.said(comment) };
  }

  /** The clips of everything that may be said at a position next. */
  clipsAt(ply: number): string[] {
    return (ply ? this.moves : this.hello).upcoming(ply).map((l) => l.file);
  }

  /** The summary for one side. It stays the same as long as the review is open. A step the coach has no line for has only its facts. */
  summary(side: ColorChar): (SummaryStep & { remark: Remark | null })[] {
    const { game, review, book, heard, jokes, random } = this.o;
    let known = this.summaries[side];
    if (!known) {
      const steps = summarySteps(game, review, side);
      const chance = random ?? Math.random;
      const other = steps.map((s, i) => (this.auto ? chance() < (s.truths.some((t) => GLOOM.test(t)) ? GRABS : i === steps.length - 1 ? LAST_WORD : 0) : this.onlyOther));
      const talk = new Talk({ truths: steps.map((s) => s.truths), book, heard, jokes, jokesFrom: 1, other, random });
      const comments = talk.whole();
      known = { talk, steps: steps.map((s, i) => ({ ...s, comment: comments[i] })) };
      this.summaries[side] = known;
    }
    const { talk, steps } = known;
    return steps.map(({ comment, ...s }) => ({ ...s, remark: comment && { comment, old: talk.wasSaid(comment), said: () => talk.said(comment) } }));
  }
}

/** Whom the coach talks to: the reader, if it is known who that was, or whoever sits at the bottom of the board. */
export const youIn = (game: GameRecord, orientation: ColorChar): ColorChar => game.userColor ?? orientation;
