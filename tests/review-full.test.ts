import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PRESETS } from '@/config/engine';
import { positionKey } from '@/core/chess/position';
import { EvalCache } from '@/core/engine/cache';
import { EngineClient } from '@/core/engine/client';
import { EnginePool } from '@/core/engine/pool';
import type { MaiaPredictor } from '@/core/maia/predictor';
import { OpeningBook } from '@/core/openings/book';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { explainMove, relabel } from '@/core/review/explain';
import { reviewGame, type ReviewDeps } from '@/core/review/run';
import { isThreat, materialSwing } from '@/core/review/threat';
import { FakeEngine } from './helpers/fakeEngine';
import type { Lines } from './helpers/judge';

const QUIET = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 1';
const { depth: DEPTH, recheck: RECHECK } = PRESETS.fast;

/** A scripted engine: positions reached by these moves get these lines, everything else is level. */
class Script {
  private readonly at = new Map<string, (depth: number) => Lines>();
  readonly asked: { key: string; depth: number }[] = [];
  constructor(private readonly start: string) {}
  key(moves: string): string {
    const c = new Chess(this.start);
    for (const san of moves.split(' ').filter(Boolean)) c.move(san);
    return positionKey(c.fen());
  }
  on(moves: string, lines: Lines | ((depth: number) => Lines)): this {
    this.at.set(this.key(moves), typeof lines === 'function' ? lines : () => lines);
    return this;
  }
  onFen(fen: string, lines: Lines): this {
    this.at.set(positionKey(fen), () => lines);
    return this;
  }
  depths(moves: string): number[] {
    return this.asked.filter((a) => a.key === this.key(moves)).map((a) => a.depth);
  }
  readonly info = (fen: string, go: string): string[] => {
    const depth = Number(/depth (\d+)/.exec(go)![1]);
    const key = positionKey(fen);
    this.asked.push({ key, depth });
    const c = new Chess(fen);
    const lines = this.at.get(key)?.(depth) ?? Object.fromEntries(c.moves().slice(0, 3).map((san) => [san, 0]));
    const flip = c.turn() === 'w' ? 1 : -1;
    return Object.entries(lines).map(([san, v], i) => {
      const m = new Chess(fen).move(san);
      const s = typeof v === 'number' ? `cp ${v * flip}` : `mate ${Number(v.slice(1)) * flip}`;
      return `info depth ${depth} multipv ${i + 1} score ${s} nodes 1 nps 1 pv ${m.from}${m.to}${m.promotion ?? ''}`;
    });
  };
}

const pools: EnginePool[] = [];
afterEach(() => pools.splice(0).forEach((p) => p.dispose()));
beforeEach(() => FakeEngine.reset());

const maiaSays = (moves: [string, number][]): MaiaPredictor => ({ predict: async () => moves.map(([uci, prob]) => ({ uci, prob })) });

function review(moves: string, script: Script, o: Partial<ReviewDeps> & { fen?: string } = {}) {
  const pool = new EnginePool(() => new EngineClient(new FakeEngine({ info: script.info }), { threads: 1, hashMb: 16 }), 2);
  pools.push(pool);
  const fen = o.fen ?? QUIET;
  return reviewRecord(record(moves, fen), pool, o);
}

