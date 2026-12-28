// The plan as it is kept, what its tasks open, and the way back from them. Storage falls back to memory here.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameReview } from '@/core/review/types';
import type { GameRecord } from '@/core/types';

vi.mock('@/audio/sound', () => ({ playMove: () => {}, playLabel: () => {}, soundForSan: () => 'move' }));
let daily: { id: string }[] = [{ id: 'monday' }];
vi.mock('@/workers/puzzles', () => ({ shelf: { index: async () => ({ openings: ['Sicilian Defense'], ladders: 1, days: ['monday'] }), read: async () => daily, draw: async () => [] } }));
vi.stubGlobal('location', { hash: '' });
vi.stubGlobal('history', { replaceState: () => {} });

const { getDb } = await import('@/db/db');
const { ENDINGS } = await import('@/core/endgames/catalog');
const { gather } = await import('@/core/plan/gather');
const { endOf, midnightOf } = await import('@/core/plan/week');
const { THEME_IDS } = await import('@/core/puzzles/themes');
const { PLAN_KEY, usePlan } = await import('@/store/plan');
const { markSeen } = await import('@/store/derived');
const { useLibrary } = await import('@/store/library');
const { parseHash, toHash, useRoute } = await import('@/store/route');
const { useRun } = await import('@/store/run');
const { useTraining } = await import('@/store/training');
const { startTask, wordsFor } = await import('@/ui/plan/tasks');
type Sources = Parameters<typeof gather>[0];
type Task = Parameters<typeof wordsFor>[0];

