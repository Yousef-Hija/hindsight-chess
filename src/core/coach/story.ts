/** The game told as a story, and three things to work on, each backed by moves from this game. */
import { ERROR_LABELS, SERIOUS_ERRORS } from '@/config/labels';
import { expectedPoints, kFor } from '../review/expected';
import type { GameReview, MoveReview, Phase, SkillArea } from '../review/types';
import { moveName, scoreAt, studentSide } from '../review/view';
import type { ColorChar, GameRecord } from '../types';
import { reasonFor, wasRushed } from './comment';
import { diagnose, joinList, numberWord, type Diagnosis } from './ideas';
import { bandIndex, leftWith, mark, sentence, standing } from './say';
import { VOICES, type CoachId } from './voices';

const SIDE: Record<ColorChar, string> = { w: 'White', b: 'Black' };
const other = (c: ColorChar): ColorChar => (c === 'w' ? 'b' : 'w');

export interface StoryPart {
  title: string;
  text: string;
  /** Moves the paragraph is about, as plies to jump to. */
  plies: number[];
}

export type WorkId =
  | 'loose' | 'double' | 'lines' | 'mate' | 'punish' | 'threats' | 'replies' | 'king' | 'pawns' | 'development' | 'clock' | 'rush' | 'convert' | 'defend' | 'endgame' | 'opening' | 'choices';

export interface WorkItem {
  id: WorkId;
  title: string;
  text: string;
  plies: number[];
}

export interface Story {
  /** Whose lessons these are. */
  side: ColorChar;
  intro: string;
  parts: StoryPart[];
  workIntro: string;
  work: WorkItem[];
}

const times = (n: number): string => (n === 1 ? 'One time' : n === 2 ? 'Twice' : `${numberWord(n)[0].toUpperCase()}${numberWord(n).slice(1)} times`);

// ---- paragraphs ------------------------------------------------------------------------------------

function openingPart(review: GameReview): StoryPart | null {
  const first = review.moves.findIndex((m) => m.phase !== 'opening');
  const end = first < 0 ? review.moves.length : first;
  if (!end) return null;
  const book = review.moves.filter((m) => m.label === 'book').length;
  const name = review.opening?.name.replace(': ', ', ');
  const left = review.moves[book];
  const bits: string[] = [];
  if (name) bits.push(sentence(`The game began as the ${name}`));
  if (left && book > 1) bits.push(sentence(`${SIDE[left.color]} was the first to leave known theory, with ${mark(moveName(review, left.index))}`));
  const e = expectedPoints(scoreAt(review, end), 'w', kFor(null));
  const better = e >= 0.58 ? 'w' : e <= 0.42 ? 'b' : null;
  if (first > 0) bits.push(better ? sentence(`When the opening was over, ${SIDE[better]} was ${standing(better === 'w' ? e : 1 - e)}`) : 'When the opening was over, the position was level.');
  return bits.length ? { title: 'The opening', text: bits.join(' '), plies: left && book > 1 ? [left.index + 1] : [] } : null;
}

/** The biggest changes in who stood better, in game order. */
function turningPoints(review: GameReview, most: number): MoveReview[] {
  return review.moves
    .filter((m) => SERIOUS_ERRORS.has(m.label) && bandIndex(m.before) !== bandIndex(m.after))
    .sort((a, b) => b.loss - a.loss)
    .slice(0, most)
    .sort((a, b) => a.index - b.index);
}

function turningPart(game: GameRecord, review: GameReview): StoryPart {
  const points = turningPoints(review, 3);
  if (!points.length) return { title: 'The middle of the story', text: 'Neither side made a mistake big enough to turn the game around.', plies: [] };
  const lead = points.length === 1 ? 'One move decided the course of the game.' : `The game turned ${points.length === 2 ? 'twice' : 'three times'}.`;
  const text = points.map((m) => `${mark(moveName(review, m.index))} took ${SIDE[m.color]} from ${standing(m.before)} to ${leftWith(m.after)}. ${reasonFor(game, review, m.index)}`);
  return { title: points.length === 1 ? 'The turning point' : 'The turning points', text: [lead, ...text].join(' '), plies: points.map((m) => m.index + 1) };
}

