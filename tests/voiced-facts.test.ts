// What a voiced coach may say about a move: checked against another library for the rules, and against positions made for it.
import { readFileSync } from 'node:fs';
import { Chess, type Color, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LABEL_ORDER, type LabelId } from '@/config/labels';
import { reportTruths, truths } from '@/core/coach/voiced/facts';
import { summarySteps } from '@/core/coach/voiced/review';
import { isSituation, NEEDED, SITUATIONS, type Situation } from '@/core/coach/voiced/situations';
import type { GameReview, MoveReview, PositionEval, Score } from '@/core/review/types';
import type { ColorChar, GameRecord } from '@/core/types';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const games = ['club', 'opera', 'trap', 'brilliant'].map(fixture);
const SIDES: readonly ColorChar[] = ['w', 'b'];

// ---- games made up for a test --------------------------------------------------------------------------

interface Shot extends Partial<Omit<MoveReview, 'bestLine' | 'reply' | 'label'>> {
  /** The move, how good it was, and the mover's expected points before and after it. */
  move: [san: string, label: LabelId, before: number, after: number];
  /** What would have been best, with the play after it. Without it, the move itself was. */
  best?: string;
  /** What should follow. */
  reply?: string;
  spent?: number;
  clock?: number;
}

const uci = (chess: Chess, san: string): string => {
  const m = chess.move(san);
  return m.from + m.to + (m.promotion ?? '');
};
const line = (fen: string, sans = ''): string[] => {
  const chess = new Chess(fen);
  return sans.split(' ').filter(Boolean).map((san) => uci(chess, san));
};
const centipawns = (points: number): number => Math.round(-Math.log(1 / Math.min(0.999, Math.max(0.001, points)) - 1) / 0.00368208);

/** A reviewed game out of nothing but its moves. Scores follow from the expected points, unless a shot has its own. */
function tell(fen: string, shots: Shot[], over: Partial<GameRecord> = {}): { game: GameRecord; review: GameReview } {
  const chess = new Chess(fen);
  const positions = [{ fen: chess.fen(), lines: [] }] as unknown as PositionEval[];
  const moves = shots.map(({ move: [san, label, before, after], best, reply, spent, clock, ...more }, index): MoveReview => {
    const at = chess.fen();
    const color = chess.turn();
    const played = uci(chess, san);
    const sign = color === 'w' ? 1 : -1;
    const bestLine = best ? line(at, best) : [played, ...line(chess.fen(), reply)];
    positions.push({ fen: chess.fen(), lines: [] } as unknown as PositionEval);
    return {
      index, color, san: chess.history().at(-1)!, uci: played, label, before, after, second: null, loss: Math.max(0, before - after), accuracy: 90,
      score: { cp: sign * centipawns(after) }, bestScore: { cp: sign * centipawns(before) }, bestUci: bestLine[0], bestSan: new Chess(at).move(best ? best.split(' ')[0] : san).san, bestLine,
      reply: line(chess.fen(), reply), phase: 'middlegame', tactical: false, defensive: false, timePressure: false, ...more,
    };
  });
  const game = {
    id: 'g', source: 'pgn', white: { name: 'Ada', rating: null }, black: { name: 'Bo', rating: null }, result: '*', headers: {}, startFen: fen,
    timeControl: { base: 600, increment: 0, speed: 'rapid' }, moves: shots.map((s, i) => ({ san: moves[i].san, uci: moves[i].uci, spent: s.spent, clock: s.clock })), ...over,
  } as unknown as GameRecord;
  const side = { accuracy: 80, areas: Object.fromEntries(['opening', 'middlegame', 'endgame', 'tactics', 'defense'].map((a) => [a, { accuracy: null, moves: 0 }])) };
  return { game, review: { moves, positions, sides: { w: side, b: side } } as unknown as GameReview };
}

/** What may be said about the last move, to whoever played it, and to the other side. */
function about(fen: string, shots: Shot[], over?: Partial<GameRecord>): { yours: Situation[]; theirs: Situation[] } {
  // Without a result the last position has remarks about the move, and not about the end.
  const { game, review } = tell(fen, shots, over);
  const mover = review.moves.at(-1)!.color;
  return { yours: truths(game, review, mover).at(-1)!, theirs: truths(game, review, mover === 'w' ? 'b' : 'w').at(-1)! };
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ---- real games against another library -----------------------------------------------------------------

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 } as const;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Pieces that a piece attacks, by chess.js. */
const victims = (chess: Chess, from: Square) => chess.board().flat().filter((p) => p && p.color !== chess.get(from)!.color && chess.attackers(p.square, chess.get(from)!.color).includes(from)).map((p) => p!);

/** One piece attacks two at once: the king, something worth more, or something without a guard. */
function isFork(chess: Chess, at: Square): boolean {
  const mine = chess.get(at)!;
  return victims(chess, at).filter((p) => p.type === 'k' || WORTH[p.type] > WORTH[mine.type] || !chess.isAttacked(p.square, p.color)).length >= 2;
}

