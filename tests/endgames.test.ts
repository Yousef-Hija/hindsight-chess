import { describe, expect, it } from 'vitest';
import { applyMove, inCheck, legalMoves, parseFen, type Position } from '@/core/chess/position';
import { ENDINGS } from '@/core/endgames/catalog';
import { isKnown, look, randomStart } from '@/core/endgames/play';
import { mateIn, tableOf, type Material } from '@/core/endgames/tables';

const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** A legal position with these men and this side to move. */
function scatter(men: string, turn: 'w' | 'b', rnd: () => number): Position {
  for (;;) {
    const board: string[] = new Array(64).fill('');
    for (const c of men) {
      let sq: number;
      do sq = Math.floor(rnd() * 64);
      while (board[sq] || (c === 'P' && (sq < 8 || sq > 55)));
      board[sq] = c;
    }
    const rows = Array.from({ length: 8 }, (_, i) => board.slice((7 - i) * 8, (8 - i) * 8).map((c) => c || '1').join('').replace(/1+/g, (e) => String(e.length)));
    const pos = parseFen(`${rows.join('/')} ${turn} - - 0 1`);
    const [w, k] = [board.indexOf('K'), board.indexOf('k')];
    const touching = Math.max(Math.abs((w % 8) - (k % 8)), Math.abs(Math.floor(w / 8) - Math.floor(k / 8))) < 2;
    // The side that is not to move may not be in check.
    if (!touching && !inCheck({ ...pos, turn: pos.turn ? 0 : 1 })) return pos;
  }
}

/** Every table with the longest way to its mate, as known from the tables that others have made. */
const LONGEST: [Material, number][] = [['Q', 10], ['R', 16], ['P', 28], ['RR', 7], ['QR', 6], ['BB', 19], ['BN', 33], ['Q r', 35], ['R b', 29], ['R n', 40]];

describe('endgame tables', () => {
  it.each(LONGEST)('know the longest way to every mate: %s', (m, n) => expect(tableOf(m).longest).toBe(n), 20_000);
  it.each(['KQk', 'KRk', 'KPk', 'KBBk', 'KRRk', 'KQRk', 'KBNk', 'KQkr', 'KRkb', 'KRkn'])('agree with the rules of chess: %s', (men) => {
    const rnd = dice(men.length * 7919 + men.charCodeAt(1) + men.charCodeAt(men.length - 1));
    let wins = 0;
    for (let i = 0; i < 1000; i++) {
      const pos = scatter(men, rnd() < 0.5 ? 'w' : 'b', rnd);
      const here = mateIn(pos);
      const after = legalMoves(pos).map((m) => mateIn(applyMove(pos, m)) ?? null);
      const won = after.filter((n): n is number => n !== null);
      if (here !== null) wins++;
      // White picks the shortest way, Black the longest, and one way out is enough for Black.
      if (pos.turn === 0) expect(here).toBe(won.length ? Math.min(...won) + 1 : null);
      else if (!after.length) expect(here).toBe(inCheck(pos) ? 0 : null);
      else expect(here).toBe(won.length === after.length ? Math.max(...won) : null);
    }
    expect(wins).toBeGreaterThan(100);
  }, 20_000);
  it('gives up where nobody can mate', () => {
    expect(mateIn(parseFen('8/8/4k3/8/8/2BK4/8/8 w - - 0 1'))).toBeNull();
    expect(mateIn(parseFen('8/8/4k3/8/8/2NK4/8/8 w - - 0 1'))).toBeNull();
    expect(mateIn(parseFen('8/8/4k3/8/8/3K4/8/8 w - - 0 1'))).toBeNull();
  });
  it('says so where it knows nothing', () => {
    expect(mateIn(parseFen('8/8/4k3/8/3PP3/3K4/8/8 w - - 0 1'))).toBeUndefined();
  });
});

describe('endings with a table', () => {
  it('promise nothing that the table denies', () => {
    for (const e of ENDINGS.filter((x) => isKnown(x, x.fen))) expect([e.id, look(e, e.fen).keeps]).toEqual([e.id, true]);
  });
  it.each(ENDINGS.filter((e) => e.random).map((e) => [e.id, e] as const))('start where their stage says: %s', (_, e) => {
    const rnd = dice(e.rating);
    for (const stage of e.random!.stages) {
      for (let i = 0; i < 12; i++) {
        const { fen, n } = randomStart(e, stage, rnd);
        const pos = parseFen(fen);
        expect(mateIn(pos)).toBe(n);
        expect(inCheck(pos)).toBe(false);
        if (e.goal === 'draw') expect(n).toBeNull();
        else expect(n! >= stage.from && n! <= stage.to).toBe(true);
        if (e.random!.single) expect(legalMoves(pos).filter((m) => (mateIn(applyMove(pos, m)) !== null) === (e.goal !== 'draw'))).toHaveLength(1);
      }
    }
  });
});
