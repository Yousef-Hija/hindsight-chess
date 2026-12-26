import { describe, expect, it } from 'vitest';
import { LABEL_ORDER } from '@/config/labels';
import { RULES } from '@/core/review/classify';
import { expectedPoints, kFor, moveAccuracy } from '@/core/review/expected';
import type { TrapCheck } from '@/core/review/types';
import { judge } from './helpers/judge';

const LEGAL = 'e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5';
/** White to move, quiet and level: plenty of ordinary moves to score as we like. */
const QUIET = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 1';

/** Labels one quiet move that costs `cp` centipawns from a level position, at rating 1500. */
const quietLoss = (cp: number) => judge({ fen: QUIET, play: [{ move: 'h3', lines: { 'O-O': 0, a3: -1, h3: -cp } }], then: { a6: -cp } });

describe('expected points', () => {
  it('follows the logistic curve', () => {
    expect(expectedPoints({ cp: 0 }, 'w')).toBe(0.5);
    expect(expectedPoints({ cp: 300 }, 'w')).toBeCloseTo(1 / (1 + Math.exp(-0.00368208 * 300)), 10);
    expect(expectedPoints({ cp: 300 }, 'b')).toBeCloseTo(1 - expectedPoints({ cp: 300 }, 'w'), 10);
  });
  it('treats mates and results as certain', () => {
    expect(expectedPoints({ mate: 12 }, 'w')).toBe(1);
    expect(expectedPoints({ mate: -1 }, 'w')).toBe(0);
    expect(expectedPoints({ mate: -1 }, 'b')).toBe(1);
    expect(expectedPoints({ final: 0.5 }, 'b')).toBe(0.5);
  });
  it('is steeper for stronger players', () => {
    expect(kFor(2200)).toBeGreaterThan(kFor(1500));
    expect(kFor(1500)).toBeGreaterThan(kFor(900));
    expect(kFor(null)).toBe(kFor(1500));
  });
  it('gives the accuracy of the formula, clamped', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 3);
    expect(moveAccuracy(0.1)).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6);
    expect(moveAccuracy(1)).toBe(0);
  });
});

describe('Book and Forced', () => {
  it('calls known theory Book even when the engine dislikes it', () => {
    const j = judge({ play: [{ move: 'e4', lines: { d4: 60, e4: -200 } }], then: { e5: -200 }, theory: [true, true] });
    expect(j.labels).toEqual(['book']);
  });
  it('stops at the first move outside theory', () => {
    const j = judge({ play: [{ move: 'e4', lines: { e4: 30, d4: 25 } }, { move: 'h5', lines: { e5: 30, h5: 120 } }], then: { d4: 120 }, theory: [true, true, false] });
    expect(j.labels[0]).toBe('book');
    expect(j.labels[1]).not.toBe('book');
  });
  it('calls the only legal move Forced, whatever it costs', () => {
    // Check from the queen: the king can only step to h2, into a lost ending.
    const j = judge({ fen: '6k1/8/8/8/8/5n2/8/q6K w - - 0 1', play: [{ move: 'Kg2', lines: { Kg2: '#-3' } }], then: { 'Qg1+': '#-2' } });
    expect(j.facts[0].legal).toBe(1);
    expect(j.labels).toEqual(['forced']);
  });
  it('is not Forced with two legal moves, even if one is hopeless', () => {
    const j = judge({ fen: '5k2/R7/8/8/8/8/8/1R4K1 b - - 0 1', play: [{ move: 'Kg8', lines: { Kg8: '#1', Ke8: '#1' } }], then: { 'Rb8#': '#1' } });
    expect(j.facts[0].legal).toBe(2);
    expect(j.labels).toEqual(['best']);
  });
  it('puts Forced before Best', () => {
    const j = judge({ fen: 'R5k1/5ppp/8/8/8/8/4r3/6K1 b - - 0 1', play: [{ move: 'Re8', lines: { Re8: '#1' } }], then: { 'Rxe8#': '#1' } });
    expect(j.facts[0].legal).toBe(1);
    expect(j.labels).toEqual(['forced']);
  });
});