const record = (moves: string, fen = QUIET) =>
  toRecord(parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n\n${moves} *`)[0], 'pgn');

function reviewRecord(game: ReturnType<typeof record>, pool: EnginePool, o: Partial<ReviewDeps>) {
  return reviewGame(game, { pool, cache: new EvalCache(null, 't'), book: new OpeningBook({ names: [], positions: {} }), maia: null, ...o }, { preset: 'fast' });
}

describe('rechecking', () => {
  it('looks again at a Blunder and finds a sound sacrifice', async () => {
    const s = new Script(QUIET)
      .on('', { 'O-O': 0, a3: -5, h3: -10 })
      // Knight for a pawn: the first search misses why it works.
      .on('Nxe5', (d) => (d >= RECHECK ? { Nxe5: -10 } : { Nxe5: -400 }));
    const r = await review('1. Nxe5 Nxe5', s);
    expect(s.depths('Nxe5')).toEqual([DEPTH, RECHECK]);
    expect(s.depths('')).toEqual([DEPTH, RECHECK]);
    expect(r.moves[0].label).toBe('brilliant');
    expect(r.positions[1].depth).toBe(RECHECK);
  });
  it('keeps a Blunder that is still one', async () => {
    const s = new Script(QUIET).on('', { 'O-O': 0, a3: -5 }).on('Nxe5', { Nxe5: -400 }).on('Nxe5 Nxe5', { d4: -400 });
    expect((await review('1. Nxe5 Nxe5', s)).moves[0].label).toBe('blunder');
  });
  it('leaves ordinary moves alone', async () => {
    const s = new Script(QUIET).on('', { 'O-O': 10, a3: 8, h3: 5 }).on('O-O', { d6: 10, a6: 12 });
    await review('1. O-O d6', s);
    expect(s.depths('')).toEqual([DEPTH]);
  });
  it('searches the position before a dubious move too, so both sides of L are equally deep', async () => {
    const s = new Script(QUIET).on('', { 'O-O': 0, a3: -5 }).on('Nxe5', (d) => ({ Nxe5: d >= RECHECK ? -390 : -400 }));
    const r = await review('1. Nxe5', s);
    expect(r.positions[0].depth).toBe(r.positions[1].depth);
  });
});

describe('traps', () => {
  const PASSED = { bg5: QUIET.replace('2b1p3', '2b1p1B1').replace('R1BQK2R w', 'R2QK2R w'), castled: QUIET.replace('R1BQK2R', 'R1BQ1RK1').replace(' KQkq', ' kq') };
  /** Bg5 costs about 0.05 and wants to take on f6. Only d6 holds, and Bxf2+ loses a piece. */
  const trap = () =>
    new Script(QUIET)
      .on('', { 'O-O': 30, a3: 25, h3: 20 })
      .on('Bg5', { d6: -30, h6: 60, a6: 70 })
      .onFen(PASSED.bg5, { Bxf6: 300 })
      .on('Bg5 Bxf2+', { Kxf2: 400, Kf1: 300 })
      .on('Bg5 Bxf2+ Kxf2', { d6: 400 });
  /** Maia for the replies, and for White's own move. */
  const maiaFor = (own: number): MaiaPredictor => ({
    predict: async (fens) => (fens.length === 1 ? [{ uci: 'e1g1', prob: 1 - own }, { uci: 'c1g5', prob: own }] : [{ uci: 'c5f2', prob: 0.5 }, { uci: 'd7d6', prob: 0.2 }]),
  });

  it('labels the bait Tricky and sees the opponent take it', async () => {
    const maia = maiaSays([['c5f2', 0.5], ['d7d6', 0.2]]);
    const r = await review('1. Bg5 Bxf2+ 2. Kxf2', trap(), { maia });
    expect(r.moves[0].label).toBe('tricky');
    expect(r.moves[0].trap).toMatchObject({ holds: ['d6'], sprung: true });
    expect(r.moves[0].trap!.fallFor).toBeCloseTo(0.5);
    const [worst] = r.moves[0].trap!.replies;
    expect(worst).toMatchObject({ san: 'Bxf2+', why: 'takes a pawn' });
    expect(worst.loss).toBeGreaterThan(0.25);
    expect(worst.line).toEqual(['c5f2', 'e1f2']);
    expect(r.moves[1].label).toBe('blunder');
  });
  it('sees the opponent avoid it', async () => {
    const r = await review('1. Bg5 d6', trap().on('Bg5 d6', { h3: -30, 'O-O': -30 }), { maia: maiaSays([['c5f2', 0.5], ['d7d6', 0.2]]) });
    expect(r.moves[0].label).toBe('tricky');
    expect(r.moves[0].trap!.sprung).toBe(false);
  });
  it('asks how many would have played the move, and what the best move was after', async () => {
    const r = await review('1. Bg5 d6', trap(), { maia: maiaFor(0.3) });
    expect(r.moves[0].label).toBe('tricky');
    expect(r.moves[0].trap).toMatchObject({ found: 0.3, instead: [] });
    // Everybody plays it.
    expect((await review('1. Bg5 d6', trap(), { maia: maiaFor(0.8) })).moves[0].label).toBe('good');
    // Castling threatens mate just as well.
    const mates = trap().onFen(PASSED.bg5, { Nd5: '#3' });
    expect((await review('1. Bg5 d6', mates, { maia: maiaFor(0.3) })).moves[0].label).toBe('tricky');
    const same = await review('1. Bg5 d6', mates.onFen(PASSED.castled, { Nd5: '#2' }), { maia: maiaFor(0.3) });
    expect(same.moves[0].trap!.instead).toEqual(['mate']);
    expect(same.moves[0].label).toBe('good');
  });
  it('is no trick without a point', async () => {
    const r = await review('1. Bg5 d6', trap().onFen(PASSED.bg5, { Bxf6: 0 }), { maia: maiaFor(0.3) });
    expect(r.moves[1].threat).toBeUndefined();
    expect(r.moves[0].label).toBe('good');
  });
  it('does not know when the game ended first', async () => {
    const r = await review('1. Bg5', trap(), { maia: maiaSays([['c5f2', 0.5]]) });
    expect(r.moves[0].trap!.sprung).toBeNull();
  });
  it('is no trap when people would not play the bad reply', async () => {
    const r = await review('1. Bg5 d6', trap(), { maia: maiaSays([['d7d6', 0.7], ['c5f2', 0.05]]) });
    expect(r.moves[0].label).not.toBe('tricky');
  });
  it('falls back to a shallow search without Maia, or when Maia fails', async () => {
    // At depth 3 taking on f2 looks as good as anything.
    const shallow = () => trap().on('Bg5', (d): Lines => (d <= 4 ? { 'Bxf2+': -40, d6: -30, a6: -28 } : { d6: -30, h6: 60, a6: 70 }));
    const without = await review('1. Bg5 d6', shallow());
    expect(without.moves[0].label).toBe('tricky');
    expect(without.moves[0].trap!.fallFor).toBeNull();
    let asked = 0;
    const broken: MaiaPredictor = { predict: async () => { asked++; throw new Error('no network'); } };
    expect((await review('1. Bg5 d6', shallow(), { maia: broken })).moves[0].label).toBe('tricky');
    expect(asked).toBe(1);
  });
});

describe('extras', () => {
  it('finds what the opponent threatens', async () => {
    // If Black could move twice, Nxe4 would win something.
    const passed = QUIET.replace(' w ', ' b ');
    const s = new Script(QUIET).on('', { 'O-O': 0, a3: 0, h3: 0 }).onFen(passed, { Nxe4: -300 });
    const r = await review('1. O-O', s);
    expect(r.moves[0].threat).toMatchObject({ san: 'Nxe4', uci: 'f6e4' });
    expect(r.moves[0].threat!.gain).toBeGreaterThan(0.2);
  });
  it('calls only a real gain a threat', () => {
    const cp = { cp: 300 };
    // White is to move in each of these, and the line is what Black would play instead.
    expect(isThreat('4k3/8/8/8/8/1n6/8/R3K3 w - - 0 1', ['b3a1'], cp)).toBe(true);
    // A quiet fork wins the exchange.
    expect(isThreat('6k1/8/8/8/1n6/8/8/R3R1K1 w - - 0 1', ['b4c2', 'g1f1', 'c2a1', 'e1a1'], cp)).toBe(true);
    // The queen is attacked and steps aside. What she takes later does not make it a threat.
    expect(isThreat('3qk3/8/2N5/8/8/8/4K3/8 w - - 0 1', ['d8d6', 'e2e1', 'd6c6', 'e1e2'], cp)).toBe(false);
    // Going for a loose pawn is a plan.
    expect(isThreat('4k2r/8/8/8/P7/8/8/4K3 w - - 0 1', ['h8h4', 'e1e2', 'h4a4', 'e2e1'], cp)).toBe(false);
    expect(isThreat('4k2r/8/8/8/P7/8/8/4K3 w - - 0 1', ['h8h4', 'e1e2', 'h4a4', 'e2e1'], { mate: -3 })).toBe(true);
  });
  it('shows what happens when a Brilliant sacrifice is accepted', async () => {
    const chess = new Chess();
    for (const san of 'e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 h3 Bh5'.split(' ')) chess.move(san);
    const fen = chess.fen();
    const s = new Script(fen).on('', { Nxe5: 220, d3: 60, a3: 50 }).on('Nxe5', { Nxe5: 220, Bxd1: '#2' }).on('Nxe5 Bxd1', { 'Bxf7+': '#2' });
    const r = await review('6. Nxe5 Bxd1', s, { fen });
    expect(r.moves[0].label).toBe('brilliant');
    expect(r.moves[0].sacrifice!.line).toEqual(['h5d1', 'c4f7']);
    expect(r.moments).toContain(0);
  });
  it('reports both sides', async () => {
    const r = await review('1. O-O O-O 2. a3 a6', new Script(QUIET));
    expect(r.sides.w.counts.best + r.sides.w.counts.excellent).toBe(2);
    expect(r.sides.w.accuracy).toBeGreaterThan(95);
    expect(Object.values(r.sides.b.counts).reduce((a, b) => a + b, 0)).toBe(2);
    expect(r).toMatchObject({ preset: 'fast', depth: DEPTH });
  });
  it('can rebuild its reasoning from what is stored', async () => {
    const maia = maiaSays([['c5f2', 0.5], ['d7d6', 0.2]]);
    const s = new Script(QUIET).on('', { 'O-O': 30, a3: 25, h3: 20 }).on('Bg5', { d6: -30, h6: 60, a6: 70 }).on('Bg5 Bxf2+', { Kxf2: 400, Kf1: 300 }).on('Bg5 Bxf2+ Kxf2', { d6: 400 })
      .onFen(QUIET.replace('2b1p3', '2b1p1B1').replace('R1BQK2R w', 'R2QK2R w'), { Bxf6: 300 });
    const moves = '1. Bg5 Bxf2+ 2. Kxf2';
    const r = await review(moves, s, { maia });
    expect(r.moves[0].label).toBe('tricky');
    // Stored reviews go through the database.
    const stored = structuredClone(r);
    expect(relabel(record(moves), stored)).toEqual(r);
    r.moves.forEach((m, i) => {
      const { facts, trace } = explainMove(record(moves), stored, i);
      expect(trace.find((t) => t.passed)!.label).toBe(m.label);
      expect(facts.loss).toBeCloseTo(m.loss, 10);
    });
  });
  it('drops what no longer counts as a threat from a stored review', async () => {
    const s = new Script(QUIET).on('', { 'O-O': 0, a3: 0, h3: 0 }).onFen(QUIET.replace(' w ', ' b '), { Nxe4: -300 });
    const stored = await review('1. O-O', s);
    expect(stored.moves[0]).toMatchObject({ threat: { san: 'Nxe4' }, defensive: true });
    expect(relabel(record('1. O-O'), stored).moves[0]).toEqual(stored.moves[0]);
    stored.moves[0].threat = { uci: 'a7a6', san: 'a6', pv: ['a7a6', 'a2a3'], gain: 0.2, score: { cp: -300 } };
    const fresh = relabel(record('1. O-O'), stored).moves[0];
    expect(fresh.threat).toBeUndefined();
    expect(fresh.defensive).toBe(false);
  });
  it('measures material won along a line', () => {
    const fen = '6k1/5ppp/8/3q4/8/2N5/5PPP/6K1 w - - 0 1';
    expect(materialSwing(fen, ['c3d5', 'g8f8'])).toBe(9);
    // A trade in progress is not a win.
    expect(materialSwing('3r2k1/5ppp/8/3n4/8/2N5/5PPP/6K1 w - - 0 1', ['c3d5', 'd8d5'])).toBe(0);
    expect(materialSwing(fen, [])).toBe(0);
  });
});