/** The piece between: taken away, a line opens from a bishop, rook or queen to something worth more behind it. */
function isPin(chess: Chess, at: Square): boolean {
  return victims(chess, at).some((front) => {
    const without = new Chess(chess.fen(), { skipValidation: true });
    without.remove(front.square);
    return victims(without, at).some((back) => back.square !== front.square && (back.type === 'k' || WORTH[back.type] > WORTH[front.type]) && !victims(chess, at).some((v) => v.square === back.square));
  });
}

describe('what is said about real games', () => {
  const every = games.flatMap(({ game, review }) => SIDES.map((you) => ({ game, review, you, facts: truths(game, review, you) })));
  /** Runs over every position with the board before and after the move. */
  const each = (check: (t: { facts: readonly Situation[]; m: MoveReview; mine: boolean; before: Chess; after: Chess; where: string; last?: MoveReview }) => void) => {
    for (const { game, review, you, facts } of every) for (const m of review.moves) if (m.index < review.moves.length - 1 || game.result === '*') {
      const [before, after] = [m.index, m.index + 1].map((i) => new Chess(review.positions[i].fen));
      check({ facts: facts[m.index + 1], m, mine: m.color === you, before, after, where: `${game.id} ${you} ${m.index} ${m.san}: ${facts[m.index + 1].join(' ')}`, last: review.moves[m.index - 1] });
    }
  };
  it('there is something to say everywhere, and only what is known', () => {
    for (const { review, facts } of every) {
      expect(facts).toHaveLength(review.moves.length + 1);
      for (const f of facts) {
        expect(f.length).toBeGreaterThan(0);
        expect(new Set(f).size).toBe(f.length);
        for (const s of f) expect(isSituation(s), s).toBe(true);
        // One that a coach needs plain lines for, so that nobody ever falls silent.
        expect(f.some((s) => NEEDED.includes(s)), f.join()).toBe(true);
      }
    }
  });
  it('a label is only named when the move has it', () => {
    each(({ facts, m, mine, where }) => {
      for (const label of LABEL_ORDER) {
        const [own, foreign] = [label, `their.${label}`] as Situation[];
        // A miss without a mate, a win or a gift counts by what it cost.
        if (facts.includes(own) && mine && m.label !== 'miss') expect(label, where).toBe(m.label);
        if (facts.includes(foreign)) expect([mine, label], where).toEqual([false, m.label]);
      }
    });
  });
  it('your own moves and theirs are never mixed up', () => {
    const [THEIRS, EITHER] = [/^their\.|^lost\.(queen|rook|bishop|knight|piece)$|^trap\.|^both\.bad\.theirs$/, /^(queens\.off|comeback|both\.bad|takes|opening\..+)$/];
    each(({ facts, mine, where }) => {
      for (const f of facts) if (!EITHER.test(f)) expect(THEIRS.test(f), `${where} -> ${f}`).toBe(!mine);
    });
  });
  it('checks, castling, promotions and captures are really there', () => {
    each(({ facts, m, after, where, last }) => {
      const has = (...s: Situation[]) => s.some((x) => facts.includes(x));
      if (has('check.good', 'check.bad', 'their.check')) expect(after.isCheck(), where).toBe(true);
      if (has('castle', 'their.castle')) expect(m.san, where).toMatch(/^O-O/);
      if (has('promotion', 'their.promotion')) expect(m.san, where).toMatch(/=Q/);
      if (has('capture', 'recapture', 'took.free', 'trade.even', 'their.capture', 'their.recapture', 'their.trade', 'lost.piece')) expect(m.san, where).toMatch(/x/);
      if (has('recapture', 'their.recapture')) expect(last?.uci.slice(2, 4), where).toBe(m.uci.slice(2, 4));
      if (has('queens.off')) expect(after.fen().split(' ')[0], where).not.toMatch(/q/i);
      if (has('centre')) expect(m.uci, where).toMatch(/^[a-h][2-7][de][45]$/);
    });
  });
  it('a piece that is called lost, or free, was one', () => {
    const [NAMES] = [{ 'lost.queen': 'q', 'lost.rook': 'r', 'lost.bishop': 'b', 'lost.knight': 'n' }];
    each(({ facts, m, before, after, where }) => {
      const taken = before.get(m.uci.slice(2, 4) as Square)?.type;
      for (const [s, type] of Object.entries(NAMES)) if (facts.includes(s as Situation)) expect(taken, where).toBe(type);
      if (facts.includes('their.capture.piece')) expect(['n', 'b', 'r', 'q'], where).toContain(taken);
      if (facts.includes('took.free')) expect(after.isAttacked(m.uci.slice(2, 4) as Square, after.turn()), where).toBe(false);
    });
  });
  it('nobody says fork, pin or skewer without one', () => {
    let pins = 0;
    each(({ facts, m, before, after, where }) => {
      const landed = m.uci.slice(2, 4) as Square;
      if (facts.includes('fork.found') || facts.includes('their.fork')) expect(isFork(after, landed), where).toBe(true);
      if (facts.includes('pin.found') || facts.includes('their.pin')) {
        pins++;
        expect(isPin(after, landed), where).toBe(true);
      }
      const missed = facts.includes('fork.missed') && m.bestUci;
      if (missed) {
        before.move({ from: missed.slice(0, 2), to: missed.slice(2, 4), promotion: 'q' });
        expect(isFork(before, missed.slice(2, 4) as Square), where).toBe(true);
      }
      if (facts.includes('fork.allowed')) {
        after.move({ from: m.reply[0].slice(0, 2), to: m.reply[0].slice(2, 4), promotion: 'q' });
        expect(isFork(after, m.reply[0].slice(2, 4) as Square), where).toBe(true);
      }
    });
    // The forks and skewers are further down, in positions made for them.
    expect(pins).toBeGreaterThan(2);
  });
  it('a hanging piece can be taken, and mate is what the engine saw', () => {
    each(({ facts, m, after, where }) => {
      for (const [s, type] of [['hung.queen', 'q'], ['hung.rook', 'r'], ['hung.bishop', 'b'], ['hung.knight', 'n']] as const) if (facts.includes(s)) {
        const mine = after.board().flat().filter((p) => p && p.type === type && p.color === other(after.turn()));
        expect(mine.some((p) => after.isAttacked(p!.square, after.turn())), where).toBe(true);
      }
      const mate = (s: Score) => s.mate !== undefined;
      if (facts.some((f) => f.startsWith('mate.missed') || f === 'mate1.missed')) expect(mate(m.bestScore), where).toBe(true);
      if (facts.some((f) => f.startsWith('mate.allowed'))) expect(mate(m.score), where).toBe(true);
    });
  });
  it('the end of the game is the one it had', () => {
    for (const { game, review, you, facts } of every) {
      const won = (game.result === '1-0') === (you === 'w');
      const end = facts.at(-1)!;
      expect(end.some((s) => /^(won|you\.mated)/.test(s))).toBe(won);
      expect(end.some((s) => /^(lost|mated|resigned|flagged)/.test(s))).toBe(!won);
      expect(end.includes('you.mated') || end.includes('mated')).toBe(review.moves.at(-1)!.san.endsWith('#'));
    }
  });
  it('the summary has at most three things to work on, all from the right side', () => {
    for (const { game, review, you } of every) {
      const steps = summarySteps({ ...game, userColor: you }, review, you);
      expect(steps[0].truths).toContain('sum.done');
      expect(steps.at(-1)!.truths).toEqual(['sum.end']);
      const work = steps.filter((s) => s.work);
      expect(work).toHaveLength(3);
      for (const s of work) {
        expect(s.truths).toHaveLength(1);
        expect(isSituation(s.truths[0]), s.truths[0]).toBe(true);
        for (const p of s.work!.plies) expect(review.moves[p - 1].color).toBe(you);
      }
      const best = steps.find((s) => s.truths.includes('sum.best'));
      if (best) expect([review.moves[best.ply! - 1].color, ['brilliant', 'great', 'best'].includes(review.moves[best.ply! - 1].label)]).toEqual([you, true]);
      const turn = steps.find((s) => s.truths.includes('sum.turn'));
      if (turn) expect(review.moves[turn.ply! - 1].loss).toBeGreaterThan(0.09);
    }
  });
});

