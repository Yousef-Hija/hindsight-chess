import { describe, expect, it } from 'vitest';
import { findingsIn, gamesThatCount, levelOfPlayer, strengths, usualSpeed, weaknesses, type Evidence, type Finding } from '@/core/plan/findings';
import { gather, type Sources } from '@/core/plan/gather';
import { arrivalAt, nextGoal, paceOf } from '@/core/plan/goal';
import { doneOf, endingName, endingsFor, endOf, focusOf, makeWeek, midnightOf, swapTask, todayOf, weekShare, type Logs, type PlanWeek, type Task, type WeekInput } from '@/core/plan/week';
import { THEME_IDS } from '@/core/puzzles/themes';
import type { Solve } from '@/core/puzzles/log';
import type { Brief } from '@/core/stats/brief';

const NOW = new Date(2026, 10, 18, 20).getTime();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let n = 0;
const game = (over: Partial<Brief> = {}): Brief => ({
  id: `b${n++}`, at: NOW - DAY, from: 'chesscom', speed: 'blitz', rated: true, side: n % 2 ? 'w' : 'b', outcome: n % 4 < 2 ? 'win' : 'loss', end: 'resign', mine: 1200, theirs: 1200, opponent: 'Bo',
  opening: 'Italian Game', start: 'e4 e5', moves: 30, base: 180, lead: 0, behind: 0, final: 0, castled: 'k', castledAt: 6, queensOff: 0, endgame: '', clock: null, ...over,
});
/** Many games, a few hours apart, so that they don't join to sessions. */
const games = (count: number, over: (i: number) => Partial<Brief> = () => ({})): Brief[] =>
  Array.from({ length: count }, (_, i) => game({ at: NOW - (count - i) * 5 * HOUR, side: Math.floor(i / 4) % 2 ? 'w' : 'b', outcome: i % 4 < 2 ? 'win' : 'loss', ...over(i) }));
const solve = (theme: string, over: Partial<Solve> = {}): Solve => ({ key: `s${n++}`, id: 'x', at: NOW - HOUR, mode: 'set', result: 'good', ms: 9000, rating: 1200, spread: 60, themes: [THEME_IDS.indexOf(theme)], opening: null, fen: '', moves: '', ...over });

const evidence = (over: Partial<Evidence> = {}): Evidence => ({ now: NOW, games: [], level: 1400, reviewed: [], solves: [], puzzleRating: 1300, endings: { done: 9, of: 9 }, ...over });
/** Practised every day, so that only the games speak. */
const daily = Array.from({ length: 14 }, (_, i) => solve('fork', { at: NOW - i * DAY, result: i % 2 ? 'good' : 'bad', rating: 1300 }));
const found = (list: Brief[], over: Partial<Evidence> = {}) => findingsIn(evidence({ games: list, solves: daily, ...over }));
const of = (list: Finding[], area: Finding['area']) => list.find((f) => f.area === area);

describe('which games count', () => {
  it('takes the last year against people, or all when there are few', () => {
    const list = [...games(12), game({ at: NOW - 400 * DAY }), game({ from: 'here' })];
    expect(gamesThatCount(list, NOW)).toHaveLength(12);
    expect(gamesThatCount(list.slice(8), NOW)).toHaveLength(6);
  });
  it('reads the level at the usual speed, on one scale', () => {
    const list = [...games(30), ...games(3, () => ({ speed: 'rapid', mine: 1900 }))];
    expect(usualSpeed(list)).toBe('blitz');
    expect(levelOfPlayer(list)).toBeCloseTo(1200 + 260);
    expect(levelOfPlayer(games(5, () => ({ mine: null })))).toBeNull();
    expect(usualSpeed([])).toBeNull();
  });
});

