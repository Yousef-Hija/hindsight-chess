import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as play from '@/core/problems/play';
import { formOf, isProblemType, numberAt, pliesOf, PROBLEM_TYPES, readProblem, taskName, taskSymbol, taskText, typeOfId, writeProblem, type Problem } from '@/core/problems/catalog';
import { MemoryBackend, setDb } from '@/db/db';
import { problemRules } from '@/ui/problems/rules';

vi.mock('@/audio/sound', () => ({ playMove: vi.fn(), soundForSan: () => 'move' }));
// The worker runs the same functions.
vi.mock('@/workers/problems', () => ({
  problemSolver: {
    judge: async (...a: Parameters<typeof play.judge>) => play.judge(...a),
    expand: async (...a: Parameters<typeof play.expand>) => play.expand(...a),
    nearMisses: async (p: Problem) => play.nearMisses(p),
  },
}));
vi.stubGlobal('location', { hash: '' });
vi.stubGlobal('history', { replaceState: () => {} });

const { problemBoard, useProblem } = await import('@/store/problem');
const { useFeats } = await import('@/store/feats');
const { usePractice } = await import('@/store/practice');
const { fitsView, nextProblem, useProblemsView } = await import('@/store/problemsView');

const morphy = readProblem('mate2', 'aaaaaa|kbK5/pp6/1P6/8/8/8/8/R7|w|#2||a1a6|1250|Paul Morphy, 1856');
const helpmate = readProblem('help', 'bbbbbb|8/8/8/8/7p/8/4K3/3N3k|b|h#2||h4h3 e2f1 h3h2 d1f2|1200');
const series = readProblem('series', 'cccccc|k7/8/1K6/8/8/8/8/5R2|w|ser-#1||f1f8|900');
const proof = readProblem('proof', 'dddddd|rnbqkbnr/ppp1pppp/8/3B4/8/4P3/PPPP1PPP/RNBQK1NR|b|pg2.5||e2e3 d7d5 f1c4 a7a6 c4d5|1000');
const grid = readProblem('rules', 'eeeeee|k1R4K/8/8/8/8/8/8/8|w|#1|grid|c8c8|1000');

describe('problems as text', () => {
  it('comes back the way it was written', () => {
    for (const p of [morphy, helpmate, series, proof, grid]) expect(readProblem(p.type, writeProblem(p))).toEqual(p);
    expect(morphy).toMatchObject({ id: 'mate2-aaaaaa', kind: 'direct', n: 2, goal: 'mate', fen: 'kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', source: 'Paul Morphy, 1856' });
    expect(proof).toMatchObject({ kind: 'proof', n: 2.5, twist: {} });
    expect(grid.twist).toEqual({ grid: true });
    const stale = { ...series, goal: 'stalemate' as const, n: 4 };
    expect([writeProblem(stale).split('|')[3], readProblem('series', writeProblem(stale))]).toEqual(['ser-=4', stale]);
    expect(() => readProblem('mate2', 'x|8/8|w|?2||a1a2|1')).toThrow('Bad problem');
  });
  it('knows the types and the ids', () => {
    expect(PROBLEM_TYPES).toHaveLength(11);
    expect([isProblemType('help'), isProblemType('helpful')]).toEqual([true, false]);
    expect(['mate2-aaaaaa', 'mate2', 'x-aaaaaa', ''].map(typeOfId)).toEqual(['mate2', null, null, null]);
  });
  it('says what to do', () => {
    const names = (kind: Problem['kind'], n: number, goal: Problem['goal'] = 'mate') => { const p = { kind, n, goal }; return [taskName(p), taskSymbol(p), pliesOf(p)]; };
    expect(names('direct', 3)).toEqual(['Mate in 3', '#3', 5]);
    expect(names('self', 2)).toEqual(['Selfmate in 2', 's#2', 4]);
    expect(names('reflex', 1)).toEqual(['Reflexmate in 1', 'r#1', 2]);
    expect(names('help', 2.5)).toEqual(['Helpmate in 2½', 'h#2.5', 5]);
    expect(names('series', 5, 'stalemate')).toEqual(['Series stalemate in 5', 'ser-=5', 5]);
    expect(names('serieshelp', 3)).toEqual(['Series helpmate in 3', 'ser-h#3', 4]);
    expect(names('seriesself', 3)).toEqual(['Series selfmate in 3', 'ser-s#3', 4]);
    expect(names('proof', 3.5)).toEqual(['Proof game in 3½', 'PG 3.5', 7]);
    expect(taskText({ kind: 'help', n: 2.5, goal: 'mate' })).toBe('White moves first, and Black helps White to mate with the 3rd white move.');
    expect(taskText({ kind: 'direct', n: 1, goal: 'mate' })).toBe('White mates in one move.');
    expect(formOf(grid)).toBe('Grid chess');
    expect(formOf(readProblem('boards', 'x|k4/5/5/5/K4|w|#2||a1a2|900'))).toBe('5 × 5');
    expect(formOf(readProblem('pieces', 'x|k7/8/8/8/8/8/8/KG6|w|#2||a1a2|900'))).toBe('Grasshopper');
  });
  it('numbers the moves of every kind', () => {
    const numbers = (kind: Problem['kind'], n: number, count: number) => Array.from({ length: count }, (_, i) => numberAt({ kind, n }, i)).join(' ').replace(/ +/g, ' ').trim();
    expect(numbers('direct', 3, 5)).toBe('1. 2. 3.');
    expect(numbers('help', 2, 4)).toBe('1. 2.');
    expect(numbers('help', 2.5, 5)).toBe('1... 2. 3.');
    expect(numbers('serieshelp', 3, 4)).toBe('1. 2. 3.');
  });
});

