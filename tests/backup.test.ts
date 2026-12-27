import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';
import { getDb, MemoryBackend, setDb } from '@/db/db';
import { allGamesPgn, deleteEverything, makeBackup, readBackup, restoreBackup, storageFacts } from '@/store/backup';
import { absorb } from '@/store/derived';
import { useFeats } from '@/store/feats';
import { useLibrary } from '@/store/library';
import { usePractice } from '@/store/practice';
import { DEFAULT_SETTINGS, knownSettings, useSettings } from '@/store/settings';
import { useTraining } from '@/store/training';
import { parsePgn } from '@/core/pgn/parse';

const { game, review } = JSON.parse(readFileSync(new URL('../e2e/fixtures/trap.json', import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const mine: GameRecord = { ...game, userColor: 'w', review: { state: 'none' } };
const other: GameRecord = { ...mine, id: 'other', userColor: null, black: { name: 'Somebody else', rating: null } };

async function fresh() {
  setDb(new MemoryBackend());
  useLibrary.setState({ loaded: false, games: [] });
  useTraining.setState({ loaded: false, puzzles: [], log: [], session: null });
  useSettings.setState({ ...DEFAULT_SETTINGS });
  await Promise.all([usePractice.getState().reload(), useFeats.getState().reload()]);
}

/** A library with one reviewed game, one plain one, and an answered puzzle. */
async function fill() {
  await useLibrary.getState().add([mine, other]);
  await (await getDb()).put('reviews', mine.id, review);
  await absorb(useLibrary.getState().get(mine.id)!, review);
  const { puzzles, record } = useTraining.getState();
  record(puzzles[0].id, 'good');
  useSettings.getState().set({ board: 'walnut', coach: 'sable', usernames: ['anna'] });
  return puzzles[0].id;
}

beforeEach(fresh);

describe('backup', () => {
  it('brings everything back in an empty browser', async () => {
    const answered = await fill();
    const before = { games: useLibrary.getState().games, puzzles: useTraining.getState().puzzles, log: useTraining.getState().log };
    const { blob, name } = await makeBackup(new Date(2026, 11, 5).getTime());
    expect(name).toBe('hindsight-2026-12-05.json.gz');
    await fresh();
    const b = await readBackup(blob);
    expect([b.games.length, b.reviews.length, b.answers.length]).toEqual([2, 1, 1]);
    expect(await restoreBackup(b, true)).toEqual({ games: 2, reviews: 1, puzzles: 0 });
    const byId = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
    expect(byId(useLibrary.getState().games)).toEqual(byId(before.games));
    expect(byId(useTraining.getState().puzzles)).toEqual(byId(before.puzzles));
    expect(useTraining.getState().log).toEqual(before.log);
    expect(useTraining.getState().puzzles.find((p) => p.id === answered)!.schedule.seen).toBe(1);
    expect(await (await getDb()).get('reviews', mine.id)).toEqual(review);
    expect(useSettings.getState()).toMatchObject({ board: 'walnut', coach: 'sable', usernames: ['anna'] });
  });
  it('leaves games and training alone that are here already', async () => {
    const answered = await fill();
    const b = await readBackup((await makeBackup()).blob);
    useTraining.getState().record(answered, 'again');
    useSettings.getState().set({ board: 'purple', usernames: ['bert'] });
    expect(await restoreBackup(b, false)).toEqual({ games: 0, reviews: 0, puzzles: 0 });
    expect(useTraining.getState().puzzles.find((p) => p.id === answered)!.schedule.seen).toBe(2);
    expect(useTraining.getState().log).toHaveLength(2);
    expect(useSettings.getState()).toMatchObject({ board: 'purple', usernames: ['bert'] });
  });
  it('adds a review to a game that has none yet', async () => {
    await fill();
    const b = await readBackup((await makeBackup()).blob);
    await fresh();
    await useLibrary.getState().add([mine]);
    expect(await restoreBackup(b, false)).toEqual({ games: 1, reviews: 1, puzzles: 0 });
    expect(useLibrary.getState().get(mine.id)!.review.state).toBe('done');
  });
  it('takes puzzle results along and adds them up', async () => {
    const p = { id: 'abcde', fen: '6k1/3p1ppp/8/8/8/8/1R3PPP/R5K1 b - - 0 1', moves: ['d7d6', 'a1a8'], rating: 1200, spread: 80, themes: ['fork'], opening: null };
    const practice = usePractice.getState();
    practice.place(1200, 200);
    practice.record(p, 'rated', 'good', 1000);
    practice.addRun({ id: 'run', at: 1, mode: 'sprint', seconds: 180, score: 9, misses: 3, best: 900, row: 5, ms: 90_000 });
    practice.saveMix({ id: 'mix', name: 'Forks', themes: ['fork'], opening: null, from: 1000, to: 1400, count: 10, seconds: 0, at: 1 });
    const { rating } = usePractice.getState();
    const b = await readBackup((await makeBackup()).blob);
    expect(b).toMatchObject({ solves: [{ id: 'abcde' }], runs: [{ id: 'run' }], mixes: [{ id: 'mix' }], rating: { rating } });
    // Here already: nothing is doubled.
    expect(await restoreBackup(b, false)).toEqual({ games: 0, reviews: 0, puzzles: 0 });
    expect(usePractice.getState()).toMatchObject({ rating, log: { length: 1 }, runs: { length: 1 }, mixes: { length: 1 } });
    // Another browser with a rating that rests on fewer puzzles.
    await fresh();
    usePractice.getState().place(2000);
    expect(await restoreBackup(b, false)).toEqual({ games: 0, reviews: 0, puzzles: 1 });
    expect(usePractice.getState()).toMatchObject({ rating, log: { length: 1 } });
    // And one with more.
    await fresh();
    usePractice.getState().record({ ...p, id: 'x1' }, 'rated', 'good', 1);
    usePractice.getState().record({ ...p, id: 'x2' }, 'rated', 'good', 1);
    const { value } = usePractice.getState().rating;
    await restoreBackup(b, false);
    expect(usePractice.getState()).toMatchObject({ rating: { value, n: 2 }, log: { length: 3 } });
    await deleteEverything();
    expect(usePractice.getState()).toMatchObject({ placed: false, log: [], runs: [], mixes: [] });
  });
  it('joins the results of problems', async () => {
    const { record } = useFeats.getState();
    record('mate2-aaaaaa', 'bad', 9000);
    record('mate2-aaaaaa', 'help', 4000);
    record('help-bbbbbb', 'good', 3000);
    const b = await readBackup((await makeBackup()).blob);
    expect(b.feats.map((f) => [f.id, f.best, f.n])).toEqual([['mate2-aaaaaa', 'help', 2], ['help-bbbbbb', 'good', 1]]);
    expect((await restoreBackup(b, false)).puzzles).toBe(0);
    await fresh();
    useFeats.getState().record('mate2-aaaaaa', 'good', 2000);
    expect((await restoreBackup(b, false)).puzzles).toBe(1);
    const { feats } = useFeats.getState();
    // The best result, the later attempt, and the day on which it was solved first.
    expect(feats.get('mate2-aaaaaa')).toMatchObject({ best: 'good', last: 'good', n: 2, ms: 2000, solvedAt: b.feats[0].solvedAt });
    expect(feats.size).toBe(2);
    expect((await readBackup(new Blob([JSON.stringify({ app: 'hindsight', format: 2, feats: [{ id: 'x', best: 'great', last: 'good', n: 1, at: 1, ms: 1 }, { id: 'y' }, 4] })]))).feats).toEqual([]);
    await deleteEverything();
    expect(useFeats.getState().feats.size).toBe(0);
  });
  it('reads files that were not compressed', async () => {
    await fill();
    const { blob } = await makeBackup();
    const text = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    expect((await readBackup(new Blob([text]))).games).toHaveLength(2);
  });
  it('refuses other files in plain words', async () => {
    await expect(readBackup(new Blob(['hello']))).rejects.toThrow('not a Hindsight backup');
    await expect(readBackup(new Blob(['{"app":"other"}']))).rejects.toThrow('not a Hindsight backup');
    await expect(readBackup(new Blob([new Uint8Array([0x1f, 0x8b, 1, 2, 3])]))).rejects.toThrow('damaged');
    await expect(readBackup(new Blob(['{"app":"hindsight","format":99}']))).rejects.toThrow('newer version');
  });
  it('skips damaged records and keeps the rest', async () => {
    const reviewed: GameRecord = { ...mine, review: { state: 'done', preset: 'fast', at: 1, white: 70, black: 80 } };
    const raw = {
      app: 'hindsight', format: 1, made: 5, settings: { board: 'nope', coach: 'pip', sound: 'yes', extra: 1 },
      games: [reviewed, { id: 'broken' }, null, 7, { ...other, moves: [{ san: 'e4' }] }],
      reviews: [{ ...review, moves: review.moves.map((m, i) => (i === 3 ? { ...m, label: 'amazing' } : m)) }, {}],
      puzzles: [{ id: 'p', gameId: 'gone', exercise: { fen: 'x' }, schedule: { due: 1 } }], answers: [{ id: 'a' }],
    };
    const b = await readBackup(new Blob([JSON.stringify(raw)]));
    expect(b.games.map((g) => [g.id, g.review.state])).toEqual([[mine.id, 'none']]);
    expect([b.reviews, b.puzzles, b.answers]).toEqual([[], [], []]);
    expect(b.settings).toEqual({ coach: 'pip' });
  });
});

describe('settings from elsewhere', () => {
  it('keeps only what fits', () => {
    // What the Share dialog was set to can come from a file as well.
    expect(knownSettings({ share: { gifSize: 1e9, gifCount: 3, gifBest: 'yes', theme: 'light', pgn: { clocks: false, lines: 1 }, other: 1 } }).share).toEqual({ ...DEFAULT_SETTINGS.share, gifCount: 3, theme: 'light', pgn: { ...DEFAULT_SETTINGS.share.pgn, clocks: false } });
    expect(knownSettings({ theme: 'dark', volume: '1', usernames: ['a', 3, null], pieces: 'club', share: null, debug: true })).toEqual({ theme: 'dark', usernames: ['a'], pieces: 'club', debug: true });
    expect(knownSettings(null)).toEqual({});
  });
});

describe('own data', () => {
  it('can be counted, exported and deleted', async () => {
    await fill();
    expect(await storageFacts()).toMatchObject({ games: 2, reviews: 1, stored: false });
    expect(parsePgn(await allGamesPgn().text())).toHaveLength(2);
    await deleteEverything();
    expect(await storageFacts()).toMatchObject({ games: 0, reviews: 0, puzzles: 0, evaluations: 0 });
    expect([useLibrary.getState().games, useTraining.getState().puzzles, useTraining.getState().log, useSettings.getState().usernames]).toEqual([[], [], [], []]);
    expect(useSettings.getState().board).toBe('walnut');
  });
});