describe('findings', () => {
  it('sees no weakness in ordinary games', () => {
    const all = found(games(120));
    expect(weaknesses(all)).toEqual([]);
    // Nobody lost on time, early or by mate here, which is better than usual.
    expect(all.map((f) => f.area).sort()).toEqual(['clock', 'early', 'habit', 'mated']);
  });
  it('sees won games that get away, and says how much there is to gain', () => {
    const list = games(200, (i) => (i % 4 === 0 ? { lead: 5, outcome: i % 8 ? 'win' : 'loss' } : i % 4 === 1 ? { outcome: 'win' } : {}));
    const f = of(found(list), 'convert')!;
    expect(f.title).toBe('Win the games you are winning');
    expect(f.text).toBe('You were three pawns ahead or more in 50 games and took 50% of the points. At your level 76% is usual.');
    // 0.256 of a point in a quarter of all games, and a little less because 50 games don't say everything.
    expect(f.gain).toBeCloseTo(25.6 * 0.25 * (50 / 70), 1);
    expect(f.compare).toMatchObject({ own: 50, unit: '%' });
    const good = of(found(games(200, (i) => (i % 4 === 0 ? { lead: 5, outcome: 'win' } : {}))), 'convert')!;
    expect(good.gain).toBeLessThan(0);
    expect(good.title).toBe('You bring your wins home');
  });
  it('says nothing about a handful of games', () => {
    expect(of(found(games(40, (i) => (i < 5 ? { lead: 5, outcome: 'loss' } : {}))), 'convert')).toBeUndefined();
    expect(found(games(8, () => ({ end: 'time', outcome: 'loss' })))).toHaveLength(1);
  });
  it('sees games thrown away on the clock, early losses and mates', () => {
    const list = games(120, (i) => (i % 4 === 3 ? { end: 'time', final: 1 } : i % 4 === 2 ? { moves: 14, end: 'mate' } : {}));
    const all = found(list);
    expect(of(all, 'clock')!.text).toMatch(/^25% of your blitz games were lost on time without being lost on the board\. At your level 7% is usual\.$/);
    expect(of(all, 'early')!.gain).toBeGreaterThan(0);
    expect(of(all, 'mated')!.compare!.own).toBeCloseTo(50);
  });
  it('compares colours and openings with the ratings', () => {
    const all = found(games(120, (i) => (i % 2 ? { side: 'w', opening: 'London System', outcome: i % 6 === 1 ? 'loss' : 'win' } : { side: 'b', opening: 'Sicilian Defense: Najdorf Variation', outcome: i % 6 === 0 ? 'win' : 'loss' })));
    expect(of(all, 'color')).toMatchObject({ title: 'Playing Black', about: { color: 'b' } });
    const lines = all.filter((f) => f.area === 'opening');
    expect(lines.map((f) => [f.title, f.gain > 0])).toEqual([['Sicilian Defense with Black', true], ['London System with White', false]]);
    // The same results against much stronger players are fine.
    const hard = found(games(120, (i) => ({ theirs: 1400, outcome: i % 4 ? 'loss' : 'win' })), { solves: [] });
    expect(hard.some((f) => f.area === 'opening')).toBe(false);
  });
  it('sees what a loss does to the next game', () => {
    // Three games in a row: a loss, another loss, then a win. Or: a win, then a win.
    const list = Array.from({ length: 60 }, (_, i) => { const at = NOW - (60 - i) * DAY; return i % 2 ? [game({ at, outcome: 'loss' }), game({ at: at + 600_000, outcome: 'loss' })] : [game({ at, outcome: 'win' }), game({ at: at + 600_000, outcome: 'win' })]; }).flat();
    const f = of(found(list), 'tilt')!;
    expect(f.text).toBe('In the game right after a loss you score 0%. After a win it is 100%.');
    expect(f.kind).toBe('head');
  });
  it('asks for puzzles, reviews and endings where they are missing', () => {
    const all = findingsIn(evidence({ endings: { done: 1, of: 12 }, solves: [solve('fork', { at: NOW - 3 * DAY })] }));
    expect(all.map((f) => f.area).sort()).toEqual(['basics', 'habit']);
    expect(of(all, 'habit')!.text).toMatch(/^You solved puzzles on 1 day in the last two weeks\./);
    expect(of(all, 'basics')!.text).toBe('You have played 1 of the 12 endings that fit your level to the end.');
  });
  it('sees a theme that lags behind', () => {
    const solves = [...daily.map((s) => ({ ...s, themes: [] })), ...Array.from({ length: 12 }, () => solve('pin', { result: 'bad', rating: 1100 })), ...Array.from({ length: 12 }, () => solve('skewer', { rating: 1500 }))];
    const all = findingsIn(evidence({ solves }));
    expect(all.filter((f) => f.area === 'theme').map((f) => [f.title, f.gain > 0])).toEqual([['Puzzles: pin', true], ['Puzzles: skewer', false]]);
  });
  it('sorts by what there is to gain', () => {
    const all = found(games(200, (i) => (i % 4 === 0 ? { lead: 5, outcome: 'loss' } : i % 4 === 1 ? { endgame: 'rook', outcome: 'win' } : {})));
    expect(all.map((f) => f.gain)).toEqual([...all.map((f) => f.gain)].sort((a, b) => b - a));
    expect(weaknesses(all)[0].area).toBe('convert');
    expect(strengths(all)[0].area).toBe('ending');
  });
});

