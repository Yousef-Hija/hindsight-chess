import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMove, fileOf, inCheck, legalMoves, makeCode, moveToUci, parseFen, toFen, type Position } from '@/core/chess/position';
import { playUcis } from '@/core/chess/replay';
import { endingFeat, ENDING_GROUPS, endingOf, endingsIn, ENDINGS, isEndingFeat, QUIZ, taskOf, type Ending, type Stage } from '@/core/endgames/catalog';
import * as play from '@/core/endgames/play';
import { refereeAnswer, refereeBest, type Search } from '@/core/endgames/referee';
import { mateIn } from '@/core/endgames/tables';
import { keySquares, quizPosition, whyResult } from '@/core/endgames/why';
import { MemoryBackend, setDb } from '@/db/db';

const dice = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const rnd = dice(20261227);

/** An engine that looks two half-moves ahead and counts material, for endings without a table. */
const VALUES = [0, 100, 300, 300, 500, 900, 0];
const count = (pos: Position) => pos.board.reduce((n, c) => n + (c ? VALUES[c & 7] * (c & 8 ? -1 : 1) : 0), 0);
const search: Search = async ({ fen, multipv }) => {
  const pos = parseFen(fen);
  const own = pos.turn ? -1 : 1;
  const rated = legalMoves(pos).map((m) => {
    const next = applyMove(pos, m);
    const replies = legalMoves(next).map((r) => own * count(applyMove(next, r)));
    return { uci: moveToUci(m), v: replies.length ? Math.min(...replies) : inCheck(next) ? 9000 : 0 };
  }).sort((a, b) => b.v - a.v).slice(0, multipv);
  const lines = rated.map((x) => ({ score: { cp: own * x.v }, depth: 2, pv: [x.uci] }));
  return { fen, depth: 2, asked: 2, multipv, score: lines[0].score, lines };
};

vi.mock('@/audio/sound', () => ({ playMove: vi.fn(), soundForSan: () => 'move' }));
const broken = { now: false };
/** The referee takes the reader's word for it. */
const trusting = { now: false };
// The worker runs the same functions, and so does the referee with a real engine.
vi.mock('@/workers/endgames', () => ({
  umpire: {
    prepare: async () => {},
    start: async (e: Ending, stage: Stage) => play.randomStart(e, stage, rnd),
    judge: async (e: Ending, fens: readonly string[]) => {
      if (broken.now) throw new Error('The engine stopped');
      const fen = fens.at(-1)!;
      if (trusting.now) return { keeps: true, n: null, reply: moveToUci(legalMoves(parseFen(fen))[0]) };
      return play.isKnown(e, fen) ? { ...play.look(e, fen), reply: play.toughest(e, fens, rnd) } : refereeAnswer(e, fen, search);
    },
    look: async (e: Ending, fen: string) => (play.isKnown(e, fen) ? play.look(e, fen) : null),
    best: async (e: Ending, fen: string) => (play.isKnown(e, fen) ? play.bestMove(e, fen) : refereeBest(fen, search)),
    stop: () => {},
  },
}));

const { endgameBoard, useEndgame } = await import('@/store/endgame');
const { mergeFeats, useFeats } = await import('@/store/feats');

