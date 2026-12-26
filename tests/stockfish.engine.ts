import { afterAll, describe, expect, it } from 'vitest';
import { scoreValue } from '@/core/engine/uci';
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
    const weak = nodeEngine();
    await weak.ready();
    weak.setOption('UCI_LimitStrength', true);
    weak.setOption('UCI_Elo', 2000);
    const uci = await weak.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5'], 'movetime 100');
    expect(uci).toMatch(/^[a-h][1-8][a-h][1-8]/);
    weak.dispose();
  });
});
