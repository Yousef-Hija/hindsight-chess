import { afterAll, describe, expect, it } from 'vitest';
import { scoreValue } from '@/core/engine/uci';
import { LIMITED_LINES, limitedDepth, pickLimited, skillLevel } from '@/core/play/opponent';
import { nodeEngine, nodePool } from '../scripts/lib/node-engine';

const engine = nodeEngine();
const pool = nodePool(3);
afterAll(() => {
  engine.dispose();
  pool.dispose();
});

describe('Stockfish', () => {
  it('reports mates from White\'s side, whoever is to move', async () => {
    const white = await engine.search({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', depth: 10, multipv: 3 });
    expect(white.score).toEqual({ mate: 1 });
    expect(white.lines[0].pv[0]).toBe('d1d8');
    const black = await engine.search({ fen: '3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', depth: 10, multipv: 3 });
    expect(black.score).toEqual({ mate: -1 });
    // White to move and already losing to a forced mate.
    const losing = await engine.search({ fen: '7k/8/8/8/8/1r6/r7/7K w - - 0 1', depth: 12, multipv: 3 });
    expect(losing.score.mate).toBeLessThan(0);
  });

  it('orders lines best first for the side to move', async () => {
    const e = await engine.search({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', depth: 12, multipv: 3 });
    expect(e.lines).toHaveLength(3);
    const v = e.lines.map((l) => scoreValue(l.score, 'b'));
    expect(v).toEqual([...v].sort((a, b) => b - a));
  });

  it('returns fewer lines when there are fewer moves', async () => {
    const e = await engine.search({ fen: '7k/8/8/8/8/8/6q1/7K w - - 0 1', depth: 8, multipv: 3 });
    expect(e.lines).toHaveLength(1);
  });

  it('stops at a time cap and when cancelled', async () => {
    const t = performance.now();
    const capped = await engine.search({ fen: 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 2 8', depth: 40, multipv: 3, capMs: 400 });
    expect(performance.now() - t).toBeLessThan(3000);
    expect(capped.depth).toBeGreaterThan(5);
    expect(capped.depth).toBeLessThan(40);
    const control = new AbortController();
    setTimeout(() => control.abort(), 100);
    await expect(engine.search({ fen: capped.fen, depth: 40, multipv: 3, signal: control.signal })).rejects.toMatchObject({ name: 'AbortError' });
    // Still usable afterwards.
    await expect(engine.search({ fen: capped.fen, depth: 6, multipv: 1 })).resolves.toMatchObject({ multipv: 1 });
  });

  it('restricts a search to chosen moves', async () => {
    const e = await engine.search({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', depth: 8, multipv: 2, searchMoves: ['g1f1', 'd1a1'] });
    expect(e.lines.map((l) => l.pv[0]).sort()).toEqual(['d1a1', 'g1f1']);
  });

  it('runs a pool in parallel', async () => {
    const fens = ['8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', '8/5k2/8/8/8/8/R7/K7 w - - 0 1', '8/8/8/8/8/5k2/6p1/6K1 b - - 0 1'];
    const out = await Promise.all(fens.map((fen) => pool.run({ fen, depth: 14, multipv: 2 })));
    expect(out.map((e) => e.fen)).toEqual(fens);
  });

  it('limits its strength for play', async () => {
    const level = skillLevel(2100);
    const e = await engine.search({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', depth: limitedDepth(level), multipv: LIMITED_LINES });
    expect(e.depth).toBe(5);
    const uci = pickLimited(e.lines.map((l) => ({ uci: l.pv[0], value: scoreValue(l.score, 'b') })), level, Math.random);
    expect(e.lines.map((l) => l.pv[0])).toContain(uci);
  });

  it('knows from the moves of a game what would repeat the position', async () => {
    // White is a rook up, but the knights have gone back and forth twice: going back once more is a draw.
    const fen = '4k1n1/8/8/8/8/8/8/R3K1N1 w Q - 0 1';
    const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6h5', 'a1b1', 'h5f6'];
    const back = { fen: '4k3/8/5n2/8/8/8/8/1R2K1N1 w - - 10 6', depth: 10, multipv: 1 };
    expect((await engine.search({ ...back, path: { fen, moves } })).score.cp).toBeGreaterThan(200);
    const third = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'];
    const e = await engine.search({ fen: '4k3/8/5n2/8/8/8/8/R3K1N1 b Q - 7 4', path: { fen, moves: third }, depth: 8, multipv: 1, searchMoves: ['f6g8'] });
    expect(e.score).toEqual({ cp: 0 });
  });
});