const finding = (id: string, kind: Finding['kind'], gain: number, over: Partial<Finding> = {}): Finding => ({ id, area: 'theme', kind, gain, title: id, text: '', about: { theme: 'pin' }, ...over });
const input = (over: Partial<WeekInput> = {}): WeekInput => ({ evidence: evidence(), findings: [], minutes: 20, done: new Set(), openings: new Set(['Sicilian Defense']), mistakes: 0, waiting: { games: 0, losses: 0 }, ...over });
const logs = (over: Partial<Logs> = {}): Logs => ({ solves: [], games: [], reviews: [], answers: [], feats: new Map(), runs: [], ...over });

describe('making a week', () => {
  it('takes three points of different kinds, and last week\'s step back', () => {
    const list = [finding('a', 'tactics', 5), finding('b', 'tactics', 4), finding('c', 'endgames', 3), finding('d', 'king', 2), finding('e', 'clock', -4)];
    expect(focusOf(list).map((f) => f.id)).toEqual(['a', 'c', 'd']);
    expect(focusOf(list, ['a']).map((f) => f.id)).toEqual(['b', 'c', 'd']);
    // With nothing else to do, two of a kind are fine as long as they are about different things.
    expect(focusOf([finding('a', 'tactics', 5), finding('b', 'tactics', 4), finding('c', 'tactics', 3, { area: 'defend' })]).map((f) => f.id)).toEqual(['a', 'c']);
  });
  it('puts what the own games show before advice for everybody', () => {
    const list = [finding('review', 'practice', 3, { area: 'review' }), finding('basics', 'endgames', 2, { area: 'basics' }), finding('a', 'king', 0.5, { area: 'mated' }), finding('habit', 'practice', 2, { area: 'habit' })];
    expect(weaknesses(list).map((f) => f.id)).toEqual(['a', 'review', 'basics', 'habit']);
    expect(focusOf(list).map((f) => f.id)).toEqual(['a', 'review', 'basics']);
    const w = makeWeek(input({ findings: list, waiting: { games: 9, losses: 5 } }));
    // Every point of focus has something to do.
    expect(w.focus.map((f) => w.tasks.filter((t) => t.why === f.id).length)).toEqual([2, 1, 2]);
    expect(makeWeek(input({ findings: [list[3]] })).tasks.find((t) => t.kind === 'daily')!.why).toBe('habit');
  });
  it('gives a beginner without games something to start with', () => {
    const w = makeWeek(input({ evidence: evidence({ puzzleRating: 900 }) }));
    expect(w.focus).toEqual([]);
    expect(w.tasks.map((t) => t.id)).toEqual(['theme:mateIn1', 'theme:hangingPiece', 'theme:fork', 'rated', 'daily']);
    expect(w.tasks.every((t) => t.goal > 0)).toBe(true);
    expect(endOf(w)).toBe(new Date(2026, 10, 25).getTime());
  });
  it('turns findings into tasks', () => {
    const w = makeWeek(input({
      findings: [
        finding('convert', 'endgames', 5, { area: 'convert' }), finding('opening:b:Sicilian Defense', 'openings', 4, { area: 'opening', about: { opening: 'Sicilian Defense', color: 'b' } }),
        finding('clock', 'clock', 3, { area: 'clock' }),
      ],
      mistakes: 40, waiting: { games: 12, losses: 6 },
    }));
    expect(w.tasks.map((t) => t.id)).toEqual(['ending:' + endingsFor(1300, ['mates', 'queens']).find((e) => e.rating >= 800)!.id, 'theme:crushing', 'habit:convert', 'opening:Sicilian Defense', 'sprint', 'habit:clock', 'review', 'mistakes', 'rated', 'daily']);
    expect(w.tasks.find((t) => t.kind === 'review')).toMatchObject({ losses: true, goal: 6 });
    expect(w.tasks.find((t) => t.id === 'habit:clock')!.why).toBe('clock');
    // Openings without puzzles of their own get general ones.
    expect(makeWeek(input({ findings: [finding('o', 'openings', 4, { area: 'opening', about: { opening: 'Rare Opening', color: 'w' } })] })).tasks[0].id).toBe('theme:opening');
  });
  it('fits the time there is', () => {
    const tasks = (minutes: number) => makeWeek(input({ minutes, findings: [finding('a', 'tactics', 5)], mistakes: 50, waiting: { games: 20, losses: 9 } })).tasks;
    const total = (list: Task[]) => list.reduce((s, t) => s + (t.kind === 'review' ? 6 : t.kind === 'daily' ? 2 : 1) * t.goal, 0);
    for (const minutes of [10, 20, 30, 45, 60]) expect(total(tasks(minutes)) / (7 * minutes)).toBeGreaterThan(0.5);
    for (const minutes of [10, 20, 30, 45, 60]) expect(total(tasks(minutes)) / (7 * minutes)).toBeLessThan(1.5);
    expect(total(tasks(10))).toBeLessThan(total(tasks(45)));
  });
  it('never asks for what cannot be done', () => {
    const w = makeWeek(input({ mistakes: 7, waiting: { games: 2, losses: 0 } }));
    expect(w.tasks.find((t) => t.kind === 'review')).toMatchObject({ losses: false, goal: 2 });
    expect(w.tasks.find((t) => t.kind === 'mistakes')!.goal).toBe(5);
    expect(makeWeek(input()).tasks.some((t) => t.kind === 'review' || t.kind === 'mistakes')).toBe(false);
    const all = new Set(endingsFor(4000).map((e) => e.id));
    expect(makeWeek(input({ done: all, findings: [finding('x', 'endgames', 3, { area: 'convert' })] })).tasks.some((t) => t.kind === 'ending')).toBe(false);
  });
  it('swaps a task for one that is not there yet', () => {
    const w = makeWeek(input());
    const next = swapTask(w, w.tasks[0].id, input());
    expect(next.tasks).toHaveLength(w.tasks.length);
    expect(new Set(next.tasks.map((t) => t.id)).size).toBe(w.tasks.length);
    expect(next.tasks.slice(1)).toEqual(w.tasks.slice(1));
    let round = w;
    for (let i = 0; i < 12; i++) round = swapTask(round, round.tasks[0].id, input());
    expect(new Set(round.tasks.map((t) => t.id)).size).toBe(w.tasks.length);
    expect(swapTask(w, 'nothing', input())).toBe(w);
  });
  it('swaps for something that serves the same point', () => {
    const w = makeWeek(input({ findings: [finding('ending:rook', 'endgames', 4, { area: 'ending', about: { endgame: 'rook' } }), finding('color:w', 'openings', 3, { area: 'color', about: { color: 'w' } })] }));
    const mine = (x: PlanWeek, why: string) => x.tasks.filter((t) => t.why === why).map((t) => t.id);
    expect(mine(w, 'color:w')).toEqual(['theme:opening']);
    const next = swapTask(w, 'theme:opening', input());
    expect(mine(next, 'color:w')).toEqual(['theme:openingTrap']);
    expect(next.tasks.find((t) => t.id === 'theme:openingTrap')!.goal).toBe(w.tasks.find((t) => t.id === 'theme:opening')!.goal);
    const [ending] = mine(w, 'ending:rook');
    const other = mine(swapTask(w, ending, input()), 'ending:rook');
    expect(other[0]).toMatch(/^ending:/);
    expect(other[0]).not.toBe(ending);
  });
  it('names endings so that they stand on their own', () => {
    expect(['rook', 'two-bishops', 'bishop-knight', 'lucena', 'unheard-of'].map(endingName)).toEqual(['Mate with a rook', 'Mate with two bishops', 'Mate with bishop and knight', 'Build a bridge', 'unheard-of']);
  });
});