// ---- made for it --------------------------------------------------------------------------------------------

describe('patterns, with and without', () => {
  const FORK = 'r3k3/ppp2ppp/8/3N4/8/8/PPP2PPP/4K3 w q - 0 1';
  it('a fork that wins something', () => {
    const { yours, theirs } = about(FORK, [{ move: ['Nxc7+', 'best', 0.8, 0.95], reply: 'Kd7 Nxa8' }]);
    expect(yours).toContain('fork.found');
    expect(theirs).toContain('their.fork');
  });
  it('no fork when the piece can simply be taken', () => {
    const { yours, theirs } = about('r3k3/ppp2ppp/3b4/3N4/8/8/PPP2PPP/4K3 w q - 0 1', [{ move: ['Nxc7+', 'good', 0.5, 0.48], reply: 'Bxc7' }]);
    expect(yours.join()).not.toMatch(/fork/);
    expect(theirs.join()).not.toMatch(/fork/);
  });
  it('a fork that was let slip, and one that was let in', () => {
    const missed = about(FORK, [{ move: ['Kf1', 'mistake', 0.9, 0.55], best: 'Nxc7+ Kd7 Nxa8', reply: 'Kd7' }]).yours;
    expect(missed).toContain('fork.missed');
    const allowed = about('r3k3/ppp1bppp/8/3N4/8/8/PPP2PPP/4K3 b q - 0 1', [{ move: ['Bf6', 'blunder', 0.5, 0.1], best: 'Bd6', reply: 'Nxc7+ Kd7 Nxa8' }]).yours;
    expect(allowed).toContain('fork.allowed');
    expect(allowed).toContain('blunder');
  });
  it('a pin to the king, and none where nothing stands behind', () => {
    const pinned = 'r1bqkbnr/ppp2ppp/2np4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4';
    expect(about(pinned, [{ move: ['Bb5', 'best', 0.55, 0.55], reply: 'exd4 Nxd4' }]).yours).toEqual(expect.arrayContaining(['pin.found', 'pin.found.king']));
    expect(about(pinned, [{ move: ['Bc4', 'excellent', 0.55, 0.54], best: 'Bb5', reply: 'exd4 Nxd4' }]).yours.join()).not.toMatch(/pin/);
  });
  it('a skewer: the king steps aside, and what is behind it falls', () => {
    const { yours } = about('4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', [{ move: ['Re1+', 'best', 0.6, 0.98], reply: 'Kd6 Rxe8' }]);
    expect(yours).toEqual(expect.arrayContaining(['skewer.found', 'check.good']));
    expect(yours.join()).not.toMatch(/fork|pin/);
  });
  it('mate on the back rank, missed and allowed', () => {
    const missed = about('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', [{ move: ['Ra7', 'miss', 1, 0.95], best: 'Ra8#', reply: 'g6', bestScore: { mate: 1 } }]).yours;
    expect(missed).toEqual(expect.arrayContaining(['mate1.missed', 'backrank.missed']));
    expect(missed).not.toContain('mate.missed');
    const allowed = about('6k1/5ppp/8/8/8/8/6n1/R5K1 b - - 0 1', [{ move: ['Nf4', 'blunder', 0.5, 0], best: 'g6', reply: 'Ra8#', score: { mate: 1 } }]).yours;
    expect(allowed).toEqual(expect.arrayContaining(['mate.allowed', 'mate.allowed.check', 'backrank.allowed']));
  });
  it('mate somewhere else is not on the back rank', () => {
    const { yours } = about('k7/8/2R5/1R6/8/8/8/6K1 w - - 0 1', [{ move: ['Kf2', 'miss', 1, 0.99], best: 'Rc4 Ka7 Ra4#', reply: 'Ka7', bestScore: { mate: 2 } }]);
    expect(yours).toContain('mate.missed');
    expect(yours.join()).not.toMatch(/backrank/);
  });
  it('a queen that can be taken for a pawn, but not one that was swapped off', () => {
    const hung = about('4k3/8/8/3p4/8/8/4Q3/4K3 w - - 0 1', [{ move: ['Qe4+', 'blunder', 0.95, 0.3], best: 'Qe5+', reply: 'dxe4' }]).yours;
    expect(hung).toEqual(expect.arrayContaining(['hung.queen', 'hung.piece', 'better.same']));
    expect(hung).not.toContain('check.bad');
    const swap = about('3qk3/8/8/8/8/8/3P4/3QK3 w - - 0 1', [{ move: ['Qa4+', 'good', 0.55, 0.52], best: 'Qb3', reply: 'Qd7 Qxd7+ Kxd7' }]).yours;
    expect(swap.join()).not.toMatch(/hung/);
  });
  it('a piece for free, and one that is taken back', () => {
    const free = about('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', [{ move: ['Rxd5', 'best', 0.6, 0.97], reply: 'Ke7' }]);
    expect(free.yours).toContain('took.free');
    expect(free.theirs).toEqual(expect.arrayContaining(['their.capture.piece', 'lost.knight', 'lost.piece']));
    const swap = about('4k3/8/4p3/3n4/4N3/8/8/3RK3 w - - 0 1', [{ move: ['Rxd5', 'good', 0.6, 0.57], best: 'Rd4', reply: 'exd5' }]);
    expect(swap.yours).not.toContain('took.free');
    expect(swap.theirs.join()).not.toMatch(/lost\./);
  });
  it('an even swap of pieces, seen from both sides', () => {
    const fen = '4k3/8/5n2/3n4/8/4N3/8/4K2R w - - 0 1';
    const first = tell(fen, [{ move: ['Nxd5', 'best', 0.6, 0.6], reply: 'Nxd5' }, { move: ['Nxd5', 'best', 0.4, 0.4], reply: 'Rh5' }, { move: ['Rh5', 'best', 0.6, 0.6], reply: 'Ne7' }]);
    expect(truths(first.game, first.review, 'w')[1]).toContain('trade.even');
    expect(truths(first.game, first.review, 'w')[2]).toContain('their.recapture');
    expect(truths(first.game, first.review, 'b')[1]).toContain('their.trade');
    expect(truths(first.game, first.review, 'b')[2]).toEqual(expect.arrayContaining(['recapture', 'trade.even']));
  });
  it('castling into cover, and not into the open', () => {
    const castles = (fen: string) => about(fen, [{ move: ['O-O', 'best', 0.55, 0.55], reply: 'Kd7', phase: 'opening' }]).yours;
    expect(castles('4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1')).toContain('castle');
    expect(castles('4k3/8/8/8/8/8/7P/4K2R w K - 0 1')).not.toContain('castle');
  });
  it('a queen that is out before the others, but not one a step from home', () => {
    const early = (san: string) => {
      const { game, review } = tell(START, [
        { move: ['e4', 'book', 0.52, 0.52], phase: 'opening' }, { move: ['e5', 'book', 0.48, 0.48], phase: 'opening' }, { move: [san, 'inaccuracy', 0.52, 0.46], best: 'Nf3', reply: 'Nc6', phase: 'opening' },
      ]);
      return truths(game, review, 'w')[3];
    };
    expect(early('Qh5')).toEqual(expect.arrayContaining(['queen.early', 'queen.first', 'opening']));
    expect(early('Qe2').join()).not.toMatch(/queen/);
  });
  it('left the book, once', () => {
    const { game, review } = tell(START, [{ move: ['e4', 'book', 0.52, 0.52], phase: 'opening' }, { move: ['e5', 'book', 0.48, 0.48], phase: 'opening' }, { move: ['Nf3', 'best', 0.52, 0.52], phase: 'opening' }, { move: ['Nc6', 'best', 0.48, 0.48], phase: 'opening' }]);
    expect(truths(game, review, 'w').map((f) => f.includes('left.book'))).toEqual([false, false, false, true, false]);
  });
});