function highlightPart(review: GameReview): StoryPart | null {
  const brilliant = review.moves.filter((m) => m.label === 'brilliant');
  const great = review.moves.filter((m) => m.label === 'great');
  const traps = review.moves.filter((m) => m.label === 'tricky');
  const bits: string[] = [];
  const plies: number[] = [];
  const name = (m: MoveReview) => mark(moveName(review, m.index));
  if (brilliant.length) {
    bits.push(sentence(`${SIDE[brilliant[0].color]} played ${joinList(brilliant.slice(0, 3).map(name))}, ${brilliant.length === 1 ? 'a brilliant sacrifice' : 'brilliant moves'}`));
    plies.push(...brilliant.slice(0, 3).map((m) => m.index + 1));
  }
  if (great.length) {
    const some = [...great].sort((a, b) => (a.second ?? 1) - a.after - ((b.second ?? 1) - b.after)).slice(0, 2).sort((a, b) => a.index - b.index);
    bits.push(sentence(`${joinList(some.map(name))} ${some.length === 1 ? 'was a great find' : 'were great finds'} when nothing else would do`));
    plies.push(...some.map((m) => m.index + 1));
  }
  if (traps.length) {
    const t = traps.find((m) => m.trap?.sprung) ?? traps[0];
    const reply = t.trap?.replies[0];
    bits.push(sentence(`${SIDE[t.color]} set a trap with ${name(t)}${reply ? `, hoping for ${mark(reply.san)}` : ''}, and it ${t.trap?.sprung ? 'worked' : 'did not work'}`));
    plies.push(t.index + 1);
  }
  return bits.length ? { title: 'The best moments', text: bits.join(' '), plies: [...new Set(plies)].sort((a, b) => a - b) } : null;
}

function endPart(game: GameRecord, review: GameReview): StoryPart {
  const last = review.moves.at(-1)!;
  const n = Math.ceil((review.positions.length - 1) / 2);
  const at = [last.index + 1];
  const { result } = game;
  const title = 'The end';
  if (result === '*') return { title, text: 'The game has no result.', plies: at };
  const e = expectedPoints(scoreAt(review, last.index + 1), 'w', kFor(null));
  if (result === '1/2-1/2') return { title, text: `It ended in a draw after ${n} moves, in a position that was ${e > 0.58 ? 'better for White' : e < 0.42 ? 'better for Black' : 'level'}.`, plies: at };
  const winner = result === '1-0' ? 'w' : 'b';
  const share = winner === 'w' ? e : 1 - e;
  const t = (game.termination ?? '').toLowerCase();
  const loser = SIDE[other(winner)];
  if (last.san.endsWith('#')) return { title, text: `${mark(moveName(review, last.index))} was checkmate.`, plies: at };
  const stood = standing(1 - share);
  if (t.includes('time')) return { title, text: `${loser} ran out of time after ${n} moves, in a position that was ${stood}${stood === 'better' || stood === 'worse' ? ` for ${loser}` : ''}.`, plies: at };
  if (t.includes('resign')) {
    const but = share >= 0.75 ? '' : `, although ${stood === 'worse' ? 'the position was not lost yet' : stood === 'level' ? 'the position was level' : `${loser} was ${stood}`}`;
    return { title, text: `${loser} resigned after ${n} moves${but}.`, plies: at };
  }
  return { title, text: `${SIDE[winner]} won after ${n} moves.`, plies: at };
}

// ---- three things to work on --------------------------------------------------------------------------

interface Topic {
  id: WorkId;
  title: string;
  /** Does an error belong here? The first topic that wants it gets it. */
  wants: (m: MoveReview, d: Diagnosis, game: GameRecord) => boolean;
  text: (n: number) => string;
}