describe('Brilliant', () => {
  const legalsMate = (rating: number, nxe5 = 220, d3 = 60) =>
    judge({ setup: LEGAL, play: [{ move: 'Nxe5', lines: nxe5 >= d3 ? { Nxe5: nxe5, d3, 'O-O': d3 - 5 } : { d3, 'O-O': d3 - 5, Nxe5: nxe5 } }], then: { Nxe5: nxe5, Bxd1: '#2' }, ratings: [rating, rating] });

  it('recognises a sound queen sacrifice', () => {
    const j = legalsMate(1500);
    expect(j.labels).toEqual(['brilliant']);
    expect(j.facts[0].sacrifice).toMatchObject({ piece: 'queen', square: 'd1', accept: 'h5d1' });
  });
  it('is more generous with low-rated players', () => {
    // The sacrifice is a little worse than the best move: L about 0.04.
    expect(legalsMate(1000, 0, 28).facts[0].loss).toBeGreaterThan(0.018);
    expect(legalsMate(900, 0, 50).labels).toEqual(['brilliant']);
    expect(legalsMate(2300, 0, 50).labels).not.toEqual(['brilliant']);
  });
  it('needs the sacrifice to be sound', () => {
    expect(legalsMate(1500, -300).labels).toEqual(['blunder']);
  });
  it('needs a position that is not bad afterwards', () => {
    const j = legalsMate(1500, -150, -400);
    expect(j.labels).not.toEqual(['brilliant']);
    expect(j.why(0, 'brilliant').failed.join()).toMatch(/E afterwards/);
  });
  it('is not given when the player was completely winning anyway', () => {
    const j = legalsMate(1500, 1500, 1200);
    expect(j.labels).toEqual(['best']);
    expect(j.why(0, 'brilliant').failed.join()).toMatch(/best other move/);
  });
  it('has to be the best move when another one wins as well', () => {
    expect(legalsMate(1500, 520, 500).labels).toEqual(['brilliant']);
    const near = legalsMate(1500, 490, 510);
    expect(near.facts[0].loss).toBeLessThan(0.02);
    expect(near.labels).toEqual(['excellent']);
    // While the game is open, near the best is good enough.
    expect(legalsMate(1500, 90, 110).labels).toEqual(['brilliant']);
  });
  it('ignores trades', () => {
    // Queens come off: White takes on d8 and is taken back.
    const j = judge({ fen: 'r2qk2r/ppp2ppp/2n1bn2/2b1p3/4P3/2N1BN2/PPP2PPP/R2QKB1R w KQkq - 0 1', play: [{ move: 'Qxd8+', lines: { 'Qxd8+': 40, Bb5: 10 } }], then: { 'Rxd8': 40 } });
    expect(j.facts[0].sacrifice).toBeNull();
    expect(j.labels).toEqual(['best']);
  });
  it('ignores a loss that could not be avoided', () => {
    // The knight in the corner is lost whatever White plays.
    const j = judge({ fen: 'N7/pk3ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1', play: [{ move: 'Kf1', lines: { Kf1: 0, a4: -100 } }], then: { Kxa8: 0 } });
    expect(j.facts[0].sacrifice).toMatchObject({ offered: 3, unavoidable: 3 });
    expect(j.labels).not.toContain('brilliant');
    expect(j.why(0, 'brilliant').failed.join()).toMatch(/could have been kept/);
  });
  it('ignores a piece left hanging while a bigger one hangs on the other side', () => {
    // Bg5 leaves the knight on e5 to the pawn, but it attacks the queen: dxe5 Bxd8 wins far more.
    const j = judge({ fen: 'r1bqk2r/ppp2ppp/3p4/4N3/7P/8/PPP2PP1/R1BQK2R w KQkq - 0 1', play: [{ move: 'Bg5', lines: { Bg5: 150, Nf3: -100 } }], then: { f6: 150 } });
    expect(j.facts[0].sacrifice).toMatchObject({ square: 'e5', offered: 3, regained: 9 });
    expect(j.labels).not.toContain('brilliant');
  });
  it('is not a capture that only looks like an offer', () => {
    // From a real game: the only knight that can take on d4 is pinned to the queen, so Nxd4 just wins a pawn.
    const pinned = 'r2qk2r/ppp2ppp/2n2n2/2bp4/3P1Pb1/1B3N2/PPP3PP/RNBQ1RK1 b kq - 0 8';
    const j = judge({ fen: pinned, play: [{ move: 'Nxd4', lines: { Nxd4: -300, Bxd4: -250 } }], then: { Kh1: -300 } });
    expect(j.labels).toEqual(['best']);
    expect(j.why(0, 'brilliant').failed.join()).toMatch(/won straight back/);
  });
  it('comes before Great', () => {
    // Also the only good move, so both rules pass.
    const j = legalsMate(1500, 250, -150);
    expect(j.why(0, 'brilliant').passed).toBe(true);
    expect(j.why(0, 'great').passed).toBe(true);
    expect(j.labels).toEqual(['brilliant']);
  });
});