describe('moves that everybody knows', () => {
  /** A whole game out of its moves, all of them good. */
  const play = (sans: string, over: Partial<GameRecord> = {}, openings: Record<number, string> = {}, fen = START) =>
    tell(fen, sans.split(' ').map((san, i): Shot => ({ move: [san, 'good', 0.5, 0.5], opening: openings[i] })), over);
  const facts = (sans: string, you: ColorChar, openings?: Record<number, string>) => {
    const { game, review } = play(sans, {}, openings);
    return truths(game, review, you);
  };

  it('en passant: taken, left alone, and nothing else to do', () => {
    const taken = 'e4 a6 e5 d5 exd6';
    expect(facts(taken, 'w')[5]).toContain('enpassant');
    expect(facts(taken, 'b')[5]).toContain('their.enpassant');
    const left = 'e4 a6 e5 d5 Nf3';
    expect(facts(left, 'w')[5]).toContain('enpassant.declined');
    expect(facts(left, 'b')[5]).toContain('their.enpassant.declined');
    // A pawn that went one step, or passed nobody, can't be taken like that.
    for (const other of ['e4 d6 e5 a6 exd6', 'e4 a6 d3 d5 exd5']) for (const you of SIDES) expect(facts(other, you).flat().join()).not.toMatch(/enpassant/);
    const only = tell('8/3p4/4p3/4P3/8/6p1/5k2/7K b - - 0 1', [{ move: ['d5', 'good', 0.5, 0.5] }, { move: ['exd6', 'forced', 0.5, 0.5] }]);
    expect(truths(only.game, only.review, 'w')[2]).toEqual(['forced', 'enpassant', 'enpassant.forced']);
    expect(truths(only.game, only.review, 'b')[2]).toEqual(expect.arrayContaining(['their.forced', 'their.enpassant']));
  });
  it('a pawn that could take, but only by leaving its king alone, is no offer', () => {
    // The rook on e8 looks through e5 at the king: the pawn is pinned to its file.
    const { game, review } = tell('4r1k1/3p4/8/4P3/8/8/8/4K3 b - - 0 1', [{ move: ['d5', 'good', 0.5, 0.5] }, { move: ['Kd2', 'good', 0.5, 0.5] }]);
    expect(truths(game, review, 'w')[2].join()).not.toMatch(/enpassant/);
  });
  it('a king that goes for a walk at move two, but not one that has to, and no castling', () => {
    expect(facts('e4 e5 Ke2 Nc6', 'w')[3]).toContain('king.early');
    expect(facts('e4 e5 Ke2 Nc6', 'b')[3]).toContain('their.king.early');
    expect(facts('e4 e5 f4 Qh4+ Ke2', 'w')[5].join()).not.toMatch(/king\.early/);
    expect(facts('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'w')[7].join()).not.toMatch(/king\.early/);
    expect(facts('a3 a6 b3 b6 c3 c6 d3 d6 e3 e6 f3 f6 Kf2', 'w')[13].join()).not.toMatch(/king\.early/);
  });
  it('a pawn that becomes a horse', () => {
    const { yours, theirs } = about('8/P6k/8/8/8/8/8/K7 w - - 0 1', [{ move: ['a8=N', 'good', 0.9, 0.9], best: 'a8=Q', reply: 'Kg6' }]);
    expect(yours).toContain('underpromotion');
    expect(theirs).toContain('their.underpromotion');
    expect([...yours, ...theirs].join()).not.toMatch(/(^|,|\.)promotion/);
    const queen = about('8/P6k/8/8/8/8/8/K7 w - - 0 1', [{ move: ['a8=Q', 'best', 0.9, 0.99], reply: 'Kg6' }]);
    expect([...queen.yours, ...queen.theirs].join()).not.toMatch(/underpromotion/);
  });
  it('takes, takes, takes: from the fourth in a row', () => {
    const f = facts('e4 d5 Nf3 Nf6 exd5 Nxd5 Nc3 Nxc3 bxc3', 'w');
    expect(f.flat()).not.toContain('takes');
    const row = facts('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4', 'w').map((x) => x.includes('takes'));
    expect(row).toEqual([...Array.from({ length: 9 }, () => false), true]);
  });
  it('check, check and check again, from one side', () => {
    const { game, review } = play('Qe8+ Kh7 Qh5+ Kg8 Qe8+ Kh7 Qe4+', {}, {}, '6k1/6p1/8/8/8/8/8/K3Q3 w - - 0 1');
    expect(truths(game, review, 'w').map((x) => x.includes('checks'))).toEqual([false, false, false, false, false, true, false, true]);
    expect(truths(game, review, 'b').map((x) => x.includes('their.checks'))).toEqual([false, false, false, false, false, true, false, true]);
  });
  it('an opening is named when it gets its name, and once', () => {
    const named = facts('e4 c5 Nf3 d6 d4 cxd4', 'b', { 0: "King's Pawn Game", 1: 'Sicilian Defense', 2: 'Sicilian Defense', 3: 'Sicilian Defense: Modern Variations', 5: 'Sicilian Defense: Open' });
    expect(named.map((f) => f.filter((x) => x.startsWith('opening.')))).toEqual([[], [], ['opening.sicilian'], [], [], [], []]);
    const two = facts('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7', 'w', { 1: "King's Pawn Game", 4: 'Italian Game', 5: 'Italian Game: Two Knights Defense', 10: 'Italian Game: Two Knights Defense, Fried Liver Attack' });
    expect(two.flat().filter((x) => x.startsWith('opening.'))).toEqual(['opening.italian', 'opening.friedliver']);
    expect(facts('d4 d5 Bf4', 'w', { 0: "Queen's Pawn Game", 2: "Queen's Pawn Game: Accelerated London System" })[3]).toContain('opening.london');
    expect(facts('d4 d5 c3', 'w', { 0: "Queen's Pawn Game" }).flat().join()).not.toMatch(/opening\./);
  });
  it('the queen that is given up, and the rook', () => {
    const opera = games.find((g) => g.game.moves.some((m) => m.san === 'Qb8+'))!;
    const at = opera.review.moves.findIndex((m) => m.san === 'Qb8+') + 1;
    expect(truths(opera.game, opera.review, 'w')[at]).toEqual(expect.arrayContaining(['sacrifice', 'sacrifice.queen']));
    for (const { game, review } of games) for (const you of SIDES) truths(game, review, you).forEach((f, ply) => {
      const m = review.moves[ply - 1];
      if (f.includes('sacrifice.queen')) expect([m.color, m.sacrifice!.piece, f.includes('sacrifice')]).toEqual([you, 'queen', true]);
      if (f.includes('sacrifice.rook')) expect([m.color, m.sacrifice!.piece, f.includes('sacrifice')]).toEqual([you, 'rook', true]);
    });
  });
  it('mate before the game has begun, and mate later on', () => {
    const scholar = play('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', { result: '1-0' });
    expect(truths(scholar.game, scholar.review, 'w').at(-1)).toEqual(expect.arrayContaining(['won', 'you.mated', 'you.mated.early']));
    expect(truths(scholar.game, scholar.review, 'b').at(-1)).toEqual(expect.arrayContaining(['lost', 'mated', 'mated.early']));
    const opera = games.find((g) => g.game.moves.some((m) => m.san === 'Qb8+'))!;
    expect(truths(opera.game, opera.review, 'w').at(-1)!.join()).not.toMatch(/early/);
    // A puzzle that starts at move one says nothing about how long the game was, but it is short all the same.
    const late = play('Ra8#', { result: '1-0' }, {}, '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 40');
    expect(truths(late.game, late.review, 'w').at(-1)!.join()).not.toMatch(/early/);
  });
  it('the same position three times', () => {
    const drawn = play('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8', { result: '1/2-1/2', termination: 'Game drawn by repetition' });
    expect(truths(drawn.game, drawn.review, 'w').at(-1)).toContain('draw.repeat');
    const agreed = play('Nf3 Nf6 Ng1 Ng8', { result: '1/2-1/2', termination: 'Game drawn by agreement' });
    expect(truths(agreed.game, agreed.review, 'w').at(-1)).not.toContain('draw.repeat');
  });
});

describe('the course of a game', () => {
  /** Rooks go to and fro, and only what the engine says about it changes. */
  const shuffle = (labels: [LabelId, number, number][], over?: Partial<GameRecord>) => {
    const sans = ['Ra2', 'Rh7', 'Ra1', 'Rh8'];
    return tell('4k2r/8/8/8/8/8/8/R3K3 w - - 0 1', labels.map((l, i) => ({ move: [sans[i % 4], ...l] as Shot['move'], best: ['Kd2', 'Kd7', 'Kd2', 'Kd7'][i % 4], phase: 'endgame' as const })), over);
  };
  const even = (n: number): [LabelId, number, number][] => Array.from({ length: n }, () => ['good', 0.5, 0.49]);
  it('a row of good moves counts from the fifth, and starts again after a mistake', () => {
    const { game, review } = shuffle([...even(8), ['mistake', 0.5, 0.35], ...even(11)]);
    expect(truths(game, review, 'w').flatMap((f, ply) => (f.includes('streak') ? [ply] : []))).toEqual([19]);
    expect(truths(game, review, 'b').flatMap((f, ply) => (f.includes('streak') ? [ply] : []))).toEqual([10, 18]);
  });
  it('a third mistake is one more, and a second blunder too', () => {
    const { game, review } = shuffle([['blunder', 0.9, 0.6], ['good', 0.4, 0.4], ['mistake', 0.6, 0.45], ['good', 0.55, 0.55], ['blunder', 0.45, 0.1], ['good', 0.9, 0.9]]);
    const facts = truths(game, review, 'w');
    expect(facts[1].join()).not.toMatch(/again/);
    expect(facts[3].join()).not.toMatch(/again/);
    expect(facts[5]).toEqual(expect.arrayContaining(['blunder.again', 'mistake.again']));
    expect(facts[6]).not.toContain('best.after');
    expect(truths(game, review, 'b')[6]).not.toContain('both.bad');
  });
  it('two mistakes in a row are one each', () => {
    const { game, review } = shuffle([['blunder', 0.6, 0.2], ['blunder', 0.8, 0.45], ['good', 0.55, 0.55]]);
    expect(truths(game, review, 'w')[2]).toEqual(expect.arrayContaining(['both.bad', 'both.bad.theirs', 'their.blunder', 'their.blunder.after']));
    expect(truths(game, review, 'w')[2]).not.toContain('both.bad.yours');
    expect(truths(game, review, 'b')[2]).toEqual(expect.arrayContaining(['both.bad', 'both.bad.yours']));
    expect(truths(game, review, 'w')[3]).toContain('best.after');
  });
  it('a lead that is gone, and one that is only smaller', () => {
    const lost = (after: number) => truths(...(({ game, review }) => [game, review, 'w'] as const)(shuffle([['blunder', 0.85, after], ['good', 1 - after, 1 - after]])))[1];
    expect(lost(0.5)).toEqual(expect.arrayContaining(['lead.lost', 'lead.level', 'win.missed']));
    expect(lost(0.2)).toContain('lead.lost');
    expect(lost(0.2).join()).not.toMatch(/lead\.level|win\.missed/);
    expect(lost(0.62)).not.toContain('lead.lost');
  });
  it('winning by a mile, lost for good, and back again', () => {
    const { game, review } = shuffle([['best', 0.97, 0.97], ['best', 0.03, 0.03], ['blunder', 0.97, 0.05], ['blunder', 0.95, 0.4], ['best', 0.6, 0.6]]);
    expect(truths(game, review, 'w')[1]).toContain('crushing');
    expect(truths(game, review, 'b')[2]).toContain('hopeless');
    expect(truths(game, review, 'w').map((f) => f.includes('comeback'))).toEqual([false, false, false, false, true, false]);
  });
  it('time: seconds with the clock full, and minutes for a mistake', () => {
    const clocked = (o: Partial<Shot>) => about('4k2r/8/8/8/8/8/8/R3K3 w - - 0 1', [{ move: ['Ra2', 'mistake', 0.5, 0.35], best: 'Kd2', reply: 'Rh1+', phase: 'endgame', ...o }]).yours;
    expect(clocked({ spent: 1, clock: 550 })).toContain('rushed');
    expect(clocked({ spent: 1, clock: 9, timePressure: true })).toContain('clock.low');
    expect(clocked({ spent: 1, clock: 9, timePressure: true })).not.toContain('rushed');
    expect(clocked({ spent: 90, clock: 300 })).toContain('slow');
    expect(clocked({ spent: 9, clock: 300 }).join()).not.toMatch(/slow|rushed|clock/);
  });
  describe('ends', () => {
    const ends = (points: number[], over: Partial<GameRecord>, you: ColorChar = 'w') => {
      let was = 0.5;
      const labels = points.map((p, i): [LabelId, number, number] => {
        const mover = i % 2 === 0 ? (x: number) => x : (x: number) => 1 - x;
        const shot: [LabelId, number, number] = [mover(p) < mover(was) - 0.2 ? 'blunder' : 'good', mover(was), mover(p)];
        was = p;
        return shot;
      });
      const { game, review } = shuffle(labels, over);
      return truths(game, review, you).at(-1)!;
    };
    it.each([
      ['Bo won on time', '0-1', [0.5, 0.5, 0.6, 0.6], ['lost', 'flagged'], ['won', 'won.time', 'won.time.lucky']],
      ['Bo won by resignation', '0-1', [0.5, 0.4, 0.2, 0.05], ['lost', 'resigned'], ['won', 'won.resigned']],
      ['Bo won by resignation', '0-1', [0.5, 0.5, 0.5, 0.5], ['lost', 'resigned.early'], ['won']],
      ['Bo won - game abandoned', '0-1', [0.5, 0.5, 0.5, 0.5], ['lost'], ['won', 'won.left']],
      ['Bo won by resignation', '0-1', [0.5, 0.92, 0.3, 0.05], ['lost', 'resigned', 'lost.thrown'], ['won', 'won.resigned', 'won.comeback', 'won.lucky']],
      ['Game drawn by agreement', '1/2-1/2', [0.5, 0.92, 0.5, 0.5], ['draw', 'draw.thrown'], ['draw', 'draw.saved']],
      ['Game drawn by repetition', '1/2-1/2', [0.5, 0.55, 0.5, 0.5], ['draw'], ['draw']],
    ] as const)('%s, %s, %j', (termination, result, points, white, black) => {
      expect(ends([...points], { termination, result })).toEqual(white);
      expect(ends([...points], { termination, result }, 'b')).toEqual(black);
    });
    it('a player called Timeout still only resigned', () => {
      expect(ends([0.5, 0.4, 0.2, 0.05], { termination: 'Timeout won by resignation', result: '0-1', black: { name: 'Timeout', rating: null } } as Partial<GameRecord>)).toEqual(['lost', 'resigned']);
    });
    it('stalemate, thrown away by whoever was winning', () => {
      const { game, review } = tell('7k/8/8/6Q1/8/8/8/K7 w - - 0 1', [{ move: ['Qg6', 'blunder', 1, 0.5], best: 'Kb2' }], { result: '1/2-1/2' });
      expect(truths(game, review, 'w').at(-1)).toEqual(['draw', 'stalemate', 'stalemate.thrown']);
      expect(truths(game, review, 'b').at(-1)).toEqual(['draw', 'stalemate']);
    });
  });
});

describe('the greeting', () => {
  const club = games[0];
  it('talks about winning and losing only to somebody who played', () => {
    const of = (over: Partial<GameRecord>, you: ColorChar) => reportTruths({ ...club.game, ...over }, club.review, you);
    expect(of({ userColor: undefined }, 'w').join()).not.toMatch(/won|lost|draw|low|high/);
    expect(of({ userColor: 'w', result: '1-0' }, 'w')).toContain('intro.won');
    expect(of({ userColor: 'b', result: '1-0' }, 'b')).toContain('intro.lost');
    expect(of({ userColor: 'b', result: '1/2-1/2' }, 'b')).toContain('intro.draw');
    expect(of({ userColor: 'b', source: 'played' }, 'b')).toContain('intro.bot');
    expect(of({}, 'w')[0]).toBe('intro');
  });
  it('and never of a clean game with mistakes in it', () => {
    for (const { game, review } of games) for (const you of SIDES) {
      const said = reportTruths(game, review, you);
      const bad = review.moves.filter((m) => m.color === you && ['mistake', 'blunder', 'miss'].includes(m.label)).length;
      expect(said.includes('intro.messy')).toBe(bad >= 3);
      if (bad) expect(said.join()).not.toMatch(/clean|high/);
      if (said.includes('intro.short')) expect(review.moves.length).toBeLessThanOrEqual(50);
      if (said.includes('intro.long')) expect(review.moves.length).toBeGreaterThanOrEqual(109);
    }
  });
});

it('every situation can come up: each one stands in the code that looks for it', () => {
  const code = ['facts', 'review'].map((f) => readFileSync(new URL(`../src/core/coach/voiced/${f}.ts`, import.meta.url), 'utf8')).join('\n');
  const made = [/^(fork|skewer|discovered|trapped|overloaded)\.found$/, /^(fork|pin|skewer|discovered|trapped|overloaded)\.(allowed|missed)$/, /^their\.(fork|skewer|discovered|trapped)$/, /^sum\.(strong|weak)\./, /^tip\./];
  const labels: string[] = LABEL_ORDER.flatMap((l) => [l, `their.${l}`]);
  // Said when one personality takes over, which has nothing to do with the game.
  const turns = readFileSync(new URL('../src/core/coach/voiced/deal.ts', import.meta.url), 'utf8');
  for (const s of ['enter', 'enter.mistake']) expect(turns).toContain(`'${s}'`);
  for (const s of Object.keys(SITUATIONS)) if (!s.startsWith('enter') && !labels.includes(s) && !made.some((m) => m.test(s))) expect(code, s).toContain(`'${s}'`);
});
