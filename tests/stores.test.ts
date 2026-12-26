// The stores that keep games, reviews, puzzles and names in step. Storage falls back to memory here.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { isCurrent, type GameDigest } from '@/core/stats/digest';

vi.mock('@/audio/sound', () => ({ playMove: () => {}, playLabel: () => {}, soundForSan: () => 'move' }));
const network = vi.hoisted(() => ({ down: false }));
vi.mock('@/workers/services', async (original) => {
  const book = (await import('../scripts/lib/node-data')).nodeBook();
  return { ...(await original<typeof import('@/workers/services')>()), openingBook: async () => { if (network.down) throw new Error('offline'); return book; } };
});
const { getDb } = await import('@/db/db');
const { absorb, chooseSide, claimName, dropName, openReview, refreshDerived, sideUnknown } = await import('@/store/derived');
const { addFound } = await import('@/store/addGames');
const { useLibrary } = await import('@/store/library');
const { useSettings } = await import('@/store/settings');
const { useTraining } = await import('@/store/training');
const { explorerFen, useExplorer } = await import('@/store/explorer');
// Adding games also opens them.
vi.stubGlobal('location', { hash: '' });

const load = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const { game, review } = load('trap');
const T0 = new Date(2026, 4, 10, 12).getTime();
const training = () => useTraining.getState();
const library = () => useLibrary.getState();
const mistakes = () => training().puzzles.filter((p) => p.kind === 'mistake');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  network.down = false;
  const db = await getDb();
  for (const s of ['games', 'reviews', 'puzzles', 'attempts'] as const) await db.clear(s);
  useLibrary.setState({ games: [], loaded: true });
  useTraining.setState({ puzzles: [], log: [], session: null, loaded: true });
  useSettings.setState({ usernames: [] });
});

/** Adds the game as it stands after a review. */
async function reviewed(over: Partial<GameRecord> = {}): Promise<GameRecord> {
  const g = { ...game, ...over };
  await library().add([g]);
  await (await getDb()).put('reviews', g.id, review);
  await absorb(g, review);
  return library().get(g.id)!;
}

describe('after a review', () => {
  it('the game carries its summary and its mistakes become puzzles', async () => {
    const g = await reviewed({ userColor: 'b' });
    expect(g.review).toMatchObject({ state: 'done', digest: { sides: { b: { moves: review.moves.filter((m) => m.color === 'b').length } } } });
    expect(mistakes().length).toBeGreaterThan(0);
    for (const p of mistakes()) expect(p.exercise.side).toBe('b');
    expect(await (await getDb()).count('puzzles')).toBe(training().puzzles.length);
  });
  it('reviewing again keeps what was learned', async () => {
    const g = await reviewed({ userColor: 'b' });
    const id = mistakes()[0].id;
    training().record(id, 'good');
    await absorb(g, review);
    expect(training().puzzles.find((p) => p.id === id)!.schedule).toMatchObject({ interval: 1, seen: 1 });
  });
  it('removing the game removes its puzzles', async () => {
    const g = await reviewed({ userColor: 'b' });
    await library().remove([g.id]);
    expect(training().puzzles).toEqual([]);
    expect(await (await getDb()).count('puzzles')).toBe(0);
    expect(await (await getDb()).count('reviews')).toBe(0);
  });
});

describe('the same game from another export', () => {
  const pgn = (tags: string, moves = '1. e4 e5 2. Nf3 Nc6') => toRecord(parsePgn(`[White "Maple"]\n[Black "Rival"]\n${tags}\n\n${moves} 1-0`)[0], 'pgn');
  const shared = pgn('[Date "2026.05.01"]\n[ECO "C44"]');
  const full = pgn('[Site "https://lichess.org/abcdefgh"]\n[UTCDate "2026.05.01"]\n[UTCTime "22:10:05"]\n[TimeControl "180"]', '1. e4 {[%clk 0:02:59]} e5 {[%clk 0:02:58]} 2. Nf3 {[%clk 0:02:57]} Nc6 {[%clk 0:02:50]}');
  it('is one game, with what the better copy knows', async () => {
    expect(new Set([shared.id, full.id]).size).toBe(2);
    await library().add([{ ...shared, review: { state: 'done' } as GameRecord['review'], opening: 'From the review' }]);
    const [stored] = await library().add([{ ...full, userColor: 'w' }]);
    expect(library().games).toEqual([stored]);
    expect(stored).toMatchObject({ id: shared.id, url: 'https://lichess.org/abcdefgh', userColor: 'w', opening: 'From the review', review: { state: 'done' }, timeControl: { speed: 'blitz' } });
    expect(stored.moves[0].clock).toBe(179);
    // The poorer copy takes nothing away again, and a new address changes nothing.
    await library().add([shared]);
    await library().add([pgn('[Site "https://lichess.org/game/abcdefgh"]\n[UTCDate "2026.05.01"]\n[UTCTime "22:10:05"]')]);
    expect(library().games).toEqual([stored]);
    expect(await (await getDb()).count('games')).toBe(1);
  });
  it('is not a rematch, another day or other moves', async () => {
    const others = [
      pgn('[UTCDate "2026.05.01"]\n[UTCTime "22:14:00"]'),
      pgn('[Date "2026.05.04"]'),
      pgn('[Date "2026.05.01"]', '1. e4 e5 2. Nf3 Nf6'),
      { ...shared, id: 'x', white: shared.black, black: shared.white },
    ];
    await library().add([full, ...others]);
    expect(library().games).toHaveLength(5);
  });
});

