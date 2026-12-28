// Opponents with a character: how they choose, and what they say during a game.
import { describe, expect, it } from 'vitest';
import { START_FEN } from '@/core/chess/position';
import { gameFens } from '@/core/chess/replay';
import { Phrases } from '@/core/coach/phrases';
import { COACH_ORDER, VOICES, type TableMoment } from '@/core/coach/voices';
import { appeal, FULL_STRENGTH, limitedDepth, pickLimited, rivalIn, rivalName, sampleMove, skillLevel } from '@/core/play/opponent';
import { tableEvent, TableTalk, type TableEvent } from '@/core/play/table';
import type { PositionEval } from '@/core/review/types';
import type { GameMove } from '@/core/types';

const TASTE = { attack: 1, trade: 1, pawns: 1 };
const play = (text: string): GameMove[] => text.split(' ').map((m) => { const [san, uci] = m.split('/'); return { san, uci }; });
const seen = (cp: number, best: string, second: number | null = null): PositionEval => ({
  score: { cp }, depth: 11, lines: [{ score: { cp }, pv: [best] }, ...(second === null ? [] : [{ score: { cp: second }, pv: ['a2a3'] }])],
}) as unknown as PositionEval;

describe('taste', () => {
  it('likes a check, a capture and a move towards the king', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 4';
    expect(appeal(fen, 'f3f7', { ...TASTE, trade: 0, pawns: 0 })).toBeGreaterThan(appeal(fen, 'b1c3', { ...TASTE, trade: 0, pawns: 0 }) + 0.5);
  });
  it('knows a trade from a gift', () => {
    const trade = 'rnb1kbnr/ppp1pppp/8/3q4/8/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 3';
    // The queen takes a pawn that is guarded: no trade.
    expect(appeal(trade, 'd5d2', { attack: 0, trade: 1, pawns: 0 })).toBe(0);
    expect(appeal('3rk3/8/8/8/3r4/8/8/3RK3 w - - 0 1', 'd1d4', { attack: 0, trade: 1, pawns: 0 })).toBe(1);
    expect(appeal('4k3/8/8/8/3r4/8/8/3RK3 w - - 0 1', 'd1d4', { attack: 0, trade: 1, pawns: 0 })).toBe(0);
  });
  it('is about ordinary moves in every position of a game', () => {
    const moves = play('e4/e2e4 e5/e7e5 Nf3/g1f3 Nc6/b8c6 Bb5/f1b5 a6/a7a6 Bxc6/b5c6 dxc6/d7c6 O-O/e1g1');
    const fens = gameFens({ initialFen: START_FEN, moves });
    moves.forEach((m, i) => { for (const id of COACH_ORDER) expect(Math.abs(appeal(fens[i], m.uci, VOICES[id].taste))).toBeLessThan(4); });
  });
});

describe('a limited engine', () => {
  it('follows Stockfish from rating to level', () => {
    expect(skillLevel(1320)).toBe(0);
    expect(skillLevel(3190)).toBeCloseTo(18.4, 1);
    for (let r = 2000; r < 3100; r += 100) expect(skillLevel(r + 100)).toBeGreaterThan(skillLevel(r));
    expect(limitedDepth(skillLevel(2100))).toBe(5);
  });
  const lines = [{ uci: 'e2e4', value: 60 }, { uci: 'd2d4', value: 50 }, { uci: 'a2a3', value: 0 }, { uci: 'g2g4', value: -200 }];
  const share = (level: number, uci: string, lean?: (uci: string) => number) => {
    const deal = new Phrases('dice');
    let n = 0;
    for (let i = 0; i < 2000; i++) if (pickLimited(lines, level, () => deal.next(), lean) === uci) n++;
    return n / 2000;
  };
  it('finds the best move more often the stronger it is', () => {
    expect(share(18, 'e2e4')).toBeGreaterThan(share(3, 'e2e4'));
    expect(share(18, 'a2a3')).toBeLessThan(0.1);
  });
  it('follows its taste between moves that are about as good', () => {
    const fond = (uci: string) => (uci === 'd2d4' ? 20 : 0);
    expect(share(6, 'd2d4', fond)).toBeGreaterThan(share(6, 'd2d4') + 0.1);
  });
  it('takes a queen, not a bishop, unless a bishop is best', () => {
    const promote = [{ uci: 'b2a1q', value: 900 }, { uci: 'b2a1b', value: 890 }, { uci: 'b2a1r', value: 890 }];
    const deal = new Phrases('queen');
    for (let i = 0; i < 200; i++) expect(pickLimited(promote, 0, () => deal.next())).toBe('b2a1q');
    expect(pickLimited([{ uci: 'g7g8n', value: 900 }, { uci: 'g7g8q', value: 0 }], 18, () => 0)).toBe('g7g8n');
    for (let i = 0; i < 200; i++) expect(sampleMove([{ uci: 'b2a1q', prob: 0.6 }, { uci: 'b2a1n', prob: 0.4 }], 2, 0.01, () => deal.next())).toBe('b2a1q');
  });
});

describe('what a game remembers of its opponent', () => {
  it('is a name', () => {
    expect(rivalName({ rival: 'velvet', strength: FULL_STRENGTH })).toBe('Velvet');
    expect(rivalName({ rival: null, strength: 1500 })).toBe('Computer (1500)');
    expect(rivalName({ rival: null, strength: FULL_STRENGTH })).toBe('Computer (Full strength)');
  });
  it('and leads back to the coach, but only in games that were played here', () => {
    const game = { source: 'played' as const, userColor: 'w' as const, white: { name: 'You', rating: null }, black: { name: 'Dash', rating: 2100 } };
    expect(rivalIn(game, 'b')).toBe('dash');
    expect(rivalIn(game, 'w')).toBeNull();
    expect(rivalIn({ ...game, source: 'chesscom' }, 'b')).toBeNull();
    expect(rivalIn({ ...game, black: { name: 'Computer (1500)', rating: 1500 } }, 'b')).toBeNull();
  });
});