describe('how far a task is', () => {
  const from = NOW - 2 * DAY;
  const done = (t: Partial<Task> & { kind: Task['kind'] }, l: Partial<Logs>, goal = 10) => doneOf({ id: 'x', goal, ...t } as Task, logs(l), from, NOW);
  it('counts what happened since the week began', () => {
    const solves = [solve('fork'), solve('fork', { result: 'bad' }), solve('pin'), solve('fork', { at: from - 1 }), solve('fork', { mode: 'rated', opening: 'Sicilian Defense' })];
    expect(done({ kind: 'theme', theme: 'fork' }, { solves })).toBe(3);
    expect(done({ kind: 'theme', theme: 'fork' }, { solves }, 2)).toBe(2);
    expect(done({ kind: 'opening', opening: 'Sicilian Defense' }, { solves })).toBe(1);
    expect(done({ kind: 'rated' }, { solves })).toBe(1);
    expect(done({ kind: 'daily' }, { solves: [solve('fork', { day: 3 }), solve('fork', { day: 3 }), solve('fork', { day: 4 })] })).toBe(2);
    expect(done({ kind: 'review', losses: true }, { reviews: [{ at: NOW - 1, lost: true }, { at: NOW - 1, lost: false }, { at: from - 9, lost: true }] })).toBe(1);
    expect(done({ kind: 'review', losses: false }, { reviews: [{ at: NOW - 1, lost: true }, { at: NOW - 1, lost: false }] })).toBe(2);
    expect(done({ kind: 'mistakes' }, { answers: [{ at: NOW - 5 }, { at: from - 5 }] })).toBe(1);
    expect(done({ kind: 'sprint' }, { runs: [{ at: NOW - 5, mode: 'sprint' }, { at: NOW - 5, mode: 'battle' }] })).toBe(1);
  });
  it('counts an ending once it went well', () => {
    const feats = (id: string, last: 'good' | 'bad', at = NOW - 5) => new Map([[id, { at, last }]]);
    expect(done({ kind: 'ending', ending: 'lucena' }, { feats: feats('endgame-lucena', 'good') }, 1)).toBe(1);
    expect(done({ kind: 'ending', ending: 'lucena' }, { feats: feats('endgame-lucena', 'bad') }, 1)).toBe(0);
    expect(done({ kind: 'ending', ending: 'lucena' }, { feats: feats('endgame-lucena', 'good', from - 5) }, 1)).toBe(0);
    expect(done({ kind: 'ending', ending: 'queen' }, { feats: feats('endgame-queen~2', 'good') }, 1)).toBe(1);
  });
  it('watches habits in new games', () => {
    const at = (h: number) => NOW - h * HOUR;
    const clock = { left: 60, theirs: 9, lowAt: 0, spent: [1, 1, 1] as [number, number, number] };
    const list = [game({ at: at(30), castledAt: 7, lead: 4, outcome: 'win', clock }), game({ at: at(29.9), castledAt: 14, outcome: 'loss', moves: 15, clock: { ...clock, lowAt: 12 } }), game({ at: at(80), castledAt: 5 })];
    expect(done({ kind: 'habit', habit: 'castle' }, { games: list })).toBe(1);
    expect(done({ kind: 'habit', habit: 'convert' }, { games: list })).toBe(1);
    expect(done({ kind: 'habit', habit: 'clock' }, { games: list })).toBe(1);
    expect(done({ kind: 'habit', habit: 'survive' }, { games: list })).toBe(1);
    expect(done({ kind: 'habit', habit: 'short' }, { games: list })).toBe(1);
  });
  it('starts the count again when someone plays on after two losses', () => {
    const run = (text: string) => [...text].map((c, i) => game({ at: NOW - 5 * HOUR + i * 600_000, outcome: c === 'w' ? 'win' : 'loss' }));
    expect(done({ kind: 'habit', habit: 'pause' }, { games: run('wwlw') })).toBe(4);
    expect(done({ kind: 'habit', habit: 'pause' }, { games: run('wll') })).toBe(3);
    expect(done({ kind: 'habit', habit: 'pause' }, { games: run('wllw') })).toBe(0);
    expect(done({ kind: 'habit', habit: 'pause' }, { games: run('wllww') })).toBe(1);
  });
});

