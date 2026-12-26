import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRADES, MOMENTS, RATING } from '@/config/classification';
import { START_FEN } from '@/core/chess/position';
import { gameFens } from '@/core/chess/replay';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { detectPhases } from '@/core/review/phase';
import { accuracyOf, estimateRating, gameAccuracy, gradeFor, isDefensive, isTactical, keyMoments, movesByArea, playedOnChesscom, sidesOf, timePressure } from '@/core/review/scores';
import type { GameReview, MoveReview, PositionEval } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

const at = (cp: number): PositionEval => ({ fen: START_FEN, depth: 14, asked: 14, multipv: 3, lines: [], score: { cp } });

/** A move with only what the scores look at. */
const move = (accuracy: number, o: Partial<MoveReview> = {}) => ({ accuracy, label: 'good', phase: 'opening', tactical: false, defensive: false, ...o }) as unknown as MoveReview;
const FIXTURES = ['club', 'opera', 'trap', 'brilliant'].map((name) =>
  JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview });

describe('game accuracy', () => {
  it('is an average that counts every error double', () => {
    expect(gameAccuracy([100, 100, 100])).toBe(100);
    expect(gameAccuracy([100, 90])).toBe(90);
    // Nine perfect moves and one that throws everything away: (9 * 100 - 100) / 10.
    expect(gameAccuracy([...Array<number>(9).fill(100), 0])).toBe(80);
  });
  it('stays between 0 and 100', () => {
    expect(gameAccuracy([30, 40])).toBe(0);
    expect(gameAccuracy([])).toBe(0);
  });
  it('leaves out moves without a choice', () => {
    const forced = move(100, { label: 'forced' });
    expect(accuracyOf([move(80), move(100), forced, forced])).toBe(80);
    expect(accuracyOf([forced])).toBe(100);
    expect(accuracyOf([])).toBe(0);
    expect(movesByArea([move(80), forced]).opening).toHaveLength(1);
  });
  it('counts book moves as perfect', () => {
    for (const { review } of FIXTURES) for (const m of review.moves) if (m.label === 'book') expect(m.accuracy).toBe(100);
  });
  it('lies between the scores of the phases', () => {
    let compared = 0;
    for (const { game, review } of FIXTURES) {
      for (const side of Object.values(sidesOf(game, review.moves))) {
        const phases = [side.areas.opening, side.areas.middlegame, side.areas.endgame].filter((a) => a.moves > 0);
        if (phases.some((a) => a.accuracy === null)) continue;
        expect(side.accuracy).toBeGreaterThanOrEqual(Math.min(...phases.map((a) => a.accuracy!)) - 1e-6);
        expect(side.accuracy).toBeLessThanOrEqual(Math.max(...phases.map((a) => a.accuracy!)) + 1e-6);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(4);
  });
});

describe('grades and rating', () => {
  it('covers 0 to 100 in falling order', () => {
    expect(GRADES.at(-1)![1]).toBe(0);
    expect(GRADES.map(([, v]) => v)).toEqual([...GRADES.map(([, v]) => v)].sort((a, b) => b - a));
    expect(gradeFor(99)).toBe('A+');
    expect(gradeFor(0)).toBe('F');
    for (let a = 0; a <= 100; a += 0.1) expect(gradeFor(a)).toBe(gradeFor(Number(a.toFixed(0))));
  });
  it('rises with accuracy and stays in range', () => {
    const at = (a: number) => estimateRating(a, 40, 1500)!;
    for (let a = 10; a < 100; a += 5) expect(at(a + 5)).toBeGreaterThanOrEqual(at(a));
    expect(at(0)).toBeGreaterThanOrEqual(RATING.min);
    expect(at(100)).toBeLessThanOrEqual(RATING.max);
  });
  it('leans on the known rating in short games and says nothing about tiny ones', () => {
    expect(estimateRating(99, 3, 1200)).toBeNull();
    expect(Math.abs(estimateRating(99, 8, 1200)! - 1200)).toBeLessThan(Math.abs(estimateRating(99, 60, 1200)! - 1200));
  });
  it('gives a usual game the rating of the player', () => {
    for (const usual of Object.values(RATING.usual)) {
      const onChesscom = usual === RATING.usual.chesscom;
      for (const [rating, accuracy] of usual) if (rating >= RATING.min) expect(Math.abs(estimateRating(accuracy, 60, rating, onChesscom)! - rating)).toBeLessThanOrEqual(25);
      // Stronger players usually score higher.
      for (const at of [0, 1] as const) expect(usual.map((p) => p[at])).toEqual([...usual.map((p) => p[at])].sort((a, b) => a - b));
    }
  });
  it('matches the game ratings Chess.com gave to a real game', () => {
    expect([estimateRating(71.0, 61, 594, true), estimateRating(65.2, 63, 608, true)]).toEqual([1000, 650]);
  });
  it('never strays without limit from the known rating', () => {
    for (const rating of [600, 1500, 2400]) for (const accuracy of [0, 40, 100]) {
      expect(Math.abs(estimateRating(accuracy, 1e6, rating, true)! - rating)).toBeLessThanOrEqual(RATING.reach);
    }
    expect([estimateRating(0, 40, 200, true), estimateRating(100, 60, 3400, true)]).toEqual([RATING.min, RATING.max]);
  });
  it('goes by accuracy alone when nobody knows the rating', () => {
    const [low, high] = [RATING.usual.other[1], RATING.usual.other.at(-2)!];
    expect(Math.abs(estimateRating(low[1], 1e6, null)! - low[0])).toBeLessThanOrEqual(25);
    expect(Math.abs(estimateRating(high[1], 1e6, null)! - high[0])).toBeLessThanOrEqual(25);
  });
  it('knows a game from Chess.com by its source, its site or its link', () => {
    const from = (o: Partial<GameRecord>) => playedOnChesscom({ source: 'file', headers: {}, ...o });
    expect([from({ source: 'chesscom' }), from({ headers: { Site: 'Chess.com' } }), from({ url: 'https://www.chess.com/game/live/1' })]).toEqual([true, true, true]);
    expect([from({}), from({ source: 'lichess', headers: { Site: 'https://lichess.org/abcdefgh' } }), from({ headers: { Site: 'https://mychess.com' } })]).toEqual([false, false, false]);
  });
});

describe('phases', () => {
  const phases = (moves: string) => {
    const game = toRecord(parsePgn(moves)[0], 'sample');
    const fens = gameFens(game);
    return detectPhases(fens, fens.map(() => false));
  };
  it('goes from opening to middlegame and never back', () => {
    const p = phases('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 h6 7. Bh4 Be6 8. Qd2 Qd7 *');
    expect(p[0]).toBe('opening');
    expect(p[6]).toBe('opening');
    expect(p.at(-1)).toBe('middlegame');
    expect(p.join()).toMatch(/^(opening,?)+(middlegame,?)+$/);
  });
  it('knows an endgame when it starts in one', () => {
    expect(detectPhases(['8/5k2/8/3p4/3P4/8/5K2/8 w - - 0 1'], [false])).toEqual(['endgame']);
    expect(detectPhases(['3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'], [false])).toEqual(['endgame']);
    expect(detectPhases(['3qr1k1/5ppp/8/8/8/8/5PPP/3QR1K1 w - - 0 1'], [false])).toEqual(['middlegame']);
  });
  it('stays in the opening while the game is in theory', () => {
    const game = toRecord(parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6 5. d3 d6 6. Bg5 *')[0], 'sample');
    const fens = gameFens(game);
    expect(detectPhases(fens, fens.map(() => true)).at(-1)).toBe('opening');
  });
});

describe('areas and moments', () => {
  it('sees a tactic when one move wins material the others do not', () => {
    const e: PositionEval = { ...at(400), lines: [400, 380, 0].map((cp) => ({ score: { cp }, depth: 14, pv: ['e2e4'] })) };
    expect(isTactical(e, 'w', 0.0036, true)).toBe(true);
    expect(isTactical(e, 'w', 0.0036, false)).toBe(false);
    expect(isTactical({ ...e, lines: e.lines.map((l) => ({ ...l, score: { cp: 400 } })) }, 'w', 0.0036, true)).toBe(false);
  });
  it('calls it defense when threatened or worse, not when lost', () => {
    expect(isDefensive(0.5, true)).toBe(true);
    expect(isDefensive(0.35, false)).toBe(true);
    expect(isDefensive(0.6, false)).toBe(false);
    expect(isDefensive(0.03, true)).toBe(false);
  });
  it('knows time pressure from the clock before the move', () => {
    const game = toRecord(parsePgn('[TimeControl "300"]\n\n1. e4 { [%clk 0:05:00] } e5 { [%clk 0:05:00] } 2. Nf3 { [%clk 0:00:25] } Nc6 { [%clk 0:04:00] } 3. Bb5 { [%clk 0:00:20] } a6 { [%clk 0:03:50] } *')[0], 'sample');
    expect([0, 1, 2, 3, 4, 5].map((i) => timePressure(game, i))).toEqual([false, false, false, false, true, false]);
    expect(timePressure({ ...game, timeControl: { ...game.timeControl, base: null } }, 4)).toBe(false);
  });
  it('picks a limited number of moments in game order', () => {
    const at = (index: number, label: string, loss: number, before = 0.5) => ({ index, label, loss, before, after: before - loss }) as unknown as MoveReview;
    const many = Array.from({ length: 40 }, (_, i) => at(i, i % 3 ? 'mistake' : 'blunder', 0.15 + (i % 7) / 50));
    const picked = keyMoments([...many, at(40, 'brilliant', 0), at(41, 'best', 0)]);
    expect(picked).toHaveLength(MOMENTS.max);
    expect(picked).toEqual([...picked].sort((a, b) => a - b));
    expect(picked).toContain(40);
    expect(picked).not.toContain(41);
  });
});