const { game, review } = JSON.parse(readFileSync(new URL('../e2e/fixtures/trap.json', import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const T0 = new Date(2026, 10, 18, 20).getTime();
const DAY = 86_400_000;
const nothing: Sources = { career: [], library: [], solves: [], puzzleRating: 1000, feats: new Map(), answers: [], runs: [], mistakes: 0, openings: new Set() };
const data = (now = T0, over: Partial<Sources> = {}) => gather({ ...nothing, ...over }, now);
const plan = () => usePlan.getState();
const stored = async () => (await getDb()).get<{ minutes: number; week: { tasks: Task[] } | null; past: unknown[]; goal: unknown }>('meta', PLAN_KEY);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  await (await getDb()).delete('meta', [PLAN_KEY]);
  await plan().reload();
  useLibrary.setState({ games: [], loaded: true });
  useTraining.setState({ puzzles: [], log: [], session: null, loaded: true });
  useRun.setState({ plan: null, items: [], at: 0 });
  useRoute.setState({ screen: 'plan' }, true);
  location.hash = '';
});

describe('a kept plan', () => {
  it('begins with twenty minutes a day and is still there after a restart', async () => {
    expect(plan()).toMatchObject({ loaded: true, minutes: 20, week: null, past: [], goal: null });
    plan().begin(data(), 30);
    plan().setGoal({ line: 'chesscom-blitz', rating: 1300, start: 1259, at: T0 });
    const { week } = plan();
    expect(week!.tasks.length).toBeGreaterThanOrEqual(4);
    await vi.waitFor(async () => expect(await stored()).toMatchObject({ minutes: 30, goal: { rating: 1300 } }));
    usePlan.setState({ minutes: 20, week: null, goal: null });
    await plan().reload();
    expect(plan()).toMatchObject({ minutes: 30, week, goal: { rating: 1300, start: 1259 } });
  });
  it('files the week before, with what came of it', () => {
    plan().begin(data());
    const first = plan().week!;
    const daily = Array.from({ length: 5 }, (_, i) => ({ key: `d${i}`, id: 'x', at: T0 + i * DAY + 1000, mode: 'daily' as const, day: i, result: 'good' as const, ms: 1, rating: 900, spread: 60, themes: [THEME_IDS.indexOf('fork')], opening: null, fen: '', moves: '' }));
    const later = endOf(first) + 5 * DAY;
    plan().begin(data(later, { solves: daily }));
    expect(plan().past).toHaveLength(1);
    expect(plan().past[0]).toMatchObject({ from: first.from, to: endOf(first), done: 1, of: first.tasks.length });
    expect(plan().week!.from).toBe(midnightOf(later));
    // The time there is stays as it was chosen.
    expect(plan().minutes).toBe(20);
  });
  it('does not file a week that was given up on its first day', () => {
    plan().begin(data());
    plan().begin(data(T0 + 3_600_000), 45);
    expect(plan().past).toEqual([]);
    expect(plan().minutes).toBe(45);
  });
  it('swaps a task and keeps the others', () => {
    plan().swap(data(), 'rated');
    expect(plan().week).toBeNull();
    plan().begin(data());
    const before = plan().week!.tasks;
    plan().swap(data(), before[0].id);
    const after = plan().week!.tasks;
    expect(after[0].id).not.toBe(before[0].id);
    expect(after.slice(1)).toEqual(before.slice(1));
  });
});

describe('a task', () => {
  const kinds: Task[] = [
    ...THEME_IDS.map((theme): Task => ({ id: `theme:${theme}`, kind: 'theme', theme, goal: 5 })), ...ENDINGS.map((e): Task => ({ id: e.id, kind: 'ending', ending: e.id, goal: 1 })),
    ...(['castle', 'clock', 'convert', 'survive', 'pause', 'short'] as const).map((habit): Task => ({ id: habit, kind: 'habit', habit, goal: 3 })),
    { id: 'o', kind: 'opening', opening: 'Sicilian Defense', goal: 5 }, { id: 'rated', kind: 'rated', goal: 5 }, { id: 'mistakes', kind: 'mistakes', goal: 5 }, { id: 'sprint', kind: 'sprint', goal: 2 }, { id: 'daily', kind: 'daily', goal: 5 },
    { id: 'review', kind: 'review', losses: true, goal: 3 }, { id: 'review', kind: 'review', losses: false, goal: 3 },
  ];
  it('has a name, a picture and a unit, whatever it is', () => {
    for (const t of kinds) {
      const w = wordsFor(t);
      expect(w.name, t.id).toMatch(/^[A-Z].*[^.]$/);
      expect(w.art, t.id).toMatch(/^<.+>$/s);
      expect(w.unit.every(Boolean)).toBe(true);
      if (w.hint) expect(w.hint, t.id).toMatch(/^[A-Z].*\.$/);
    }
  });
  it('opens what it asks for, and leads back to the plan', async () => {
    const run = () => useRun.getState().plan!;
    startTask({ id: 'x', kind: 'theme', theme: 'fork', goal: 20 }, 6);
    expect(run()).toMatchObject({ mode: 'set', title: 'Fork and double attack', back: { screen: 'plan' }, count: 6, query: { themes: ['fork'] }, follow: 0 });
    expect(location.hash).toBe('#solve');
    startTask({ id: 'x', kind: 'opening', opening: 'Sicilian Defense', goal: 20 }, 0);
    expect(run()).toMatchObject({ title: 'Sicilian Defense', count: 1, query: { opening: 'Sicilian Defense' } });
    startTask({ id: 'x', kind: 'rated', goal: 20 }, 4);
    expect(run()).toMatchObject({ mode: 'rated', count: 4, back: { screen: 'plan' } });
    for (const [t, hash] of [[{ id: 'x', kind: 'sprint', goal: 1 }, '#puzzles-sprint'], [{ id: 'x', kind: 'ending', ending: 'lucena', goal: 1 }, '#endgame-endgame-lucena'], [{ id: 'x', kind: 'habit', habit: 'castle', goal: 1 }, '#play']] as [Task, string][]) {
      startTask(t, 1);
      expect(location.hash).toBe(hash);
    }
    // The puzzle of the day starts at once. Without one its page is the place to go.
    startTask({ id: 'daily', kind: 'daily', goal: 1 }, 1);
    await vi.waitFor(() => expect(run()).toMatchObject({ mode: 'daily', back: { screen: 'plan' }, day: expect.any(Number) }));
    expect(location.hash).toBe('#solve');
    daily = [];
    startTask({ id: 'daily', kind: 'daily', goal: 1 }, 1);
    await vi.waitFor(() => expect(location.hash).toBe('#puzzles-daily'));
  });
  it('opens the latest game that waits for a look', async () => {
    const own: GameRecord = { ...game, userColor: 'b', review: { state: 'none' } };
    const lost = own.result === '1-0';
    await useLibrary.getState().add([{ ...own, id: 'older', playedAt: T0 - 3 * DAY }, { ...own, id: 'newer', moves: own.moves.slice(0, -2), playedAt: T0 - DAY }]);
    startTask({ id: 'review', kind: 'review', losses: lost, goal: 2 }, 2);
    expect(location.hash).toBe('#review-newer');
    // Nothing waits any more: the list of games is the place to go.
    useLibrary.setState({ games: [] });
    startTask({ id: 'review', kind: 'review', losses: lost, goal: 2 }, 2);
    expect(location.hash).toBe('#games');
  });
  it('trains mistakes and comes back when it is closed', async () => {
    const own: GameRecord = { ...game, userColor: 'b' };
    await useTraining.getState().sync(own, review);
    startTask({ id: 'mistakes', kind: 'mistakes', goal: 5 }, 5);
    expect(location.hash).toBe('#train');
    expect(useTraining.getState().session!.back).toEqual({ screen: 'plan' });
    useRoute.setState({ screen: 'train' }, true);
    useTraining.getState().quit();
    expect(useRoute.getState()).toEqual({ screen: 'plan' });
    // Started from anywhere else, it stays on its own page.
    useRoute.setState({ screen: 'train' }, true);
    useTraining.getState().start('Your mistakes', { kind: 'mistake' });
    useTraining.getState().quit();
    expect(useRoute.getState()).toEqual({ screen: 'train' });
  });
});

describe('a look at a review', () => {
  it('is remembered once, and only when there is a review', async () => {
    const own: GameRecord = { ...game, id: 'g', userColor: 'b', review: { state: 'none' } };
    await useLibrary.getState().add([own]);
    const seen = () => { const r = useLibrary.getState().get('g')!.review; return r.state === 'done' ? r.seen : null; };
    await markSeen('g');
    expect(seen()).toBeNull();
    await useLibrary.getState().update([{ ...own, review: { state: 'done', preset: 'standard', at: T0, white: null, black: null } as unknown as GameRecord['review'] }]);
    await markSeen('g', T0 + 5);
    await markSeen('g', T0 + 9);
    expect(seen()).toBe(T0 + 5);
    await markSeen('not there');
  });
});

describe('addresses', () => {
  it('lead to the plan and to every page of the statistics', () => {
    expect(parseHash('#plan')).toEqual({ screen: 'plan' });
    expect(parseHash('#insights')).toEqual({ screen: 'insights' });
    for (const id of ['rating', 'results', 'openings', 'time', 'style', 'moves', 'puzzles']) {
      expect(parseHash(`#insights-${id}`)).toEqual({ screen: 'insights', id });
      expect(toHash({ screen: 'insights', id })).toBe(`#insights-${id}`);
    }
    expect(toHash({ screen: 'plan', id: 'x' })).toBe('#plan');
  });
});
