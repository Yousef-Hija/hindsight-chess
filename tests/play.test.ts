import { describe, expect, it } from 'vitest';
import { START_FEN } from '@/core/chess/position';
import { addMoves, childrenOf, fenAt, newTree, onMainLine, pathTo, promoteNode, removeNode, ROOT } from '@/core/chess/tree';
import { FULL_STRENGTH, sampleMove, skillLevel, strengthFor, thinkTime } from '@/core/play/opponent';

describe('computer strength', () => {
  it('uses Maia for club level and below, then limited Stockfish, then the full engine', () => {
    expect(strengthFor(600)).toMatchObject({ kind: 'maia', level: 1100 });
    expect(strengthFor(1600)).toMatchObject({ kind: 'maia', level: 1500 });
    expect(strengthFor(2200)).toEqual({ kind: 'limited', level: skillLevel(2200) });
    expect(strengthFor(FULL_STRENGTH)).toEqual({ kind: 'full' });
  });

  it('plays looser the weaker it is', () => {
    const t = (r: number) => { const s = strengthFor(r); return s.kind === 'maia' ? s.temperature : 0; };
    expect(t(400)).toBeGreaterThan(t(800));
    expect(t(800)).toBeGreaterThan(t(1100));
  });

  it('samples in proportion to the policy and drops moves under the floor', () => {
    const policy = [{ uci: 'a', prob: 0.7 }, { uci: 'b', prob: 0.295 }, { uci: 'c', prob: 0.005 }];
    let n = 0;
    const seq = () => (n = (n + 0.137) % 1);
    const picks = Array.from({ length: 2000 }, () => sampleMove(policy, 1, 0.01, seq));
    expect(picks).not.toContain('c');
    expect(picks.filter((p) => p === 'a').length / 2000).toBeCloseTo(0.703, 1);
  });

  it('always has a move to play', () => {
    expect(sampleMove([{ uci: 'x', prob: 0.004 }], 1, 0.01, () => 0.999999)).toBe('x');
  });

  it('never thinks away its clock', () => {
    for (const remainingMs of [300, 2_000, 60_000, 1_800_000]) {
      const t = thinkTime({ remainingMs, incrementMs: 0, ply: 30, random: () => 1 });
      expect(t).toBeLessThanOrEqual(Math.max(120, remainingMs * 0.2));
      expect(t).toBeLessThanOrEqual(6000);
    }
  });
});

describe('analysis tree', () => {
  it('reuses moves, branches, promotes and removes', () => {
    const a = addMoves(newTree(START_FEN), ROOT, ['e2e4', 'e7e5', 'g1f3']);
    const e4 = childrenOf(a.tree, ROOT)[0];
    const again = addMoves(a.tree, ROOT, ['e2e4', 'e7e5']);
    expect(again.tree).toBe(a.tree);
    const b = addMoves(a.tree, e4, ['c7c5', 'g1f3']);
    expect(childrenOf(b.tree, e4)).toHaveLength(2);
    expect(onMainLine(b.tree, b.id)).toBe(false);
    const c = promoteNode(b.tree, b.id);
    expect(onMainLine(c, b.id)).toBe(true);
    expect(pathTo(c, b.id).map((n) => n.san)).toEqual(['e4', 'c5', 'Nf3']);
    const d = removeNode(c, childrenOf(c, e4)[0]);
    expect(pathTo(d, a.id).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(d.nodes[b.id]).toBeUndefined();
    expect(fenAt(d, ROOT)).toBe(START_FEN);
  });

  it('stops at an illegal move', () => {
    const { tree, id } = addMoves(newTree(START_FEN), ROOT, ['e2e4', 'e2e5', 'd7d5']);
    expect(pathTo(tree, id).map((n) => n.san)).toEqual(['e4']);
  });
});
