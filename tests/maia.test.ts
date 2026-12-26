import { beforeAll, describe, expect, it } from 'vitest';
import { parseFen, START_FEN, uciToMove } from '@/core/chess/position';
import { playUcis } from '@/core/chess/replay';
import { decodePolicy, encodePlanes, policyIndex } from '@/core/maia/encode';
import { nearestLevel } from '@/core/maia/predictor';
import { NodeMaia } from '../scripts/lib/node-data';

const after = (...ucis: string[]): string[] => [START_FEN, ...playUcis(START_FEN, ucis).map((m) => m.fen)];

describe('Maia encoding', () => {
  it('always shows the board from the mover\'s side', () => {
    const planes = encodePlanes(after('e2e4'));
    // Plane 0 holds the mover's pawns. Black's pawns sit on rank 7 and are mirrored to rank 2.
    const pawns = [...planes.slice(0, 64)].flatMap((v, i) => (v ? [i] : []));
    expect(pawns).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
    // Plane 6 holds the opponent's pawns, with e4 seen as e5.
    expect(planes[6 * 64 + 36]).toBe(1);
  });

  it('gives a move the same index for either colour', () => {
    const white = parseFen(START_FEN);
    const black = parseFen(after('e2e4')[1]);
    expect(policyIndex(white, uciToMove('g1f3'))).toBe(policyIndex(black, uciToMove('g8f6')));
    expect(policyIndex(white, uciToMove('e2e4'))).toBe(policyIndex(black, uciToMove('e7e5')));
  });

  it('gives every legal move its own index, promotions included', () => {
    const pos = parseFen('1n5k/P7/8/8/8/8/8/K7 w - - 0 1');
    const moves = ['a7a8q', 'a7a8r', 'a7a8b', 'a7a8n', 'a7b8q', 'a7b8r', 'a7b8b', 'a7b8n', 'a1a2', 'a1b1', 'a1b2'];
    const ids = moves.map((m) => policyIndex(pos, uciToMove(m)));
    expect(new Set(ids).size).toBe(moves.length);
    expect(ids.every((i) => i >= 0 && i < 80 * 64)).toBe(true);
  });

  it('turns outputs into probabilities over legal moves', () => {
    const list = decodePolicy(new Float32Array(80 * 64), START_FEN);
    expect(list).toHaveLength(20);
    expect(list.reduce((s, m) => s + m.prob, 0)).toBeCloseTo(1, 6);
  });

  it('picks the nearest network for a rating', () => {
    expect([800, 1290, 1350, 1650, 1750, 2600].map(nearestLevel)).toEqual([1100, 1100, 1500, 1500, 1900, 1900]);
  });
});

describe('Maia predictions', () => {
  const maia = new NodeMaia();
  beforeAll(() => maia.predict([START_FEN], 1100));

  it('opens like a person', async () => {
    const top = (await maia.predict([START_FEN], 1500)).slice(0, 2).map((m) => m.uci);
    expect(top).toContain('e2e4');
    expect(top).toContain('d2d4');
  });

  it('expects the natural recapture', async () => {
    const list = await maia.predict(after('e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4'), 1500);
    expect(list[0].uci).toBe('f3d4');
    expect(list[0].prob).toBeGreaterThan(0.5);
  });

  it('expects beginners to miss the four-move mate more often than club players', async () => {
    const fens = after('e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5');
    const blunder = async (rating: number) => (await maia.predict(fens, rating)).find((m) => m.uci === 'g8f6')!.prob;
    expect(await blunder(1100)).toBeGreaterThan(0.04);
    expect(await blunder(1100)).toBeGreaterThan(2 * (await blunder(1500)));
  });
});