describe('whose game it is', () => {
  it('has no mistakes to train until the side is known', async () => {
    const g = await reviewed({ userColor: null });
    expect(mistakes()).toEqual([]);
    await chooseSide(g.id, 'w');
    expect(mistakes().length).toBeGreaterThan(0);
    for (const p of mistakes()) expect(p.exercise.side).toBe('w');
    await chooseSide(g.id, 'b');
    for (const p of mistakes()) expect(p.exercise.side).toBe('b');
  });
  it('claims every game under a name, and lets go of them again', async () => {
    const as = (id: string, white: string, black: string): Partial<GameRecord> => ({ id, userColor: null, white: { name: white, rating: null }, black: { name: black, rating: null } });
    await reviewed(as('a', 'Maple', 'Rival'));
    await reviewed(as('b', 'Rival', 'maple'));
    await reviewed(as('c', 'Rival', 'Other'));
    expect(await claimName('MAPLE')).toBe(2);
    expect(['a', 'b', 'c'].map((id) => library().get(id)!.userColor)).toEqual(['w', 'b', null]);
    expect(useSettings.getState().usernames).toEqual(['MAPLE']);
    expect(new Set(mistakes().map((p) => p.gameId))).toEqual(new Set(['a', 'b']));
    await dropName('Maple');
    expect(['a', 'b', 'c'].map((id) => library().get(id)!.userColor)).toEqual([null, null, null]);
    expect(mistakes()).toEqual([]);
  });
  it('takes the word of the reader about games found by username', async () => {
    const found = (id: string, white: string, black: string, userColor: 'w' | 'b'): GameRecord => ({ ...game, id, userColor, source: 'lichess', importedAt: T0, white: { name: white, rating: null }, black: { name: black, rating: null }, review: { state: 'none' } });
    useSettings.setState({ usernames: ['Me'], strangersUntil: 0 });
    // Somebody else's games. In one of them the reader was the opponent.
    await addFound('Rival', [found('a', 'Rival', 'Other', 'w'), found('b', 'me', 'Rival', 'b')], false);
    expect(['a', 'b'].map((id) => library().get(id)!.userColor)).toEqual([null, 'w']);
    expect(useSettings.getState().usernames).toEqual(['Me']);
    expect(library().games.some((g) => sideUnknown(g, useSettings.getState().strangersUntil))).toBe(false);
    // Another account of the reader.
    await addFound('Second', [found('c', 'Other', 'Second', 'b')], true);
    expect(library().get('c')!.userColor).toBe('b');
    expect(useSettings.getState().usernames).toEqual(['Me', 'Second']);
  });
  it('still asks about older games after a stranger\'s were added', async () => {
    useSettings.setState({ strangersUntil: 0 });
    await library().add([{ ...game, id: 'old', userColor: null, source: 'pgn', importedAt: T0 }]);
    await addFound('Rival', [{ ...game, id: 'new', source: 'lichess', importedAt: T0 }], false);
    expect(sideUnknown(library().get('old')!, useSettings.getState().strangersUntil)).toBe(true);
  });
  it('brings an old summary up to date', async () => {
    const g = await reviewed({ userColor: 'b' });
    await library().update([{ ...g, review: { ...g.review, digest: undefined } as GameRecord['review'] }]);
    useTraining.setState({ puzzles: [] });
    await refreshDerived();
    expect(library().get(g.id)!.review).toMatchObject({ digest: { sides: {} } });
    expect(mistakes().length).toBeGreaterThan(0);
  });
});