const TOPICS: readonly Topic[] = [
  {
    id: 'mate', title: 'Look for mate first', wants: (_, d) => d.theme === 'missedMate' || d.theme === 'allowedMate' || d.theme === 'backRank',
    text: (n) => `${times(n)} a forced mate was missed or allowed. On every move, go through the checks for both sides before anything else.`,
  },
  {
    id: 'loose', title: 'Keep your pieces guarded', wants: (_, d) => d.about === 'allowed' && ['hanging', 'trapped', 'overloaded', 'removedGuard'].includes(d.theme),
    text: (n) => `${times(n)} a piece could be won because nothing held it, or not enough. Before each move, name every piece of yours that has no guard.`,
  },
  {
    id: 'double', title: 'See forks coming', wants: (_, d) => d.theme === 'fork',
    text: (n) => `${times(n)} a double attack decided matters. Look for squares from which one piece hits two, for both sides.`,
  },
  {
    id: 'lines', title: 'Watch open lines', wants: (_, d) => ['pin', 'skewer', 'discovered'].includes(d.theme),
    text: (n) => `${times(n)} a rook, bishop or queen struck along a line with two pieces on it. Follow every long line to its end.`,
  },
  {
    id: 'punish', title: 'Punish mistakes', wants: (m, d) => m.label === 'miss' || d.about === 'missed',
    text: (n) => `${times(n)} there was something to win and it went by. After each move of the other side, ask what it left behind.`,
  },
  {
    id: 'threats', title: 'Ask what they want', wants: (_, d) => d.ignored !== null,
    text: (n) => `${times(n)} the reply had been threatened before the move was made. Find the idea behind their last move before looking at yours.`,
  },
  {
    id: 'replies', title: 'Check their best reply', wants: (_, d) => d.about === 'allowed' && (d.allowed?.gain ?? 0) >= 1,
    text: (n) => `${times(n)} the reply won material straight away. Before you let go of a piece, look at every capture and every check they have in reply.`,
  },
  {
    id: 'development', title: 'Finish development first', wants: (_, d) => ['develop', 'castle', 'sameTwice', 'queenEarly'].includes(d.principle?.kind ?? ''),
    text: (n) => `${times(n)} the opening called for a new piece or for castling, and something else was played. Bring out every piece once before starting anything.`,
  },
  {
    id: 'king', title: 'Keep the king covered', wants: (_, d) => d.theme === 'kingSafety',
    text: (n) => `${times(n)} the king lost cover or defenders when it needed them. Before a pawn in front of the king moves, count the attackers.`,
  },
  {
    id: 'endgame', title: 'Sharpen the endgame', wants: (m) => m.phase === 'endgame',
    text: (n) => `${times(n)} points were lost in the endgame. Bring the king up early, push passed pawns, and check pawn races by counting.`,
  },
  {
    id: 'defend', title: 'Defend stubbornly', wants: (m) => m.before < 0.42,
    text: (n) => `${times(n)} a difficult position became a worse one. When things are hard, look for the move that makes winning slowest.`,
  },
  {
    id: 'pawns', title: 'Mind the pawns', wants: (_, d) => d.theme === 'pawnStructure',
    text: (n) => `${times(n)} a move left a pawn that its neighbours can no longer guard. Pawns never move back, so give their moves an extra look.`,
  },
  {
    id: 'choices', title: 'Compare two moves', wants: () => true,
    text: (n) => `${times(n)} a natural move was not the best one. When you have found a good move, look for a second one and compare.`,
  },
];

const PHASE_WORK: Record<Phase, { id: WorkId; title: string; text: (name: string | null, accuracy: string) => string }> = {
  opening: { id: 'opening', title: 'Know your opening', text: (name, a) => `The opening was the least accurate part of the game, at ${a}. ${name ? `Look up the next few moves of the ${name}` : 'Pick one opening and learn its first moves'} and the ideas behind them.` },
  middlegame: { id: 'choices', title: 'Compare two moves', text: (_, a) => `The middlegame was the least accurate part of the game, at ${a}. When you have found a good move, look for a second one and compare.` },
  endgame: { id: 'endgame', title: 'Sharpen the endgame', text: (_, a) => `The endgame was the least accurate part of the game, at ${a}. Bring the king up early and count pawn races move by move.` },
};