describe('a move, seen by the opponent', () => {
  const moves = play('e4/e2e4 e5/e7e5 Nf3/g1f3 Nc6/b8c6 Bb5/f1b5 a6/a7a6 Bxc6/b5c6 dxc6/d7c6');
  it('tells whose it was, what was taken, and whether it only took back', () => {
    expect(tableEvent({ initialFen: START_FEN, moves: moves.slice(0, 7) }, 'b', null, null)).toEqual({ ply: 7, mine: false, check: false, taken: 3, recapture: false, before: null, after: null, alone: null });
    expect(tableEvent({ initialFen: START_FEN, moves }, 'b', null, null)).toMatchObject({ ply: 8, mine: true, taken: 3, recapture: true });
  });
  it('counts the points of the one who moved', () => {
    const blunder = tableEvent({ initialFen: START_FEN, moves: moves.slice(0, 1) }, 'b', seen(30, 'd2d4', 25), seen(-500, 'd7d5'));
    expect(blunder.before! - blunder.after!).toBeGreaterThan(0.3);
    expect(blunder.alone).toBeNull();
    const only = tableEvent({ initialFen: START_FEN, moves: moves.slice(0, 1) }, 'b', seen(30, 'e2e4', -400), seen(30, 'e7e5'));
    expect(only.alone).toBeGreaterThan(0.2);
  });
  it('counts a pawn taken in passing', () => {
    const passing = play('exd6/e5d6');
    expect(tableEvent({ initialFen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', moves: passing }, 'b', null, null).taken).toBe(1);
  });
});

describe('talk at the board', () => {
  const quiet: TableEvent = { ply: 1, mine: true, check: false, taken: 0, recapture: false, before: 0.5, after: 0.5, alone: null };
  const said = (talk: TableTalk, e: Partial<TableEvent>) => talk.on({ ...quiet, ...e });
  const from = (moment: TableMoment, text: string | null, id: keyof typeof VOICES = 'velvet') => VOICES[id].table[moment].includes(text ?? '');

  it('comes with a blunder and with a move that was the only good one', () => {
    const talk = new TableTalk(VOICES.velvet, 'a');
    expect(from('theyBlunder', said(talk, { ply: 3, mine: false, before: 0.6, after: 0.2 }))).toBe(true);
    expect(from('theyShine', said(talk, { ply: 5, mine: false, before: 0.6, after: 0.6, alone: 0.4 }))).toBe(true);
    expect(said(talk, { ply: 7, mine: false, before: 0.6, after: 0.6, alone: 0.4, recapture: true })).toBeNull();
  });
  it('says once that the game is as good as won, until that changes', () => {
    const talk = new TableTalk(VOICES.velvet, 'b');
    expect(from('ahead', said(talk, { ply: 10, after: 0.9 }))).toBe(true);
    expect(from('ahead', said(talk, { ply: 12, after: 0.92 }))).toBe(false);
    said(talk, { ply: 14, after: 0.5 });
    expect(from('ahead', said(talk, { ply: 20, after: 0.95 }))).toBe(true);
    expect(from('behind', said(talk, { ply: 26, after: 0.05 }))).toBe(true);
  });
  it('leaves room between remarks that could as well be left out', () => {
    for (const id of COACH_ORDER) {
      const talk = new TableTalk(VOICES[id], `room ${id}`);
      let last = 0;
      let spoke = 0;
      for (let ply = 1; ply <= 200; ply++) {
        if (!said(talk, { ply, mine: ply % 2 === 0, check: ply % 3 === 0, taken: ply % 5 ? 0 : 3 })) continue;
        expect(ply - last).toBeGreaterThanOrEqual(4);
        last = ply;
        spoke++;
      }
      expect(spoke, id).toBeGreaterThan(8);
    }
  });
  it('grows impatient once in a while, and not in the opening', () => {
    const talk = new TableTalk(VOICES.dash, 'c');
    expect(talk.idle(2)).toBeNull();
    expect(from('slow', talk.idle(20), 'dash')).toBe(true);
    expect(talk.idle(24)).toBeNull();
    expect(talk.idle(40)).not.toBeNull();
    expect(from('takeback', talk.rewind(10), 'dash')).toBe(true);
  });
  it('has the next remarks at hand before they are needed', () => {
    const talk = new TableTalk(VOICES.bravo, 'd');
    const ready = talk.likely();
    expect(ready).toContain(talk.say('theyBlunder'));
  });
  it('has whole sentences for every moment, says nothing twice, and never gives a move away', () => {
    for (const id of COACH_ORDER) for (const [moment, lines] of Object.entries(VOICES[id].table)) {
      expect(lines.length, `${id} ${moment}`).toBeGreaterThanOrEqual(2);
      expect(new Set(lines).size).toBe(lines.length);
      for (const l of lines) {
        expect(l, `${id} ${moment}`).toMatch(/^[A-Z0-9“].*[.!?]”?$/);
        expect(l).not.toMatch(/\[\[|\b[a-h][1-8]\b|undefined|—/);
      }
    }
  });
});