describe('Great', () => {
  const pick = (first: number | string, second: number | string, o: { likelihood?: number; rating?: number } = {}) =>
    judge({ fen: QUIET, play: [{ move: 'Bg5', lines: { Bg5: first, h3: second, a3: second } }], then: { h6: first }, likelihood: o.likelihood === undefined ? undefined : [o.likelihood], ratings: [o.rating ?? 1500, 1500] });

  it('is the only good move', () => {
    expect(pick(20, -220).labels).toEqual(['great']);
    expect(pick(20, -60).labels).toEqual(['best']);
  });
  it('turns a loss into a level game', () => {
    const j = pick(-60, -210);
    expect(j.facts[0].after - j.facts[0].second!).toBeLessThan(0.15);
    expect(j.labels).toEqual(['great']);
  });
  it('turns a level game into a win', () => {
    const j = pick(310, 115);
    expect(j.facts[0].after - j.facts[0].second!).toBeLessThan(0.15);
    expect(j.labels).toEqual(['great']);
  });
  it('is not given for the slowest way to lose or one of many ways to win', () => {
    expect(pick(-300, -900).labels).toEqual(['best']);
    expect(pick('#4', 700).labels).toEqual(['best']);
  });
  it('is not given for a move most players find', () => {
    expect(pick(20, -220, { likelihood: 0.92 }).labels).toEqual(['best']);
    expect(pick(20, -220, { likelihood: 0.2 }).labels).toEqual(['great']);
  });
  it('asks more of a capture, which everyone looks at first', () => {
    const capture = (likelihood: number) =>
      judge({ fen: QUIET, play: [{ move: 'Bxf7+', lines: { 'Bxf7+': 20, h3: -220, a3: -220 } }], then: { Kxf7: 20 }, likelihood: [likelihood] });
    // The same chance is fine for a quiet move.
    expect(pick(20, -220, { likelihood: 0.5 }).labels).toEqual(['great']);
    expect(capture(0.5).why(0, 'great').passed).toBe(false);
    expect(capture(0.5).why(0, 'great').failed.join()).toMatch(/for a capture/);
    expect(capture(0.3).why(0, 'great').passed).toBe(true);
  });
  it('without Maia, is not given for what a very shallow search plays at once', () => {
    const at = (glance: boolean) => judge({ fen: QUIET, play: [{ move: 'Bg5', lines: { Bg5: 20, h3: -220, a3: -220 } }], then: { h6: 20 }, glance: [glance] });
    expect(at(true).labels).toEqual(['best']);
    expect(at(true).why(0, 'great').failed.join()).toMatch(/already finds it/);
    expect(at(false).labels).toEqual(['great']);
  });
  it('is not given for simply taking back', () => {
    const j = judge({
      setup: 'e4 d5', play: [
        { move: 'exd5', lines: { exd5: 60, Nc3: -20 } },
        { move: 'Qxd5', lines: { Qxd5: 60, Nf6: 200, c6: 220 } },
      ], then: { Nc3: 60 },
    });
    expect(j.facts[1].recapture).toBe(true);
    expect(j.labels[1]).toBe('best');
  });
  it('needs the best move, not one close to it', () => {
    const j = judge({ fen: QUIET, play: [{ move: 'h3', lines: { Bg5: 40, h3: 0, a3: -300 } }], then: { h6: 0 } });
    expect(j.labels[0]).not.toBe('great');
  });
});