export function workItems(game: GameRecord, review: GameReview, side: ColorChar): WorkItem[] {
  const errors = review.moves.filter((m) => m.color === side && ERROR_LABELS.has(m.label));
  const found = new Map<WorkId, { item: WorkItem; weight: number }>();
  const add = (id: WorkId, title: string, moves: MoveReview[], text: string, boost = 1) => {
    if (moves.length) found.set(id, { item: { id, title, text, plies: moves.map((m) => m.index + 1) }, weight: boost * moves.reduce((s, m) => s + m.loss, 0) });
  };
  const byTopic = new Map<Topic, MoveReview[]>();
  for (const m of errors) {
    const d = diagnose(review, m.index);
    const topic = TOPICS.find((t) => t.wants(m, d, game))!;
    byTopic.set(topic, [...(byTopic.get(topic) ?? []), m]);
  }
  // "Compare two moves" fits anything, so it only comes up when little else does.
  for (const [t, moves] of byTopic) add(t.id, t.title, moves, t.text(moves.length), t.id === 'choices' ? 0.4 : 1);

  const late = errors.filter((m) => m.timePressure);
  if (late.length > 1) add('clock', 'Keep some time for the end', late, `${times(late.length)} an error came with the clock almost gone. Spend less on moves that are easy, so there is time when it gets hard.`, 0.9);
  const quick = errors.filter((m) => SERIOUS_ERRORS.has(m.label) && wasRushed(game, m.index));
  if (quick.length) add('rush', 'Slow down when it matters', quick, `${times(quick.length)} a costly move was played within seconds, with plenty of time left. Take a moment whenever something can be captured.`, 0.9);

  const lost = side === 'w' ? '0-1' : '1-0';
  const peak = review.moves.filter((m) => m.color === side && m.before >= 0.85 && m.after < 0.65 && ERROR_LABELS.has(m.label));
  if (peak.length && (game.result === lost || game.result === '1/2-1/2')) add('convert', 'Win won games', peak, 'The game was as good as won, and the point got away. When ahead, trade pieces, keep it simple, and take away their chances first.', 1.2);

  const picked = [...found.values()].sort((a, b) => b.weight - a.weight).map((f) => f.item).slice(0, 3);
  // Fill up from the weakest part of the game, then from general good habits.
  const areas = (['opening', 'middlegame', 'endgame'] as const)
    .map((p) => ({ p, a: review.sides[side].areas[p as SkillArea] }))
    .filter((x) => x.a.accuracy !== null && x.a.grade !== null)
    .sort((x, y) => x.a.accuracy! - y.a.accuracy!);
  const has = (id: WorkId) => picked.some((w) => w.id === id);
  if (picked.length < 3 && areas[0] && areas[0].a.accuracy! < 82) {
    const w = PHASE_WORK[areas[0].p];
    if (!has(w.id)) picked.push({ id: w.id, title: w.title, text: w.text(review.opening?.name.replace(': ', ', ') ?? null, areas[0].a.accuracy!.toFixed(0)), plies: [] });
  }
  const calm = !errors.some((m) => SERIOUS_ERRORS.has(m.label));
  const habits: WorkItem[] = [
    { id: 'threats', title: 'Ask what they want', text: `${calm ? 'Nothing went badly wrong here, so keep the habit that prevents it: find' : 'The cheapest way to avoid surprises: find'} the idea behind each of their moves before looking at yours.`, plies: [] },
    { id: 'opening', title: 'Know your opening', text: `${review.opening ? `Learn the next few moves of the ${review.opening.name.replace(': ', ', ')}` : 'Learn a few moves more of the openings you play'}, so the first new decision comes later.`, plies: [] },
    { id: 'endgame', title: 'Sharpen the endgame', text: 'A little endgame practice pays off in every long game: king and pawn endings first, then rooks.', plies: [] },
  ];
  for (const h of habits) if (picked.length < 3 && !has(h.id)) picked.push(h);
  return picked;
}

/** @param side whose lessons to draw; by default the reader's own side, or the side that erred more. */
export function gameStory(game: GameRecord, review: GameReview, coach: CoachId, side: ColorChar = studentSide(game, review)): Story {
  const voice = VOICES[coach].story;
  const won = game.result === (side === 'w' ? '1-0' : '0-1');
  const intro = !game.userColor || game.result === '*' ? voice.neutral : game.result === '1/2-1/2' ? voice.drew : won ? voice.won : voice.lost;
  const parts = [openingPart(review), turningPart(game, review), highlightPart(review), endPart(game, review)].filter((p): p is StoryPart => p !== null);
  return { side, intro, parts, workIntro: voice.work, work: workItems(game, review, side) };
}
