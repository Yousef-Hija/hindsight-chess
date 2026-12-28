import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RULES_VERSION } from '@/config/classification';
import { SERIOUS_ERRORS } from '@/config/labels';
import { parseFen, START_FEN } from '@/core/chess/position';
import { gameFens, playUcis } from '@/core/chess/replay';
import { OpeningBook, type BookData } from '@/core/openings/book';
import { parsePgn, toRecord } from '@/core/pgn/parse';
import { parseTimeControl } from '@/core/pgn/time';
import type { GameReview } from '@/core/review/types';
import { DIGEST_VERSION, digestOf, earlyLabel, isCurrent, type SideDigest } from '@/core/stats/digest';
import { explore, familyLine, familyOf, openingOf, scoreOf } from '@/core/stats/explorer';
import { accuracyTrend, areaRows, blunderRows, headline, likelyNames, myGames, openingRows, spanStart, tacticRows, trapStats, weakestPhase, type InsightFilter } from '@/core/stats/insights';
import { blunderFinding, openingFinding, phaseFinding, tacticFinding, trapFinding, trendFinding } from '@/core/stats/findings';
import type { ColorChar, GameRecord, GameResult } from '@/core/types';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../e2e/fixtures/${name}.json`, import.meta.url), 'utf8')) as { game: GameRecord; review: GameReview };
const book = new OpeningBook(JSON.parse(readFileSync(new URL('../public/data/openings.json', import.meta.url), 'utf8')) as BookData);
const NOW = new Date(2026, 4, 13, 12).getTime();
const DAY = 86_400_000;
const ALL: InsightFilter = { speed: 'any', color: 'any', days: null };

const side = (over: Partial<SideDigest> = {}): SideDigest => ({ accuracy: 80, estimate: 1500, moves: 30, counts: {}, areas: {}, missed: {}, allowed: {}, habits: {}, men: {}, stages: [], rushed: 0, traps: [], ...over });
let n = 0;
interface Make { moves?: string; result?: GameResult; me?: ColorChar | null; daysAgo?: number; tc?: string; mine?: Partial<SideDigest>; theirs?: Partial<SideDigest>; early?: string }
/** A game by the reader, reviewed when `mine` is given. */
function make({ moves = 'e4 e5 Nf3', result = '1-0', me = 'w', daysAgo = 1, tc = '300+0', mine, theirs, early = '' }: Make = {}): GameRecord {
  const g = toRecord(parsePgn(`[White "${me === 'b' ? 'Rival' : 'Me'}"]\n[Black "${me === 'b' ? 'Me' : 'Rival'}"]\n[Result "${result}"]\n[TimeControl "${tc}"]\n\n${moves} ${result}`)[0], 'pgn');
  const digest = mine && { version: DIGEST_VERSION, rules: RULES_VERSION, early, sides: { [me ?? 'w']: side(mine), [me === 'b' ? 'w' : 'b']: side(theirs) } as Record<ColorChar, SideDigest> };
  return { ...g, id: `g${n++}`, userColor: me, playedAt: NOW - daysAgo * DAY, review: digest ? { state: 'done', preset: 'fast', at: NOW, white: 0, black: 0, digest } : { state: 'none' } };
}

describe('digest', () => {
  const { review } = load('trap');
  const d = digestOf(review);
  it('agrees with the review', () => {
    for (const c of ['w', 'b'] as const) {
      const mine = review.moves.filter((m) => m.color === c);
      expect(d.sides[c].accuracy).toBeCloseTo(review.sides[c].accuracy, 1);
      expect(d.sides[c].moves).toBe(mine.length);
      expect(Object.values(d.sides[c].counts).reduce((a, b) => a + b, 0)).toBe(mine.length);
      const themes = [d.sides[c].missed, d.sides[c].allowed, d.sides[c].habits].flatMap((t) => Object.values(t));
      expect(themes.reduce((a, b) => a + b, 0)).toBe(mine.filter((m) => SERIOUS_ERRORS.has(m.label)).length);
      const phases = (['opening', 'middlegame', 'endgame'] as const).map((p) => d.sides[c].areas[p]?.[1] ?? 0);
      expect(phases.reduce((a, b) => a + b, 0)).toBe(mine.filter((m) => m.label !== 'forced').length);
    }
  });
  it('counts moves and serious errors by piece and by part of the game', () => {
    for (const c of ['w', 'b'] as const) {
      const mine = review.moves.filter((m) => m.color === c);
      const errors = mine.filter((m) => SERIOUS_ERRORS.has(m.label));
      const total = (cells: [number, number][]) => cells.reduce(([a, b], [n, e]) => [a + n, b + e], [0, 0]);
      expect(total(Object.values(d.sides[c].men))).toEqual([mine.length, errors.length]);
      expect(total(d.sides[c].stages)).toEqual([mine.length, errors.length]);
      expect(d.sides[c].stages[0][0]).toBe(10);
      expect(d.sides[c].men.q![0]).toBe(mine.filter((m) => m.san.startsWith('Q')).length);
      expect(d.sides[c].men.k![0]).toBe(mine.filter((m) => /^[KO]/.test(m.san)).length);
    }
  });
  it('remembers traps and the labels of the first moves', () => {
    expect(d.sides.b.traps).toEqual([{ index: 61, san: 'Qf8', sprung: true }]);
    expect(d.sides.w.traps).toEqual([]);
    for (let i = 0; i < 40; i++) expect(earlyLabel(d, i)).toBe(review.moves[i].label);
    expect(earlyLabel(d, 60)).toBeNull();
  });
  it('is small, and knows when it is out of date', () => {
    expect(JSON.stringify(d).length).toBeLessThan(2000);
    expect(isCurrent(d)).toBe(true);
    expect(isCurrent({ ...d, version: 0 })).toBe(false);
    expect(isCurrent({ ...d, rules: -1 })).toBe(false);
    expect(isCurrent(undefined)).toBe(false);
  });
});

describe('opening explorer', () => {
  const games = [
    make({ moves: 'e4 c5 Nf3 d6', result: '1-0' }),
    make({ moves: 'Nf3 c5 e4 d6 d4', result: '0-1' }),
    make({ moves: 'e4 e5 Nf3', result: '1/2-1/2', daysAgo: 0 }),
    make({ moves: 'd4 d5', result: '1-0', me: 'b' }),
  ];
  it('counts results for the reader, not for White', () => {
    const v = explore(games, START_FEN);
    expect(v).toMatchObject({ games: 4, win: 1, draw: 1, loss: 2 });
    expect(v.moves.map((m) => [m.san, m.games])).toEqual([['e4', 2], ['d4', 1], ['Nf3', 1]]);
    expect(v.moves.find((m) => m.san === 'd4')).toMatchObject({ win: 0, loss: 1 });
    expect(scoreOf(v)).toBeCloseTo(1.5 / 4);
  });
  it('finds a position however it was reached', () => {
    const at = playUcis(START_FEN, ['e2e4', 'c7c5', 'g1f3']).at(-1)!.fen;
    const v = explore(games, at);
    expect(v.games).toBe(2);
    expect(v.moves).toHaveLength(1);
    expect(v.found.map((f) => f.ply)).toEqual([3, 3]);
  });
  it('puts the newest games first and shows how moves were judged', () => {
    const labelled = [make({ mine: {}, early: 'kkx', daysAgo: 3 }), make({ mine: {}, early: 'kkb', daysAgo: 1 }), make({ daysAgo: 9 })];
    const at = playUcis(START_FEN, ['e2e4', 'e7e5']).at(-1)!.fen;
    const v = explore(labelled, at);
    expect(v.found.map((f) => f.game.id)).toEqual([labelled[1].id, labelled[0].id, labelled[2].id]);
    expect(v.moves[0].label).toBe('best');
  });
  it('names the opening and finds the way to it', () => {
    const [sicilian, byOtherRoad] = games;
    expect(familyOf(openingOf(sicilian, book)!.name)).toBe('Sicilian Defense');
    expect(familyLine(sicilian, book, 'Sicilian Defense')).toEqual(['e2e4', 'c7c5']);
    expect(familyLine(byOtherRoad, book, 'Sicilian Defense')).toEqual(['g1f3', 'c7c5', 'e2e4']);
    expect(familyLine(sicilian, book, 'French Defense')).toEqual([]);
  });
  it('replays the same positions as the rules library', () => {
    const { game } = load('brilliant');
    const v = gameFens(game).slice(0, 40);
    for (let ply = 0; ply < v.length; ply++) {
      expect(explore([game], v[ply]).games).toBe(1);
      expect(parseFen(v[ply]).turn).toBe(ply % 2);
    }
  });
});

describe('dashboard', () => {
  it('keeps to games whose side is known, and to the filters', () => {
    const games = [make(), make({ me: null }), make({ me: 'b' }), make({ tc: '60+0' }), make({ daysAgo: 100 })];
    const ids = (f: Partial<InsightFilter>) => myGames(games, { ...ALL, ...f }, NOW).map((g) => games.findIndex((x) => x.id === g.game.id)).sort();
    expect(ids({})).toEqual([0, 2, 3, 4]);
    expect(ids({ color: 'b' })).toEqual([2]);
    expect(ids({ speed: 'bullet' })).toEqual([3]);
    expect(ids({ days: 90 })).toEqual([0, 2, 3]);
  });
  it('sums up results, accuracy and blunders', () => {
    const list = myGames([
      make({ mine: { accuracy: 70, moves: 40, counts: { blunder: 2 } }, result: '1-0' }), make({ mine: { accuracy: 80, moves: 60, counts: { blunder: 1 } }, result: '0-1' }), make({ result: '1/2-1/2' }),
    ], ALL, NOW);
    const h = headline(list);
    expect(h).toMatchObject({ results: { games: 3, win: 1, draw: 1, loss: 1 }, reviewed: 2, accuracy: 75, trend: null });
    expect(h.blundersPer100).toBeCloseTo(3);
  });
  it('compares the newer half with the older one once there is enough to compare', () => {
    const games = Array.from({ length: 12 }, (_, i) => make({ daysAgo: 12 - i, mine: { accuracy: i < 6 ? 70 : 76 } }));
    expect(headline(myGames(games, ALL, NOW)).trend).toBeCloseTo(6);
  });
  it('groups accuracy by the shortest period that still reads well', () => {
    const daily = (count: number, every: number) => accuracyTrend(myGames(Array.from({ length: count }, (_, i) => make({ daysAgo: i * every, mine: { accuracy: 60 + (i % 20) } })), ALL, NOW));
    expect(daily(10, 1)).toMatchObject({ span: 'day' });
    expect(daily(60, 2).span).toBe('week');
    expect(daily(60, 10).span).toBe('month');
    const t = daily(60, 2);
    expect(t.points.reduce((s, p) => s + p.games, 0)).toBe(60);
    expect(t.points.every((p, i) => !i || p.from > t.points[i - 1].from)).toBe(true);
    expect(new Date(spanStart(NOW, 'week')).getDay()).toBe(1);
  });
  it('groups openings by family', () => {
    const rows = openingRows(myGames([
      make({ moves: 'e4 c5 Nf3 d6', result: '1-0', mine: { accuracy: 90 } }), make({ moves: 'e4 c5 Nc3', result: '0-1' }), make({ moves: 'e4 e6', result: '1/2-1/2' }),
    ], ALL, NOW), book);
    expect(rows[0]).toMatchObject({ name: 'Sicilian Defense', games: 2, win: 1, loss: 1, reviewed: 1, accuracy: 90 });
    expect(rows[1]).toMatchObject({ name: 'French Defense', games: 1, draw: 1, accuracy: null });
  });
  it('names the phase furthest below what is usual, not the lowest number', () => {
    // 75 in the middlegame is close to usual for this player. 78 in the endgame is not.
    const mine: Partial<SideDigest> = { accuracy: 80, areas: { opening: [88, 40], middlegame: [75, 60], endgame: [78, 30] } };
    const rows = areaRows(myGames([make({ mine })], ALL, NOW));
    expect(rows.find((r) => r.area === 'middlegame')!.usual).toBeCloseTo(75.6, 1);
    expect(weakestPhase(rows)!.area).toBe('endgame');
    const thin = areaRows(myGames([make({ mine: { ...mine, areas: { opening: [88, 40], middlegame: [75, 60], endgame: [50, 4] } } })], ALL, NOW));
    expect(weakestPhase(thin)!.area).toBe('middlegame');
    expect(weakestPhase([])).toBeNull();
  });
  it('keeps what is usual between 0 and 100', () => {
    for (const accuracy of [0, 20, 100]) {
      const areas = { opening: [50, 9], middlegame: [50, 9], endgame: [50, 9], tactics: [50, 9], defense: [50, 9] } satisfies SideDigest['areas'];
      for (const r of areaRows(myGames([make({ mine: { accuracy, areas } })], ALL, NOW))) expect(r.usual >= 0 && r.usual <= 100).toBe(true);
    }
  });
  it('weighs a phase by its moves', () => {
    const rows = areaRows(myGames([make({ mine: { areas: { opening: [100, 30] } } }), make({ mine: { areas: { opening: [60, 10] } } })], ALL, NOW));
    expect(rows[0]).toMatchObject({ area: 'opening', accuracy: 90, moves: 40 });
  });
  it('counts blunders by time control', () => {
    const rows = blunderRows(myGames([
      make({ tc: '60+0', mine: { moves: 50, counts: { blunder: 5, mistake: 5 }, rushed: 6 } }), make({ tc: '600+0', mine: { moves: 100, counts: { blunder: 1 } } }), make({ tc: '600+0' }),
    ], ALL, NOW));
    expect(rows.map((r) => [r.speed, r.per100, r.games])).toEqual([['bullet', 10, 1], ['rapid', 1, 1]]);
    // None of these games carries clocks.
    expect(rows[0].rushed).toBeNull();
  });
  it('separates chances missed from tricks allowed', () => {
    const rows = tacticRows(myGames([make({ mine: { missed: { fork: 2, missedMate: 1, quiet: 4 }, allowed: { fork: 1, allowedMate: 2 }, habits: { kingSafety: 3 } } })], ALL, NOW));
    expect(rows).toEqual([{ theme: 'missedMate', missed: 1, allowed: 2 }, { theme: 'fork', missed: 2, allowed: 1 }].sort((a, b) => b.missed - a.missed));
  });
  it('counts traps from both sides', () => {
    const t = trapStats(myGames([
      make({ daysAgo: 5, mine: { traps: [{ index: 10, san: 'd4', sprung: true }, { index: 20, san: 'Nd5', sprung: false }] } }),
      make({ daysAgo: 1, mine: {}, theirs: { traps: [{ index: 31, san: 'Bg4', sprung: null }] } }),
    ], ALL, NOW));
    expect(t.mine).toEqual({ set: 2, sprung: 1, open: 0 });
    expect(t.theirs).toEqual({ set: 1, sprung: 0, open: 1 });
    expect(t.latest.map((x) => [x.trap.san, x.by])).toEqual([['Bg4', 'them'], ['d4', 'me'], ['Nd5', 'me']]);
  });
  it('guesses who the reader is from names that repeat', () => {
    const games = [make({ me: null }), make({ me: null, moves: 'd4 d5' }), { ...make({ me: null }), white: { name: 'Other', rating: null }, source: 'sample' as const }];
    expect(likelyNames(games)[0]).toEqual({ name: 'Me', games: 2 });
  });
  it('ignores correspondence clocks in the speed classes', () => {
    expect(parseTimeControl('1/86400').speed).toBe('correspondence');
  });
});

describe('findings', () => {
  const reviewed = (accuracies: number[]) => accuracies.map((accuracy, i) => make({ daysAgo: accuracies.length - i, mine: { accuracy } }));
  const say = (accuracies: number[]) => trendFinding(headline(myGames(reviewed(accuracies), ALL, NOW)));
  it('says how accuracy moved', () => {
    expect(say([70, 70, 70, 70, 70, 80, 80, 80, 80, 80])).toBe('Your last 5 games were 10.0 points better than the 5 before.');
    expect(say([80, 80, 80, 80, 80, 70, 70, 70, 70, 70])).toContain('10.0 points worse');
    expect(say([75, 75, 75, 75, 75, 75.4, 75.4, 75.4, 75.4, 75.4])).toMatch(/^Steady/);
    expect(say([75])).toBe('75.0 on average over 1 game.');
    expect(trendFinding(headline([]))).toMatch(/^Review some games/);
  });
  it('names a weak phase only when it stands out', () => {
    const rows = (gap: number) => areaRows(myGames([make({ mine: { accuracy: 80, areas: { opening: [88.3, 200], middlegame: [75.6 - gap, 200], endgame: [82, 200] } } })], ALL, NOW));
    expect(phaseFinding(rows(10))).toBe('Your middlegame is the weakest: 65.6, where 75.6 is usual at your accuracy.');
    expect(phaseFinding(rows(0.3))).toMatch(/^No phase stands out/);
    expect(phaseFinding([])).toMatch(/^Not enough/);
  });
  it('compares time controls and mentions rushed errors', () => {
    const list = myGames([make({ tc: '60+0', moves: 'e4 {[%clk 0:00:59]} e5 {[%clk 0:00:58]} Nf3', mine: { moves: 100, counts: { blunder: 6 }, rushed: 3 } }), make({ tc: '600+0', mine: { moves: 100, counts: { blunder: 1 } } })], ALL, NOW);
    expect(blunderFinding(blunderRows(list))).toBe('You blunder most in bullet: 6.0 in 100 moves, against 1.0 in rapid. 50% of your errors in bullet came with little time left.');
    expect(blunderFinding(blunderRows(list.slice(1)))).toBe('About 1.0 blunders in every 100 moves.');
    // Without clock times nothing is known about rushing.
    expect(blunderRows(list).map((r) => r.rushed)).toEqual([0.5, null]);
    expect(blunderFinding(blunderRows(myGames([make({ mine: {} })], ALL, NOW)))).toBe('No blunders in these games.');
  });
  it('names the tactic missed most, and the one allowed most', () => {
    const f = (mine: Partial<SideDigest>) => tacticFinding(tacticRows(myGames([make({ mine })], ALL, NOW)));
    expect(f({ missed: { fork: 4, pin: 1 }, allowed: { skewer: 3 } })).toBe('The chance you overlook most: fork. The trick you allow most: skewer.');
    expect(f({ missed: { fork: 4 }, allowed: { fork: 3 } })).toBe('Most often it is this one: fork. You overlooked 4 and allowed 3.');
    expect(f({ allowed: { fork: 3 } })).toBe('You overlooked no chances, but allowed 3 of this kind: fork.');
    expect(f({})).toBe('No missed tactics in these games.');
  });
  it('compares openings played often enough', () => {
    const times = (n: number, moves: string, result: GameResult) => Array.from({ length: n }, () => make({ moves, result, mine: {} }));
    const f = (list: GameRecord[]) => openingFinding(openingRows(myGames(list, ALL, NOW), book));
    expect(f([...times(3, 'e4 e5 Nf3 Nc6 Bc4', '1-0'), ...times(3, 'e4 c5', '0-1'), ...times(1, 'd4 d5 c4', '1-0')])).toBe('You score best in the Italian Game (100%) and worst in the Sicilian Defense (0%).');
    expect(f([...times(3, 'e4 e5 Nf3 Nc6 Bc4', '1-0'), ...times(3, 'e4 c5', '1-0')])).toMatch(/about the same/);
    expect(f(times(2, 'e4 c5', '1-0'))).toMatch(/three times or more/);
  });
  it('tells both sides of the trap story', () => {
    const f = (mine: Partial<SideDigest>, theirs: Partial<SideDigest>) => trapFinding(trapStats(myGames([make({ mine, theirs })], ALL, NOW)));
    const trap = (sprung: boolean | null) => ({ index: 10, san: 'd4', sprung });
    expect(f({ traps: [trap(true), trap(false)] }, { traps: [trap(true)] })).toBe('1 of the 2 traps you set worked. You fell for 1 of the 1 set against you.');
    expect(f({ traps: [trap(true)] }, {})).toBe('1 of the 1 traps you set worked. None were set against you.');
    expect(f({}, {})).toBe('No Tricky moves in these games yet.');
  });
});

describe('guessing the reader', () => {
  it('drops one-off opponents once a name keeps coming back', () => {
    const list = ['Ann', 'Bob', 'Cy'].map((rival, i) => ({ ...make({ me: null }), id: `u${i}`, white: { name: 'maple', rating: null }, black: { name: rival, rating: null } })) as GameRecord[];
    expect(likelyNames(list)).toEqual([{ name: 'maple', games: 3 }]);
    expect(likelyNames(list.slice(0, 1)).map((n) => n.name)).toEqual(['Ann', 'maple']);
  });
});