describe('the list of endings', () => {
  it('has a legal start, a task and a way for each one', () => {
    expect(new Set(ENDINGS.map((e) => e.id)).size).toBe(ENDINGS.length);
    expect(Object.keys(ENDING_GROUPS).flatMap((g) => endingsIn(g as Ending['group']))).toHaveLength(ENDINGS.length);
    for (const e of ENDINGS) {
      const pos = parseFen(e.fen);
      expect([e.id, pos.turn, legalMoves(pos).length > 0, inCheck(pos, pos.turn ? 0 : 1)]).toEqual([e.id, e.side === 'w' ? 0 : 1, true, false]);
      expect(e.steps.length, e.id).toBeGreaterThan(0);
      expect(e.goal === 'draw' ? e.hold : 1, e.id).toBeGreaterThan(0);
      expect(e.rating >= 400 && e.rating <= 2800, e.id).toBe(true);
      expect(taskOf(e)).toMatch(/^You are (White|Black)\. /);
      const stages = e.random?.stages ?? [];
      expect(stages.map((x) => x.rating), e.id).toEqual(stages.map((x) => x.rating).sort((a, b) => a - b));
      expect(stages.at(-1)?.rating ?? e.rating, e.id).toBe(e.rating);
    }
  });
  it('has main lines that can be played', () => {
    for (const e of ENDINGS.filter((x) => x.line)) expect(playUcis(e.fen, e.line!)).toHaveLength(e.line!.length);
  });
  it('files results by stage', () => {
    expect([endingFeat('bishop-knight', 0), endingFeat('bishop-knight', 1), endingFeat('bishop-knight', 2), endingFeat('bishop-knight'), endingFeat('lucena', 0), endingFeat(QUIZ.id)])
      .toEqual(['endgame-bishop-knight~1', 'endgame-bishop-knight~2', 'endgame-bishop-knight', 'endgame-bishop-knight', 'endgame-lucena', 'endgame-win-or-draw']);
    expect([isEndingFeat('endgame-lucena'), isEndingFeat('mate2-aaaaaa')]).toEqual([true, false]);
  });
});

