import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playUcis } from '@/core/chess/replay';
import { graphPoints, labelPlies, moveName, phaseStarts, pressureErrors, retryable, studentSide } from '@/core/review/view';
import type { GameReview } from '@/core/review/types';
import { mistakeExercise, trapExercise } from '@/core/training/exercise';
import { ACCEPT_LOSS, CLOSE_LOSS, knownAnswer, solved, verdictFor } from '@/core/training/solver';
import type { GameRecord } from '@/core/types';

vi.mock('@/audio/sound', () => ({ playMove: () => {}, playLabel: () => {}, soundForSan: () => 'move' }));
const { useSession, boardView } = await import('@/store/session');

const load = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const { game, review } = load('trap');
const TRAP = review.moves.findIndex((m) => m.label === 'tricky');

describe('views of a review', () => {
  it('names moves with their number', () => {
    expect(moveName(review, 0)).toBe('1. e4');
    expect(moveName(review, TRAP)).toBe('31... Qf8');
  });
  it('has one graph point per position, with dots on key moments only', () => {
    const points = graphPoints(review);
    expect(points).toHaveLength(review.moves.length + 1);
    expect(points.filter((p) => p.key)).toHaveLength(review.moments.length);
    expect(points[TRAP + 1]).toMatchObject({ label: 'tricky', key: review.moments.includes(TRAP) });
    for (const i of review.moments) expect(points[i + 1]).toMatchObject({ label: review.moves[i].label, key: true });
  });
  it('finds the moves behind a label count', () => {
    for (const c of ['w', 'b'] as const) for (const [label, n] of Object.entries(review.sides[c].counts)) expect(labelPlies(review, label as 'best', c)).toHaveLength(n);
  });
  it('starts each phase once, in order', () => {
    const starts = phaseStarts(review);
    expect(starts[0]).toEqual({ ply: 0, name: 'Opening' });
    expect(starts.map((s) => s.ply)).toEqual([...starts.map((s) => s.ply)].sort((a, b) => a - b));
  });
  it('retries serious errors, or inaccuracies when there is nothing worse', () => {
    for (const i of retryable(review, 'w')) expect(['mistake', 'blunder', 'miss']).toContain(review.moves[i].label);
    const mild: GameReview = { ...review, moves: review.moves.map((m) => (m.color === 'w' && m.loss > 0.1 ? { ...m, label: 'inaccuracy' } : m)) };
    expect(retryable(mild, 'w').length).toBeGreaterThan(0);
    for (const i of retryable(mild, 'w')) expect(mild.moves[i].label).toBe('inaccuracy');
  });
  it('lists errors made short of time with the clock before the move', () => {
    const error = retryable(review, 'w')[0];
    const late: GameReview = { ...review, moves: review.moves.map((m) => ({ ...m, timePressure: m.index === error || m.label === 'best' })) };
    expect(pressureErrors(game, late)).toEqual([{ move: late.moves[error], left: game.moves[error - 2].clock }]);
  });
  it('teaches the side the reader played', () => {
    expect(studentSide(game, review)).toBe('b');
    expect(studentSide({ ...game, userColor: null }, review)).toBe(review.sides.w.accuracy <= review.sides.b.accuracy ? 'w' : 'b');
  });
});