describe('judging moves', () => {
  it('refutes a wrong move and defends against a right one', () => {
    expect(play.judge(morphy, ['a1a2'])).toMatchObject({ right: false, reply: { uci: 'a7a6' } });
    // Taking the rook is the only defence with an answer of its own.
    expect(play.judge(morphy, ['a1a6'])).toMatchObject({ right: true, over: false, reply: { uci: 'b7a6' } });
    expect(play.judge(morphy, ['a1a6', 'b7a6', 'b6b7'])).toEqual({ right: true, over: true, reply: null });
  });
  it('lists all variations and what almost works', () => {
    const { replies, threat } = play.expand(morphy, ['a1a6']);
    expect(threat).toBeNull();
    expect(replies.map((r) => `${r.san} ${r.answers.map((a) => a.san)}`)).toContain('bxa6 b7#');
    expect(replies.every((r) => r.answers.length === 1)).toBe(true);
    expect(play.expand(morphy, []).answers.map((a) => a.san)).toEqual(['Ra6']);
    expect(play.nearMisses(morphy).map((m) => `${m.move.san} ${m.reply.san}`)).toContain('Ra5 a6');
  });
  it('tells stalemate from a refutation', () => {
    // Without mate and without a move for Black.
    const p = readProblem('mate2', 'x|k7/8/2K5/8/8/8/8/1Q6|w|#1||b1b7|700');
    expect(play.judge(p, ['b1b6'])).toEqual({ right: false, over: false, reply: null });
  });
});

describe('rules on the board', () => {
  it('offers only what the problem allows', () => {
    // No check before the last move of a series.
    const long = { ...series, n: 2 };
    const start = series.fen;
    expect(problemRules(long, 0).moves(start).get('f1')!.has('f8')).toBe(false);
    expect(problemRules(long, 1).moves(start).get('f1')!.has('f8')).toBe(true);
    // Whoever can mate has to, in a reflexmate.
    const must = { ...series, kind: 'reflex' as const };
    expect([...problemRules(must, 0).moves(start)].map(([from, to]) => [from, [...to.keys()]])).toEqual([['f1', ['f8']]]);
  });
  it('reads and speaks fairy moves', () => {
    const p = readProblem('pieces', 'x|k7/8/8/3p4/8/8/3G1P1p/K7|w|#2||d2d6|900');
    const rules = problemRules(p, 0);
    expect(rules.words(p.fen)).toBe('White has king a1, grasshopper d2, pawn f2. Black has king a8, pawns d5 and h2.');
    expect(rules.read(p.fen, 'Gd6')).toMatchObject({ ok: true, from: 'd2', to: 'd6' });
    expect(rules.read(p.fen, 'Gd7')).toMatchObject({ ok: false });
    expect(rules.moveWords('k7/8/3G4/3p4/8/8/5P1p/K7 b - - 0 1', { from: 'd2', to: 'd6' })).toBe('White grasshopper d2 to d6');
  });
  it('lets a pawn become fairy pieces of the diagram', () => {
    const p = readProblem('pieces', 'x|8/P7/8/8/8/k7/8/K5G1|w|#2||a7a8|900');
    expect([...problemRules(p, 0).moves(p.fen).get('a7')!.get('a8')!.promo!].sort()).toEqual(['b', 'g', 'n', 'q', 'r']);
  });
  it('knows small boards and red lines', () => {
    expect(problemRules(readProblem('boards', 'x|k4/5/5/5/K4|w|#2||a1a2|900'), 0).size).toBe(5);
    expect(problemRules(grid, 0).grid).toBe(true);
    expect(problemRules(proof, 0).size).toBe(8);
  });
});

const s = () => useProblem.getState();
/** Lets answers of the solver and the pauses in between happen. */
const wait = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

