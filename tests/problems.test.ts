import { describe, expect, it } from 'vitest';
import { legalMoves, moveToUci, parseFen } from '@/core/chess/position';
import { Arena, type Twist } from '@/core/problems/rules';
import { Force, helpLines, seriesLines } from '@/core/problems/solve';

/** The same numbers every time. */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A position with these men anywhere, in which nobody is in check. */
function scatter(men: string, rnd: () => number, twist: Twist = {}, files = 8, ranks = 8): string {
  for (;;) {
    const board: string[] = new Array(files * ranks).fill('');
    for (const c of men) {
      let sq: number;
      do sq = Math.floor(rnd() * board.length);
      while (board[sq] || (c.toLowerCase() === 'p' && (sq < files || sq >= files * (ranks - 1))));
      board[sq] = c;
    }
    const rows = Array.from({ length: ranks }, (_, i) => board.slice((ranks - 1 - i) * files, (ranks - i) * files).map((c) => c || '1').join('').replace(/1+/g, (e) => String(e.length)));
    const fen = `${rows.join('/')} ${rnd() < 0.5 ? 'w' : 'b'} - - 0 1`;
    const a = new Arena(fen, twist);
    if (!a.inCheck(0) && !a.inCheck(1)) return fen;
  }
}

const play = (a: Arena, ...moves: string[]): string[] => moves.map((uci) => { const m = a.read(uci); if (m === null) throw new Error(`${uci} is not legal`); const san = a.san(m); a.play(m); return san; });
const names = (a: Arena, list: number[]): string[] => list.map((m) => a.uci(m)).sort();