describe('exercises', () => {
  it('asks for a better move than the one played', () => {
    const i = retryable(review, 'b')[0];
    const e = mistakeExercise(game, review, i);
    expect(e).toMatchObject({ kind: 'mistake', side: 'b', avoid: review.moves[i].uci, fen: review.positions[i].fen });
    expect(e.lines[0].pv[0]).toBe(review.moves[i].bestUci);
    expect(knownAnswer(e, e.lines[0].pv[0])).toEqual({ loss: 0, reply: e.lines[0].pv.slice(1) });
    expect(knownAnswer(e, 'a1a1')).toBeNull();
  });
  it('knows what the move from the game cost and how it is punished, without a search', () => {
    for (const i of retryable(review, 'b')) {
      const e = mistakeExercise(game, review, i);
      const known = knownAnswer(e, e.avoid!)!;
      expect(known.loss).toBe(review.moves[i].loss);
      expect(known.reply[0]).toBe(review.positions[i + 1].lines[0].pv[0]);
    }
    const trap = trapExercise(game, review, TRAP);
    const bait = knownAnswer(trap, trap.avoid!)!;
    expect(bait.loss).toBeGreaterThan(CLOSE_LOSS);
    expect(playUcis(trap.fen, [trap.avoid!, ...bait.reply])).toHaveLength(1 + bait.reply.length);
  });
  it('puts the trapped side on move', () => {
    const e = trapExercise(game, review, TRAP);
    expect(e).toMatchObject({ kind: 'trap', side: 'w', lastMove: { from: review.moves[TRAP].uci.slice(0, 2), to: review.moves[TRAP].uci.slice(2, 4) } });
    expect(e.avoid).toBe(review.moves[TRAP].trap!.replies[0].uci);
  });
  it('judges an answer by what it costs', () => {
    const e = mistakeExercise(game, review, retryable(review, 'b')[0]);
    expect(verdictFor(e, e.lines[0].pv[0], 0)).toBe('best');
    expect(verdictFor(e, 'a1a1', ACCEPT_LOSS)).toBe('right');
    expect(verdictFor(e, 'a1a1', CLOSE_LOSS)).toBe('close');
    expect(verdictFor(e, 'a1a1', 0.3)).toBe('wrong');
    // A missed mate in a won position costs next to nothing, and is still what the exercise is about.
    expect(verdictFor(e, e.avoid!, 0)).toBe('wrong');
    expect((['best', 'right', 'close', 'wrong'] as const).map(solved)).toEqual([true, true, false, false]);
  });
});

describe('the review board', () => {
  const s = () => useSession.getState();
  beforeEach(() => s().open(game, review));

  it('steps through the game and stops at both ends', () => {
    s().step(-1);
    expect(s().ply).toBe(0);
    s().step(3);
    expect(s().ply).toBe(3);
    s().goto(999);
    expect(s().ply).toBe(game.moves.length);
    expect(boardView(s()).fen).toBe(review.positions.at(-1)!.fen);
  });
  it('follows the game when the same move is played, and starts a line otherwise', () => {
    s().play(game.moves[0].uci);
    expect(s()).toMatchObject({ ply: 1, variation: null });
    s().play('e7e6');
    expect(s().variation).toMatchObject({ kind: 'explore', basePly: 1, at: 1 });
    s().play('d2d4');
    expect(s().variation!.moves.map((m) => m.san)).toEqual(['e6', 'd4']);
    s().step(-1);
    s().play('g1f3');
    expect(s().variation!.moves.map((m) => m.san)).toEqual(['e6', 'Nf3']);
  });
  it('comes back to the move that was on the board', () => {
    s().goto(12);
    s().showLine('line', 'Best line', 11, review.moves[11].bestLine);
    expect(s().ply).toBe(11);
    s().step(2);
    s().play('a2a3');
    s().leaveVariation();
    expect(s()).toMatchObject({ ply: 12, variation: null });
  });
  it('ignores illegal moves', () => {
    s().play('e2e5');
    expect(s()).toMatchObject({ ply: 0, variation: null });
  });
  it('visits the stops of a tour in order', () => {
    s().setMode('moments');
    const stops = review.moments.map((i) => i + 1);
    expect(s().ply).toBe(stops[0]);
    const seen = [s().ply];
    for (let i = 1; i < stops.length; i++) { s().tourStep(1); seen.push(s().ply); }
    expect(seen).toEqual(stops);
    s().tourStep(1);
    expect(s().ply).toBe(stops.at(-1));
    s().tourStep(-1);
    expect(s().ply).toBe(stops.at(-2));
  });
  it('opens Retry on the first mistake, seen from that side', () => {
    s().setMode('retry');
    const first = retryable(review, 'b')[0];
    expect(s()).toMatchObject({ mode: 'retry', ply: first, orientation: 'b', retry: { color: 'b', index: first } });
    s().startRetry(undefined, 'w');
    expect(s()).toMatchObject({ orientation: 'w', retry: { color: 'w', index: retryable(review, 'w')[0] } });
  });
});