describe('solving a problem', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    setDb(new MemoryBackend());
    await useFeats.getState().reload();
  });
  afterEach(() => {
    s().load(null);
    vi.useRealTimers();
  });
  const best = (p: Problem) => useFeats.getState().feats.get(p.id)?.best;

  it('answers right moves and writes the result down', async () => {
    s().load(morphy);
    expect(problemBoard(s())).toEqual({ fen: morphy.fen, lastMove: null });
    s().play('a1a6');
    expect(s().phase).toBe('wait');
    await wait();
    expect(s()).toMatchObject({ phase: 'think', at: 2 });
    s().play('b6b7');
    await wait();
    expect(s()).toMatchObject({ phase: 'done', outcome: 'good' });
    expect(s().expansion!.replies.length).toBeGreaterThan(5);
    expect(s().misses.length).toBeGreaterThan(0);
    expect(best(morphy)).toBe('good');
  });
  it('shows what refutes a wrong move and gives another try', async () => {
    s().load(morphy);
    s().play('a1a2');
    await wait();
    expect(s()).toMatchObject({ phase: 'wrong', tries: 1, refutation: { san: 'a6' } });
    s().retry();
    expect(s()).toMatchObject({ phase: 'think', at: 0 });
    s().play('a1a6');
    await wait();
    s().play('b6b7');
    await wait();
    expect(s().outcome).toBe('help');
    // The next time it works at once.
    s().load(morphy);
    s().play('a1a6');
    await wait();
    s().play('b6b7');
    await wait();
    expect(useFeats.getState().feats.get(morphy.id)).toMatchObject({ best: 'good', n: 2 });
  });
  it('hints at the piece, then at its square, and shows the way', async () => {
    s().load(morphy);
    s().ask();
    await wait();
    expect(s()).toMatchObject({ hints: 1, hint: { from: 'a1', to: 'a6' } });
    s().ask();
    expect(s().hints).toBe(2);
    s().show();
    await wait(6000);
    expect(s()).toMatchObject({ phase: 'done', outcome: 'bad', at: 3 });
    expect(best(morphy)).toBe('bad');
  });
  it('walks through the solution and its variations afterwards', async () => {
    s().load(morphy);
    s().show();
    await wait(6000);
    s().go(1);
    await wait(10);
    expect(problemBoard(s())!.lastMove).toEqual({ from: 'a1', to: 'a6' });
    const other = s().expansion!.replies.find((r) => r.san === 'Be5')!;
    s().explore(other.uci);
    s().explore(other.answers[0].uci);
    await wait(10);
    expect(s().steps.map((x) => x.san)).toEqual(['Ra6', 'Be5', 'Rxa7#']);
    // The reader's result is written down only once.
    expect(useFeats.getState().feats.get(morphy.id)!.n).toBe(1);
  });
  it('lets both sides move in a helpmate and judges the end', async () => {
    s().load(helpmate);
    for (const m of ['h4h3', 'e2f1', 'h3h2']) s().play(m);
    expect(s()).toMatchObject({ phase: 'think', at: 3 });
    s().play('d1e3');
    expect(s()).toMatchObject({ phase: 'wrong', tries: 1 });
    s().retry();
    s().back();
    expect(s().at).toBe(2);
    s().play('h3h2');
    s().play('d1f2');
    expect(s()).toMatchObject({ phase: 'done', outcome: 'help' });
  });
  it('says that the line on the board leads nowhere', () => {
    s().load(helpmate);
    s().play('h4h3');
    s().play('e2f2');
    s().ask();
    expect(s()).toMatchObject({ astray: true, hint: null });
    s().show();
    // The right move stays, the wrong one goes.
    expect(s().at).toBe(1);
  });
  it('compares the end of a proof game with the diagram', () => {
    s().load(proof);
    expect(problemBoard(s())!.fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    for (const m of ['e2e3', 'd7d5', 'f1c4', 'a7a6', 'c4d5']) s().play(m);
    // Black's pawn stands on a6 here, not on a7.
    expect(s().phase).toBe('wrong');
    s().load({ ...proof, fen: 'rnbqkbnr/1pp1pppp/p7/3B4/8/4P3/PPPP1PPP/RNBQK1NR b - - 0 1' });
    for (const m of ['e2e3', 'd7d5', 'f1c4', 'a7a6', 'c4d5']) s().play(m);
    expect(s()).toMatchObject({ phase: 'done', outcome: 'good' });
  });
});

describe('choosing the next problem', () => {
  const all = [900, 1100, 1300, 1700].map((rating, i): Problem => ({ ...morphy, id: `mate2-${i}`, rating }));
  beforeEach(async () => {
    setDb(new MemoryBackend());
    await Promise.all([useFeats.getState().reload(), usePractice.getState().reload()]);
    useProblemsView.setState({ type: null, form: null, level: null, open: false });
  });
  it('goes on from the current one and leaves out what is solved', () => {
    expect(nextProblem(all, null)!.id).toBe('mate2-0');
    expect(nextProblem(all, all[1])!.id).toBe('mate2-2');
    expect(nextProblem(all, all[3])!.id).toBe('mate2-0');
    for (const id of ['mate2-0', 'mate2-1', 'mate2-2']) useFeats.getState().record(id, 'good', 1);
    expect(nextProblem(all, all[2])!.id).toBe('mate2-3');
    useFeats.getState().record('mate2-3', 'good', 1);
    expect(nextProblem(all, all[2])).toBeNull();
  });
  it('starts at the level of the reader', () => {
    usePractice.getState().place(1450);
    expect(nextProblem(all, null)!.id).toBe('mate2-2');
  });
  it('keeps to the filters', () => {
    useProblemsView.getState().set({ level: 'hard' });
    expect(all.filter((p) => fitsView(p, useProblemsView.getState())).map((p) => p.id)).toEqual(['mate2-3']);
    expect(nextProblem(all, null)!.id).toBe('mate2-3');
  });
});