describe('today', () => {
  const tasks: Task[] = [{ id: 'theme:fork', kind: 'theme', theme: 'fork', goal: 30 }, { id: 'rated', kind: 'rated', goal: 20 }, { id: 'daily', kind: 'daily', goal: 5 }, { id: 'habit:castle', kind: 'habit', habit: 'castle', goal: 5 }];
  const week: PlanWeek = { from: midnightOf(NOW) - 2 * DAY, focus: [], tasks, minutes: 20 };
  it('asks for a part of the week that fits the day', () => {
    const list = todayOf(week, logs(), NOW);
    expect(list[0].task.id).toBe('daily');
    expect(list.map((x) => x.task.kind)).not.toContain('habit');
    const minutes = list.reduce((s, x) => s + x.want * (x.task.kind === 'daily' ? 2 : 1), 0);
    expect(minutes).toBeGreaterThanOrEqual(12);
    expect(minutes).toBeLessThanOrEqual(30);
  });
  it('stays the same while it is being done', () => {
    const before = todayOf(week, logs(), NOW);
    const after = todayOf(week, logs({ solves: Array.from({ length: 4 }, () => solve('fork')) }), NOW);
    expect(after.map((x) => [x.task.id, x.want])).toEqual(before.map((x) => [x.task.id, x.want]));
    expect(after.find((x) => x.task.id === 'theme:fork')!.did).toBe(4);
    expect(before.find((x) => x.task.id === 'theme:fork')!.did).toBe(0);
  });
  it('leaves out what is finished, and catches up at the end', () => {
    const yesterday = midnightOf(NOW) - HOUR;
    const list = todayOf(week, logs({ solves: Array.from({ length: 30 }, () => solve('fork', { at: yesterday })) }), NOW);
    expect(list.map((x) => x.task.id)).toEqual(['daily', 'rated']);
    const last = todayOf({ ...week, from: midnightOf(NOW) - 6 * DAY }, logs(), NOW);
    expect(last.reduce((s, x) => s + x.want, 0)).toBeGreaterThan(todayOf(week, logs(), NOW).reduce((s, x) => s + x.want, 0));
  });
  it('adds up the week', () => {
    const w = weekShare(week, logs({ solves: [...Array.from({ length: 30 }, () => solve('fork')), ...Array.from({ length: 5 }, () => solve('pin', { mode: 'rated' }))] }), NOW);
    expect(w).toMatchObject({ done: 1, of: 4 });
    expect(w.share).toBeCloseTo((1 + 0.25) / 4);
  });
});