describe('a stored review', () => {
  it('opens as it is, or under the rules of today', async () => {
    const g = await reviewed();
    expect(await openReview(g)).toEqual(review);
    const old = { ...review, rules: 0, moves: review.moves.map((m) => ({ ...m, label: 'good' as const })) };
    await (await getDb()).put('reviews', g.id, old);
    const now = await openReview(g);
    expect(now!.moves.map((m) => m.label)).toEqual(review.moves.map((m) => m.label));
    expect(await (await getDb()).get<GameReview>('reviews', g.id)).toEqual(now);
  });
  it('is refreshed for good only once the opening book is there', async () => {
    const g = await reviewed();
    // Without the book, theory is only known by its label.
    const old = { ...review, rules: 0, moves: review.moves.map((m) => ({ ...m, label: m.label === 'book' ? m.label : ('good' as const) })) };
    await (await getDb()).put('reviews', g.id, old);
    await library().update([{ ...g, review: { ...g.review, digest: undefined } as GameRecord['review'] }]);
    const summary = () => library().get(g.id)!.review as { digest?: GameDigest };
    network.down = true;
    expect((await openReview(g))!.moves.map((m) => m.label)).toEqual(review.moves.map((m) => m.label));
    await refreshDerived();
    expect(isCurrent(summary().digest)).toBe(false);
    expect(await (await getDb()).get<GameReview>('reviews', g.id)).toEqual(old);
    network.down = false;
    await refreshDerived();
    expect(isCurrent(summary().digest)).toBe(true);
    expect((await (await getDb()).get<GameReview>('reviews', g.id))!.rules).toBe(review.rules);
  });
  it('that is lost or damaged leaves the game ready for a new one', async () => {
    for (const broken of [undefined, { ...review, positions: review.positions.slice(1) }, { gameId: game.id, moves: [{}] }, 'nonsense']) {
      const g = await reviewed({ userColor: 'b' });
      const db = await getDb();
      if (broken === undefined) await db.delete('reviews', [g.id]);
      else await db.put('reviews', g.id, broken);
      expect(await openReview(g)).toBeNull();
      expect(library().get(g.id)!.review).toEqual({ state: 'none' });
    }
  });
  it('that is damaged does not keep the others from being refreshed', async () => {
    const stale = (g: GameRecord) => library().update([{ ...g, review: { ...g.review, digest: undefined } as GameRecord['review'] }]);
    const bad = await reviewed({ id: 'bad' });
    const good = await reviewed({ id: 'good', white: { name: 'Somebody else', rating: null } });
    await stale(bad);
    await stale(good);
    await (await getDb()).put('reviews', 'bad', { gameId: 'bad' });
    await refreshDerived();
    expect(library().get('bad')!.review.state).toBe('none');
    expect(library().get('good')!.review).toMatchObject({ state: 'done', digest: { sides: {} } });
  });
});

describe('a training session', () => {
  beforeEach(async () => { await reviewed({ userColor: 'b' }); });
  const session = () => training().session!;
  it('schedules each answer and shows a missed puzzle once more', () => {
    expect(training().start('Your mistakes', { kind: 'mistake' })).toBe(true);
    const n = session().items.length;
    const first = session().items[0].puzzle.id;
    training().finish('again');
    expect(session().items).toHaveLength(n + 1);
    expect(session().items.at(-1)).toMatchObject({ repeat: true, result: null, puzzle: { id: first } });
    for (let i = 0; i < n; i++) { training().next(); training().finish('good'); }
    // The second try went well, so it is back on a one-day gap and is not repeated again.
    expect(session().items).toHaveLength(n + 1);
    expect(training().puzzles.find((p) => p.id === first)!.schedule).toMatchObject({ interval: 1, streak: 1, lapses: 1 });
    expect(training().log).toHaveLength(n + 1);
    training().next();
    expect(session().items[session().at]).toBeUndefined();
  });
  it('takes the first result only', () => {
    training().start('Your mistakes', {});
    training().finish('hard');
    training().finish('good');
    expect(session().items[0].result).toBe('hard');
    expect(training().log).toHaveLength(1);
  });
  it('does not stretch the gap when a puzzle is practised early', () => {
    const id = mistakes()[0].id;
    const at = () => training().puzzles.find((p) => p.id === id)!.schedule;
    training().record(id, 'good');
    const planned = at();
    vi.setSystemTime(T0 + 3_600_000);
    training().record(id, 'good');
    expect(at()).toEqual(planned);
    training().record(id, 'again');
    expect(at()).toMatchObject({ interval: 0, lapses: 1 });
  });
  it('ignores results for positions that are not puzzles', () => {
    training().record('nothing:3', 'good');
    expect(training().log).toEqual([]);
  });
  it('has nothing to start without a match', () => {
    expect(training().start('Skewer', { kind: 'trap', theme: 'skewer' })).toBe(false);
    expect(training().session).toBeNull();
  });
});

describe('the explorer', () => {
  const x = () => useExplorer.getState();
  it('walks a line, keeps what lies ahead and branches off', () => {
    x().open([], 'any');
    for (const uci of ['e2e4', 'c7c5', 'g1f3']) x().play(uci);
    expect(x().line.map((m) => m.san)).toEqual(['e4', 'c5', 'Nf3']);
    x().goto(1);
    expect(explorerFen(x())).toContain(' b ');
    x().play('c7c5');
    expect([x().at, x().line.length]).toEqual([2, 3]);
    x().play('b1c3');
    expect(x().line.map((m) => m.san)).toEqual(['e4', 'c5', 'Nc3']);
    x().goto(99);
    expect(x().at).toBe(3);
    x().goto(-4);
    expect(x().at).toBe(0);
  });
  it('ignores moves that are not legal', () => {
    x().open(['e2e4'], 'w');
    x().play('e2e4');
    expect(x().line).toHaveLength(1);
  });
});