describe('Miss', () => {
  /** Black errs with the first move and White answers with the second. */
  const pair = (o: { start?: number; error: number; reply: number | string; best?: number | string; move?: string }) =>
    judge({
      fen: QUIET.replace(' w ', ' b '), play: [
        { move: 'h6', lines: { d6: o.start ?? 0, h6: o.error } },
        { move: o.move ?? 'a3', lines: { 'O-O': o.best ?? o.error, [o.move ?? 'a3']: o.reply } },
      ], then: { d6: o.reply },
    });

  it('is an error that went unpunished', () => {
    const j = pair({ error: 350, reply: 20 });
    expect(j.labels).toEqual(['blunder', 'miss']);
  });
  it('is not given when the reply makes things worse than before', () => {
    const j = pair({ error: 350, reply: -300 });
    expect(j.labels[1]).toBe('blunder');
  });
  it('needs a real error by the opponent', () => {
    const j = pair({ error: 60, reply: -120 });
    expect(j.labels[1]).toBe('mistake');
  });
  it('is a missed mate', () => {
    const mate = (into: number | string, n = 2) => judge({ fen: QUIET, play: [{ move: 'a3', lines: { 'O-O': `#${n}`, a3: into } }], then: { d6: into } });
    expect(mate(500).labels).toEqual(['miss']);
    // Still mating, or a mate too long to expect.
    expect(mate('#6').labels).toEqual(['excellent']);
    expect(mate(500, 12).labels).toEqual(['mistake']);
    // The difference between mate and +15 is not held against anyone.
    expect(mate(1500).labels).toEqual(['excellent']);
  });
  it('is a win let go into a level game', () => {
    const j = judge({ fen: QUIET, play: [{ move: 'a3', lines: { 'O-O': 600, a3: 30 } }], then: { d6: 30 } });
    expect(j.labels).toEqual(['miss']);
  });
  it('stays a Blunder when the move itself hangs a piece', () => {
    // Bishop to a6 where the pawn takes it.
    const j = judge({ fen: QUIET, play: [{ move: 'Ba6', lines: { 'O-O': 600, Ba6: 30 } }], then: { bxa6: 30 } });
    expect(j.facts[0].hangs).toBeGreaterThanOrEqual(2);
    expect(j.labels).toEqual(['blunder']);
  });
});

describe('Tricky', () => {
  const trap = (o: Partial<TrapCheck> & { loss?: number; prob?: number | null } = {}): TrapCheck => ({
    holds: ['d6'], manyHold: false, fallFor: 0.45, holdFor: 0.2,
    replies: [{ uci: 'c5f2', san: 'Bxf2+', prob: o.prob === undefined ? 0.45 : o.prob, loss: o.loss ?? 0.3, why: 'takes a pawn', first: true, line: ['c5f2'] }],
    ...o,
  });
  const play = (cp: number, t: TrapCheck | null) =>
    judge({ fen: QUIET, play: [{ move: 'Bg5', lines: { 'O-O': 30, a3: 25, Bg5: cp } }], then: { d6: cp }, traps: [t] }).labels[0];

  it('needs a small price, few safe replies and a tempting mistake', () => {
    expect(play(-30, trap())).toBe('tricky');
  });
  it('has to cost between 0.02 and 0.10', () => {
    expect(play(15, trap())).toBe('excellent');
    expect(play(-150, trap())).toBe('mistake');
  });
  it('is not a trap when many replies hold', () => {
    expect(play(-30, trap({ holds: ['d6', 'h6', 'a6'], manyHold: true }))).toBe('good');
  });
  it('is not a trap when natural replies are fine', () => {
    expect(play(-30, trap({ loss: 0.1 }))).toBe('good');
    expect(play(-30, null)).toBe('good');
  });
  it('is not a trap when few players would fall for it', () => {
    expect(play(-30, trap({ fallFor: 0.14, prob: 0.14 }))).toBe('good');
  });
  it('is not a trap when the right reply is the more natural one', () => {
    expect(play(-30, trap({ fallFor: 0.4, holdFor: 0.4 }))).toBe('tricky');
    expect(play(-30, trap({ fallFor: 0.4, holdFor: 0.56 }))).toBe('good');
  });
  it('works without Maia, when the reply that looks best is the wrong one', () => {
    const t = trap({ fallFor: null, holdFor: null, prob: null });
    expect(play(-30, t)).toBe('tricky');
    expect(play(-30, { ...t, replies: [{ ...t.replies[0], first: false }] })).toBe('good');
  });
});