describe('the goal', () => {
  const line = (perDay: number, count = 40) => ({ points: Array.from({ length: count }, (_, i) => ({ at: NOW - (count - i) * DAY, value: 1200 + i * perDay })) });
  it('reads the direction of the last months', () => {
    expect(paceOf(line(1), NOW)).toBeCloseTo(30);
    expect(paceOf(line(-0.5), NOW)).toBeCloseTo(-15);
    expect(paceOf(line(1, 6), NOW)).toBeNull();
  });
  it('says when it could be reached, if at all', () => {
    expect(arrivalAt(NOW, 1240, 1300, 30)).toBeCloseTo(NOW + 60 * DAY);
    expect(arrivalAt(NOW, 1240, 1300, -5)).toBeNull();
    expect(arrivalAt(NOW, 1240, 1300, null)).toBeNull();
    expect(arrivalAt(NOW, 1240, 2800, 10)).toBeNull();
  });
  it('proposes a round number', () => {
    expect([1240, 1270, 1300, 594].map(nextGoal)).toEqual([1300, 1400, 1400, 700]);
  });
});

describe('gathering', () => {
  it('works for someone who has nothing yet', () => {
    const nothing: Sources = { career: [], library: [], solves: [], puzzleRating: 1000, feats: new Map(), answers: [], runs: [], mistakes: 0, openings: new Set() };
    const d = gather(nothing, NOW);
    expect(d.findings.map((f) => f.area).sort()).toEqual(['basics', 'habit']);
    expect(makeWeek({ ...d.input, minutes: 10 }).tasks.length).toBeGreaterThanOrEqual(4);
  });
});