describe('rules of problems', () => {
  it('agrees with the usual rules, two moves deep', () => {
    const rnd = dice(11);
    for (let i = 0; i < 150; i++) {
      const fen = scatter('KQRBNPPPkqrbnppp', rnd);
      const a = new Arena(fen);
      expect(names(a, a.legal()), fen).toEqual(legalMoves(parseFen(fen)).map(moveToUci).sort());
      for (const m of a.legal().slice(0, 12)) {
        const before = a.fen();
        const u = a.play(m);
        const next = a.fen();
        expect(names(a, a.legal()), next).toEqual(legalMoves(parseFen(next)).map(moveToUci).sort());
        a.undo(u);
        expect(a.fen()).toBe(before);
      }
    }
  });
  it('finds the same moves by the short way and by the long one', () => {
    const rnd = dice(5);
    for (let i = 0; i < 200; i++) {
      const fen = scatter('KQRBNPPPkqrbnppp', rnd);
      const short = new Arena(fen);
      // A camel far from everything switches to the general code, which then has to find the same moves for the others.
      const long = new Arena(fen);
      (long as unknown as { plain: boolean }).plain = false;
      expect(names(long, long.legal())).toEqual(names(short, short.legal()));
      expect(long.inCheck()).toBe(short.inCheck());
    }
  });
  it('takes back every move of every rule', () => {
    const rnd = dice(3);
    const twists: Twist[] = [{}, { circe: true }, { andernach: true }, { madrasi: true }, { grid: true }, { cylinder: true }];
    for (const twist of twists) {
      for (let i = 0; i < 40; i++) {
        const a = new Arena(scatter('KQRNPPGHkqrbnppgcl', rnd, twist), twist);
        const [fen, kings] = [a.fen(), String(a.king)];
        const walk = (left: number): void => {
          for (const m of a.legal()) {
            const u = a.play(m);
            if (left) walk(left - 1);
            a.undo(u);
          }
        };
        walk(1);
        expect([a.fen(), String(a.king)]).toEqual([fen, kings]);
      }
    }
  });
  it('moves the fairy pieces', () => {
    const moves = (fen: string, from: string, twist?: Twist) => { const a = new Arena(fen, twist); return a.legal().filter((m) => a.uci(m).startsWith(from)).map((m) => a.uci(m).slice(2)).sort(); };
    // A grasshopper leaps over the first piece of a line and lands right behind it.
    expect(moves('k7/8/8/3p4/8/8/3G1P1p/K7 w - - 0 1', 'd2')).toEqual(['d6', 'g2']);
    // A nightrider goes on with the same leap.
    expect(moves('8/8/8/8/8/8/8/KH5k w - - 0 1', 'b1')).toEqual(['a3', 'c3', 'd2', 'd5', 'e7', 'f3', 'h4']);
    expect(moves('8/8/8/8/3L4/8/8/K6k w - - 0 1', 'd4')).toEqual(['a3', 'a5', 'c1', 'c7', 'e1', 'e7', 'g3', 'g5']);
    expect(moves('8/8/8/8/3Z4/8/8/K6k w - - 0 1', 'd4')).toEqual(['a2', 'a6', 'b1', 'b7', 'f1', 'f7', 'g2', 'g6']);
    expect(moves('7K/8/8/8/8/1p6/1p6/Cr5k w - - 0 1', 'a1')).toEqual(['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'b1', 'b3', 'c2']);
  });
  it('knows the special rules', () => {
    // Circe: the rook comes back on the corner of the colour on which it was taken.
    const circe = new Arena('4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1', { circe: true });
    expect(play(circe, 'c3d5')).toEqual(['Nxd5 (Ra8)']);
    expect(circe.fen()).toBe('r3k3/8/8/3N4/8/8/8/4K3 b - - 0 1');
    // Andernach: who takes changes sides.
    const andernach = new Arena('4k3/8/8/3r4/8/2N5/8/4K3 w - - 0 1', { andernach: true });
    play(andernach, 'c3d5');
    expect(andernach.fen()).toBe('4k3/8/8/3n4/8/8/8/4K3 b - - 0 1');
    // Madrasi: rooks that see each other can't move, and give no check.
    const madrasi = new Arena('3rk3/8/8/8/8/8/8/3RK3 w - - 0 1', { madrasi: true });
    expect(madrasi.legal().every((m) => madrasi.uci(m).startsWith('e1'))).toBe(true);
    // Grid: the king is safe from a rook in his own field.
    expect(new Arena('8/8/8/8/8/8/8/kR5K b - - 0 1', { grid: true }).inCheck()).toBe(false);
    expect(new Arena('8/8/8/8/8/8/8/k1R4K b - - 0 1', { grid: true }).inCheck()).toBe(true);
    // Cylinder: the rook goes around the edge, and a move that works both ways counts once.
    const cylinder = new Arena('8/8/8/8/8/8/1P6/RP5k b - - 0 1', { cylinder: true });
    expect(cylinder.inCheck()).toBe(true);
    const rook = new Arena('8/8/8/k7/8/8/7K/R7 w - - 0 1', { cylinder: true });
    expect(rook.legal().filter((m) => rook.uci(m) === 'a1e1')).toHaveLength(1);
  });
  it('plays on small boards', () => {
    const a = new Arena('k3/4/4/4/P3/K3 w - - 0 1');
    expect([a.shape.files, a.shape.ranks]).toEqual([4, 6]);
    expect(names(a, a.legal())).toEqual(['a1b1', 'a1b2', 'a2a3']);
  });
});

const keys = (fen: string, n: number, kind: 'direct' | 'self' | 'reflex' = 'direct', twist?: Twist) => {
  const a = new Arena(fen, twist);
  const f = new Force(a, kind);
  return { shorter: f.wins(n - 1), keys: f.winning(n).map((m) => a.san(m)) };
};

describe('solving', () => {
  it('finds the only key of famous problems', () => {
    // Morphy, 1856.
    expect(keys('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', 2)).toEqual({ shorter: false, keys: ['Ra6'] });
  });
  it('names the reply that refutes a try', () => {
    const a = new Arena('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1');
    const f = new Force(a, 'direct');
    a.play(a.read('a1a7')!);
    expect(f.refutations(1).map((m) => a.san(m))).toEqual(['Bxa7']);
  });
  it('knows that stalemate is no mate', () => {
    const a = new Arena('k7/8/2K5/8/8/8/8/1Q6 w - - 0 1');
    expect(new Force(a, 'direct').winning(1).map((m) => a.san(m)).sort()).toEqual(['Qb7#']);
    expect(new Force(a, 'direct', 'stalemate').winning(1).map((m) => a.san(m)).sort()).toEqual(['Qb6']);
  });
  it('lists what both sides can do together', () => {
    const a = new Arena('5k2/8/6K1/8/8/8/8/R7 b - - 0 1');
    expect(helpLines(a, 2, 'mate').map((l) => play(a, ...l.map((m) => a.uci(m))).join(' '))).toEqual(['Kg8 Ra8#']);
  });
  it('gives no check before the end of a series', () => {
    const a = new Arena('k7/8/1K6/8/8/8/8/7R w - - 0 1');
    expect(seriesLines(a, 1, 'direct', 'mate').map((l) => a.uci(l[0]))).toEqual(['h1h8']);
    const first = seriesLines(a, 2, 'direct', 'mate').map((l) => a.uci(l[0]));
    expect(first.length).toBeGreaterThan(5);
    // Checks at once, so it can't come first although the mate would still be there.
    expect(first).not.toContain('h1a1');
  });
});