describe('playing against the tables', () => {
  it('takes exactly as long as it has to when both sides play their best', () => {
    for (const id of ['queen', 'rook', 'two-bishops']) {
      const e = endingOf(id)!;
      const start = play.randomStart(e, e.random!.stages.at(-1)!, rnd);
      const fens = [start.fen];
      let moves = 0;
      while (!play.ruleEnd(fens, 'w')) {
        fens.push(playUcis(fens.at(-1)!, [moves % 2 ? play.toughest(e, fens, rnd) : play.bestMove(e, fens.at(-1)!)!.uci])[0].fen);
        moves++;
      }
      expect([id, play.ruleEnd(fens, 'w'), Math.ceil(moves / 2)]).toEqual([id, 'mate', start.n]);
    }
  }, 30_000);
  it('sets traps for a defender without giving the draw away', () => {
    const e = endingOf('pawn-hold')!;
    // Only Ke7 holds, and then every step has to answer one of White's.
    const fens = [e.fen];
    for (let i = 0; i < 24 && !play.ruleEnd(fens, 'b'); i++) fens.push(playUcis(fens.at(-1)!, [i % 2 ? play.toughest(e, fens, rnd) : play.bestMove(e, fens.at(-1)!)!.uci])[0].fen);
    expect(fens.every((f) => mateIn(parseFen(f)) === null)).toBe(true);
    expect([null, 'stalemate', 'material', 'repetition']).toContain(play.ruleEnd(fens, 'b'));
  });
  it('knows every way a game ends', () => {
    const end = (fen: string, side: 'w' | 'b' = 'w') => play.ruleEnd([fen], side);
    expect(end('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1')).toBe('mate');
    expect(end('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', 'b')).toBe('mated');
    expect(end('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe('stalemate');
    expect(end('7k/8/6K1/8/8/8/8/8 w - - 0 1')).toBe('material');
    expect(end('7k/8/6K1/8/8/8/8/6B1 w - - 0 1')).toBe('material');
    expect(end('7k/7p/6K1/8/8/8/8/6B1 w - - 0 1')).toBeNull();
    expect(end('7k/8/5K2/8/8/8/8/6R1 w - - 100 90')).toBe('fifty');
    const a = '7k/8/5K2/8/8/8/8/6R1 w - - 0 1';
    const b = '7k/8/5K2/8/8/8/8/5R2 b - - 1 1';
    expect(play.ruleEnd([a, b, a, b, a], 'w')).toBe('repetition');
    expect(play.ruleEnd([a, b, a, b], 'w')).toBeNull();
  });
  it('stops when an ending has reached its point', () => {
    const lucena = endingOf('lucena')!;
    expect(play.reachedGoal(lucena, lucena.fen, lucena.fen)).toBe(false);
    expect(play.reachedGoal(lucena, lucena.fen, '1Q6/8/3k4/8/2K5/8/r7/2R5 w - - 0 1')).toBe(true);
    const queen = endingOf('queen-v-rook')!;
    expect(play.reachedGoal(queen, queen.fen, '8/8/8/3k4/8/8/8/Q3K3 w - - 0 1')).toBe(true);
    expect(play.reachedGoal(queen, queen.fen, queen.fen)).toBe(false);
  });
  it('lets the famous line happen', () => {
    const e = endingOf('saavedra')!;
    expect(play.fromLine(e, [])).toBe('c6c7');
    expect(play.fromLine(e, ['c6c7'])).toBe('d5d6');
    expect(play.fromLine(e, ['c6c7', 'd5d6', 'b6b7'])).toBeNull();
    expect(play.fromLine(endingOf('lucena')!, [])).toBeNull();
  });
});

describe('win or draw?', () => {
  it('has key squares that keep what they promise', () => {
    // Every position with the white king on a key square, a pawn that is not at the edge and can't be taken at once, and no stalemate.
    let all = 0;
    for (let p = 8; p < 56; p++) {
      if (fileOf(p) === 0 || fileOf(p) === 7) continue;
      for (const w of keySquares(p)) {
        for (let k = 0; k < 64; k++) {
          if (k === w || k === p || w === p || Math.max(Math.abs((w & 7) - (k & 7)), Math.abs((w >> 3) - (k >> 3))) < 2) continue;
          for (const turn of [0, 1] as const) {
            const board = new Uint8Array(64);
            board[w] = makeCode(6, 0);
            board[k] = makeCode(6, 1);
            board[p] = 1;
            const pos: Position = { board, turn, castling: 0, ep: -1, half: 0, full: 1 };
            const moves = legalMoves(pos);
            if (inCheck(pos, turn ? 0 : 1) || !moves.length || (turn && moves.some((m) => m.to === p))) continue;
            all++;
            if (mateIn(pos) === null) throw new Error(`Not won: ${toFen(pos)}`);
          }
        }
      }
    }
    expect(all).toBeGreaterThan(10_000);
  });
  it('asks fair questions and gives reasons that hold', () => {
    const quiz = dice(4711);
    let wins = 0;
    for (let i = 0; i < 150; i++) {
      const pos = quizPosition(quiz);
      const won = mateIn(pos) !== null;
      const why = whyResult(pos);
      if (won) wins++;
      expect(why.length).toBeGreaterThan(20);
      expect(/runs|key squares|opposition: the kings face each other and Black|step aside|corner/.test(why), `${toFen(pos)} ${why}`).toBe(won || /corner|edge/.test(why));
      const named = /king (?:stands on|gets to) ([a-h][1-8]), one of/.exec(why)?.[1];
      if (named) expect(keySquares(pos.board.indexOf(1))).toContain((Number(named[1]) - 1) * 8 + named.charCodeAt(0) - 97);
    }
    expect(wins).toBeGreaterThan(50);
    expect(wins).toBeLessThan(100);
  }, 20_000);
  it.each([
    ['8/8/8/8/8/1P6/k6K/8 w - - 0 1', /^The pawn runs/],
    ['8/8/8/6K1/8/4kP2/8/8 w - - 0 1', /^The white king stands on g5, one of the key squares/],
    ['8/3k4/8/3K4/2P5/8/8/8 b - - 0 1', /^White has the opposition/],
    ['8/4k3/8/4K3/4P3/8/8/8 w - - 0 1', /^Black has the opposition/],
    ['8/8/8/8/2k5/6P1/8/4K3 b - - 0 1', /./],
    ['4K3/8/8/8/2k5/6P1/8/8 b - - 0 1', /^The black king reaches the pawn/],
    ['8/3k4/8/6K1/8/7P/8/8 b - - 0 1', /^A pawn at the edge is not enough/],
    ['8/8/6k1/8/8/5PK1/8/8 b - - 0 1', /^The black king stays in front of the pawn/],
  ])('explains %s', (fen, words) => expect(whyResult(parseFen(fen))).toMatch(words));
});

const s = () => useEndgame.getState();
const wait = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);
const load = async (id: string, stage?: number) => { s().load(endingOf(id)!, stage); await wait(); };
const feat = (id: string) => useFeats.getState().feats.get(id);

describe('a session', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    setDb(new MemoryBackend());
    broken.now = trusting.now = false;
    await useFeats.getState().reload();
  });
  afterEach(() => {
    s().load(null);
    vi.useRealTimers();
  });

  it('runs from the start to the mate, and remembers the shortest way', async () => {
    await load('rook', 0);
    const n = s().start!.n!;
    expect([s().phase, s().stage]).toEqual(['think', 0]);
    while (s().phase === 'think') {
      s().play(play.bestMove(endingOf('rook')!, s().steps.at(-1)?.fen ?? s().start!.fen)!.uci);
      await wait();
    }
    expect([s().phase, s().end, s().outcome, Math.ceil(s().steps.length / 2)]).toEqual(['done', 'mate', 'good', n]);
    expect(feat('endgame-rook~1')).toMatchObject({ best: 'good', n: 1, over: 0 });
    expect(feat('endgame-rook')).toBeUndefined();
    // Walking through the moves.
    s().go(0);
    expect(endgameBoard(s())).toEqual({ fen: s().start!.fen, lastMove: null });
    s().go(99);
    expect(s().at).toBe(0);
    // Playing the same position again doesn't count twice.
    s().again();
    expect([s().phase, s().outcome]).toEqual(['think', 'good']);
    s().another();
    await wait();
    expect([s().phase, s().outcome, s().steps.length]).toEqual(['think', null, 0]);
  });
  it('counts moves that lead astray', async () => {
    await load('rook', 1);
    const start = parseFen(s().start!.fen);
    const n = s().start!.n!;
    const slow = legalMoves(start).find((m) => { const k = mateIn(applyMove(start, m)); return typeof k === 'number' && k > n - 1; })!;
    s().play(moveToUci(slow));
    await wait();
    expect(s().steps[0].lost).toBe(mateIn(applyMove(start, slow))! - (n - 1));
    expect(s().steps[0].lost).toBeGreaterThan(0);
  });
  it('refutes a slip, and counts what comes after it as solved with help', async () => {
    await load('rook-promotion');
    s().play('f7f8q');
    expect(s()).toMatchObject({ phase: 'slip', tries: 1, slip: { end: 'stalemate', plies: 1 } });
    s().play('h7h6');
    expect(s().steps).toHaveLength(1);
    s().retry();
    expect(s()).toMatchObject({ phase: 'think', steps: [] });
    s().play('f7f8r');
    await wait();
    expect(s().steps.map((x) => x.san)).toEqual(['f8=R', 'Kh6']);
    s().play('f8h8');
    expect(s()).toMatchObject({ phase: 'done', end: 'mate', outcome: 'help' });
    expect(feat('endgame-rook-promotion')).toMatchObject({ best: 'help', n: 1 });
    expect(feat('endgame-rook-promotion')).not.toHaveProperty('over');
  });
  it('shows what refutes a wrong move', async () => {
    await load('pawn-hold');
    const pos = parseFen(s().start!.fen);
    const wrong = legalMoves(pos).find((m) => typeof mateIn(applyMove(pos, m)) === 'number')!;
    s().play(moveToUci(wrong));
    await wait();
    const { slip } = s();
    expect([s().phase, slip!.end, slip!.plies]).toEqual(['slip', null, 1]);
    expect(slip!.n).toBe(mateIn(applyMove(pos, wrong)));
    expect(mateIn(parseFen(playUcis(s().steps[0].fen, [slip!.reply!.uci])[0].fen))).toBe(slip!.n! - 1);
  });
  it('gives hints and takes moves back', async () => {
    await load('two-bishops', 1);
    s().ask();
    await wait(0);
    expect(s()).toMatchObject({ hints: 1, helped: true });
    s().ask();
    const { hint } = s();
    expect(s().hints).toBe(2);
    s().play(hint!.from + hint!.to);
    await wait();
    expect(s()).toMatchObject({ phase: 'think', hints: 0, hint: null });
    expect(s().steps).toHaveLength(2);
    s().back();
    expect(s().steps).toHaveLength(0);
  });
  it('shows the way to the end', async () => {
    await load('queen', 0);
    s().show();
    expect(s().phase).toBe('show');
    await wait(20_000);
    expect(s()).toMatchObject({ phase: 'done', end: 'mate', outcome: 'bad' });
    expect(feat('endgame-queen~1')).toMatchObject({ best: 'bad' });
    await load('two-bishops', 1);
    s().show();
    await wait(3000);
    s().halt();
    expect(s()).toMatchObject({ phase: 'done', end: null, outcome: 'bad' });
  });
  it('plays the famous line of a study', async () => {
    const e = endingOf('saavedra')!;
    trusting.now = true;
    await load('saavedra');
    for (let i = 0; i < e.line!.length; i += 2) {
      s().play(e.line![i]);
      await wait();
    }
    expect(s().steps.map((x) => x.uci).slice(0, e.line!.length)).toEqual(e.line);
  });
  it('holds a draw for as many moves as it asks for', async () => {
    await load('pawn-hold');
    for (let i = 0; i < 20 && s().phase === 'think'; i++) {
      s().play(play.bestMove(endingOf('pawn-hold')!, s().steps.at(-1)?.fen ?? s().start!.fen)!.uci);
      await wait();
    }
    expect(s()).toMatchObject({ phase: 'done', outcome: 'good' });
    expect(['held', 'stalemate', 'material', 'repetition']).toContain(s().end);
  });
  it('goes on after the engine has failed', async () => {
    await load('two-bishops', 1);
    broken.now = true;
    const move = play.bestMove(endingOf('two-bishops')!, s().start!.fen)!.uci;
    s().play(move);
    await wait();
    expect(s()).toMatchObject({ phase: 'slip', error: 'The engine stopped', tries: 0 });
    broken.now = false;
    s().retry();
    await wait();
    expect(s()).toMatchObject({ phase: 'think', error: null });
    expect(s().steps[0].uci).toBe(move);
    expect(s().steps).toHaveLength(2);
  });
  it('forgets answers that come after leaving', async () => {
    await load('two-bishops', 1);
    s().play(play.bestMove(endingOf('two-bishops')!, s().start!.fen)!.uci);
    s().load(null);
    await wait();
    expect(s()).toMatchObject({ ending: null, steps: [] });
  });
  it('keeps the best of two devices', () => {
    const at = 1000;
    const a = [{ id: 'endgame-rook', best: 'help' as const, last: 'help' as const, n: 2, at, ms: 5000, over: 4 }, { id: 'endgame-win-or-draw', best: 'help' as const, last: 'bad' as const, n: 9, at, ms: 900, row: 3 }];
    const b = [{ id: 'endgame-rook', best: 'good' as const, last: 'good' as const, n: 1, at: at + 1, ms: 4000, over: 1 }, { id: 'endgame-win-or-draw', best: 'good' as const, last: 'good' as const, n: 4, at: at - 1, ms: 800, row: 7 }];
    expect(mergeFeats(a[0], b[0])).toMatchObject({ best: 'good', over: 1, n: 2 });
    expect(mergeFeats(a[1], b[1])).toMatchObject({ best: 'good', row: 7, n: 9 });
    expect(mergeFeats(b[1], a[1])).toEqual(mergeFeats(a[1], b[1]));
  });
});