describe('Best down to Blunder', () => {
  it('is Best for the first choice and for an exact tie with it', () => {
    const j = (move: string) => judge({ fen: QUIET, play: [{ move, lines: { 'O-O': 30, h3: 30, a3: 29 } }], then: { d6: 30 } }).labels[0];
    expect(j('O-O')).toBe('best');
    expect(j('h3')).toBe('best');
    expect(j('a3')).toBe('excellent');
  });
  it('steps through the bands as the loss grows', () => {
    // Centipawns to L at 1500: 24 is 0.019, 30 is 0.024, 61 is 0.049, 64 is 0.051, 124 is 0.099, 128 is 0.102, 260 is 0.198, 265 is 0.202.
    expect([24, 30, 61, 64, 124, 128, 260, 265].map((cp) => quietLoss(cp).labels[0])).toEqual(
      ['excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder'],
    );
  });
  it('puts L exactly on a limit in the better band', () => {
    const limits = RULES.slice(-5).map((rule) => (loss: number) => rule({ ...quietLoss(24).facts[0], loss }).passed);
    const [excellent, good, inaccuracy, mistake, blunder] = limits;
    expect(excellent(0.02)).toBe(true);
    expect(good(0.05) && !good(0.0501)).toBe(true);
    expect(inaccuracy(0.1) && mistake(0.2) && !mistake(0.2001)).toBe(true);
    expect(blunder(0.2001)).toBe(true);
  });
  it('uses the search after the move for moves outside the engine lines', () => {
    const j = judge({ fen: QUIET, play: [{ move: 'Nxe5', lines: { 'O-O': 30, h3: 25, a3: 20 } }], then: { Nxe5: -350 } });
    expect(j.facts[0].rank).toBe(-1);
    expect(j.labels).toEqual(['blunder']);
  });
});

describe('mates and endings', () => {
  const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/R3Q1K1 w - - 0 1';
  it('gives full marks to any checkmate', () => {
    const j = judge({ fen: BACK_RANK, play: [{ move: 'Ra8#', lines: { 'Qe8#': '#1', 'Ra8#': '#1' } }] });
    expect(j.labels).toEqual(['best']);
    expect(j.facts[0]).toMatchObject({ after: 1, loss: 0 });
  });
  it('does not punish a slower mate', () => {
    const j = judge({ fen: BACK_RANK, play: [{ move: 'h3', lines: { 'Qe8#': '#1', h3: '#2' } }], then: { h6: '#1' } });
    expect(j.labels).toEqual(['excellent']);
  });
  it('sees walking into mate as losing everything', () => {
    const j = judge({ fen: '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1', play: [{ move: 'Ra8', lines: { h6: 0, Ra8: '#1' } }], then: { 'Rb8+': '#2' } });
    expect(j.facts[0].after).toBe(0);
    expect(j.labels).toEqual(['blunder']);
  });
  it('sees that every move is lost as no loss', () => {
    const j = judge({ fen: '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 b - - 0 1', play: [{ move: 'h6', lines: { g6: '#5', h6: '#3' } }], then: { 'Rb8+': '#3' } });
    expect(j.facts[0].loss).toBe(0);
    expect(j.labels).toEqual(['excellent']);
  });
  it('counts stalemate as half a point thrown away', () => {
    const j = judge({ fen: '7k/8/8/6Q1/8/8/8/K7 w - - 0 1', play: [{ move: 'Qg6', lines: { Kb2: '#6', Qe7: '#7' } }] });
    expect(j.facts[0].after).toBe(0.5);
    expect(j.facts[0].loss).toBe(0.5);
    // The win was let go and the game is level, which is what Miss is for.
    expect(j.labels).toEqual(['miss']);
  });
  it('sees a threefold repetition the engine can not', () => {
    const lines = { Ng1: 400, d4: 390 };
    const j = judge({
      play: [
        { move: 'Nf3', lines: { Nf3: 400 } }, { move: 'Nf6', lines: { Nf6: 400 } }, { move: 'Ng1', lines }, { move: 'Ng8', lines: { Ng8: 400 } },
        { move: 'Nf3', lines: { Nf3: 400 } }, { move: 'Nf6', lines: { Nf6: 400 } }, { move: 'Ng1', lines }, { move: 'Ng8', lines: { Ng8: 400 } },
      ], then: { e4: 400 },
    });
    expect(j.facts.at(-1)!.after).toBe(0.5);
    expect(j.facts[2].after).toBeGreaterThan(0.7);
  });
});

describe('rule order', () => {
  it('checks the labels in the order asked for', () => {
    const j = quietLoss(24);
    expect(j.traces[0].map((t) => t.label)).toEqual(
      ['book', 'forced', 'brilliant', 'great', 'miss', 'tricky', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'],
    );
    expect(new Set(j.traces[0].map((t) => t.label))).toEqual(new Set(LABEL_ORDER));
  });
  it('always explains itself', () => {
    for (const cp of [0, 24, 64, 128, 400]) for (const t of quietLoss(cp).traces[0]) expect(t.parts.length).toBeGreaterThan(0);
  });
});
