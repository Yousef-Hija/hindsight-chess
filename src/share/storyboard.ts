/** Turns the key moments of a review into the frames of a short film. Pure data, painted by film.ts. */
import { ERROR_LABELS, LABELS, type LabelId } from '@/config/labels';
import type { LabelColors } from '@/config/look';
import { playUcis } from '@/core/chess/replay';
import { keyMoments } from '@/core/review/scores';
import type { GameReview } from '@/core/review/types';
import { moveName } from '@/core/review/view';
import type { GameRecord } from '@/core/types';
import type { Orientation } from '@/ui/board/Arrows';
import { LINE_COLOR } from '@/ui/board/lineArrows';
import type { Shot } from './paint';

export type FilmSpeed = 'slow' | 'normal' | 'fast';

export interface FilmPlan {
  /** At most this many moments. */
  count: number;
  speed: FilmSpeed;
  /** After an error, show the move that was better. */
  best: boolean;
  orientation: Orientation;
  /** Colours of the labels, for arrows. */
  colors: LabelColors;
}

export interface Caption {
  label?: LabelId;
  /** Such as "14... Qxb2", drawn with its piece. */
  move?: string;
  text: string;
}

export interface Frame {
  /** Milliseconds on screen. */
  ms: number;
  shot: Shot;
  caption: Caption;
  /** Number of the moment, from 0. -1 before the first, `moments` after the last. */
  step: number;
  /** Text laid over the board, for the first frame. */
  title?: { heading: string; line: string };
}

export interface Storyboard {
  frames: Frame[];
  moments: number;
  labels: LabelId[];
}

const PACE: Record<FilmSpeed, number> = { slow: 1.5, normal: 1, fast: 0.65 };
/** In-between frames while a piece moves. Browsers slow down anything under 20 ms. */
const SLIDE = { frames: 5, ms: 40 };

const squares = (uci: string): { from: string; to: string } => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

function endCaption(game: GameRecord, review: GameReview): Caption {
  const moves = Math.ceil(review.moves.length / 2);
  if (review.moves.at(-1)?.san.endsWith('#')) return { text: `${game.result === '1-0' ? 'White' : 'Black'} won by checkmate in ${moves} moves` };
  if (game.result === '*') return { text: `The position after ${moves} moves` };
  return { text: game.result === '1/2-1/2' ? `Drawn after ${moves} moves` : `${game.result === '1-0' ? 'White' : 'Black'} won after ${moves} moves` };
}

export function storyboard(game: GameRecord, review: GameReview, plan: FilmPlan): Storyboard {
  const { orientation } = plan;
  const pace = PACE[plan.speed];
  const moments = keyMoments(review.moves, plan.count);
  const frames: Frame[] = [];
  const labels = new Set<LabelId>();
  const add = (ms: number, step: number, shot: Omit<Shot, 'orientation'>, caption: Caption, title?: Frame['title']) => {
    if (caption.label) labels.add(caption.label);
    if (shot.label) labels.add(shot.label);
    frames.push({ ms: Math.round(ms), shot: { orientation, ...shot }, caption, step, title });
  };
  const start = moments[0] ?? review.moves.length;
  add(2200 * pace, -1, { fen: review.positions[start].fen }, { text: `${game.white.name} against ${game.black.name}` }, {
    heading: review.opening?.name ?? game.opening ?? 'Chess game',
    line: moments.length ? `${moments.length} key ${moments.length === 1 ? 'moment' : 'moments'}` : 'The final position',
  });
  moments.forEach((index, step) => {
    const m = review.moves[index];
    const [before, after] = [review.positions[index].fen, review.positions[index + 1].fen];
    const last = index ? squares(review.moves[index - 1].uci) : null;
    const side = m.color === 'w' ? 'White' : 'Black';
    add(1000 * pace, step, { fen: before, lastMove: last }, { text: `Move ${before.split(' ')[5]}, ${side} to play` });
    const caption: Caption = { label: m.label, move: moveName(review, index), text: LABELS[m.label].phrase };
    const landed = { fen: after, lastMove: squares(m.uci), label: m.label };
    for (let i = 1; i <= SLIDE.frames; i++) add(SLIDE.ms, step, { ...landed, flight: { from: before, t: i / (SLIDE.frames + 1) } }, { text: `Move ${before.split(' ')[5]}, ${side} to play` });
    add(2300 * pace, step, landed, caption);
    if (plan.best && ERROR_LABELS.has(m.label) && m.bestUci && m.bestUci !== m.uci)
      add(1900 * pace, step, { fen: before, arrows: [{ ...squares(m.bestUci), color: LINE_COLOR }] }, { label: 'best', move: `${moveName(review, index).split(' ')[0]} ${m.bestSan ?? playUcis(before, [m.bestUci])[0].san}`, text: 'was better' });
    const bait = m.label === 'tricky' ? m.trap?.replies[0] : undefined;
    if (bait) {
      const fell = review.moves[index + 1]?.uci === bait.uci;
      const number = after.split(' ');
      add(1900 * pace, step, { ...landed, arrows: [{ ...squares(bait.uci), color: plan.colors.tricky }] },
        { label: 'tricky', move: `${number[5]}${number[1] === 'w' ? '.' : '...'} ${bait.san}`, text: fell ? 'walked right into it' : 'would walk into it' });
    }
  });
  const end = review.moves.at(-1);
  add(2600 * pace, moments.length, { fen: review.positions.at(-1)!.fen, lastMove: end ? squares(end.uci) : null }, endCaption(game, review));
  return { frames, moments: moments.length, labels: [...labels] };
}
