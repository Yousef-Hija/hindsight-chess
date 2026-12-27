import { describe, expect, it } from 'vitest';
import { findTags, lineOf } from '@/core/puzzles/detect';
import { eloRange, levelOf, LEVELS, levelStep, levelText } from '@/core/puzzles/level';
import { packPuzzles, unpackPuzzles, type RatedPuzzle } from '@/core/puzzles/pack';
import { deviationNow, fromGames, newRating, performance, rate, RATING, solveChance } from '@/core/puzzles/rating';
import { bandOf, BANDS, candidates, countIn, fits, PuzzleShelf, type PuzzleIndex, type PuzzleSource } from '@/core/puzzles/shelf';
import { GROUPS, isTheme, THEME_IDS, THEMES } from '@/core/puzzles/themes';

/** Lines from the Lichess puzzle database (CC0). */
const tags = (fen: string, moves: string, given: string) => findTags(lineOf(fen, moves.split(' ')), new Set(given.split(' ')));

describe('motifs found in a solution', () => {
  it.each([
    ['material', '8/4rkb1/R5R1/5P1p/P6P/4p1P1/1r6/4K3 b - - 0 44', 'e3e2 g6g7 f7g7 f5f6 g7f7 f6e7', 'sacrifice'],
    ['perpetual', '8/2RQ1pk1/5qp1/3P4/6pP/4P3/5PK1/8 w - - 0 47', 'g2g3 f6f3 g3h2 f3f2', 'equality'],
    ['stalemate', '6k1/p7/P5KP/8/8/8/8/8 w - - 9 64', 'h6h7 g8h8 g6f5 h8h7', 'equality pawnEndgame'],
    ['stalemate', '3k4/8/8/8/3P2K1/P5r1/6P1/8 w - - 2 51', 'g4h5 g3g5 h5h4 g5g4', 'nothing'],
    ['windmill', 'rn3rk1/pp3pp1/2pb3p/3p3P/5N2/1P2P3/PBPP4/2KN2R1 b - - 0 17', 'd6f4 g1g7 g8h8 g7f7 h8g8 f7g7', 'crushing'],
    ['greekGift', 'r1bq1rk1/pp3ppp/2nbpn2/2pp4/5P2/1P1BPN2/PBPP2PP/RN2QRK1 b - - 5 8', 'f6e8 d3h7 g8h7 f3g5 d8g5 f4g5', 'sacrifice'],
    ['kingHunt', 'r1bqk2r/ppp2ppp/2np4/2b3B1/4n3/1NN5/PPP2PPP/R2QKB1R w KQkq - 0 8', 'g5d8 c5f2 e1e2 c8g4 e2d3 c6e5 d3e4 f7f5 e4d5 a8d8', 'crushing'],
    ['queenSacrifice', 'r3r1k1/pp3pB1/2q3pp/3R1b2/8/P4Q2/BP3PPP/1R4K1 b - - 0 23', 'f5b1 f3f7 g8f7 d5d7', 'mate sacrifice'],
    ['exchangeSacrifice', '2rk1r2/ppp3RR/4P3/8/b1P1p3/P3P3/4KP2/8 b - - 2 36', 'f8e8 g7d7 a4d7 h7d7', 'mate sacrifice'],
    ['matingNet', '8/8/R5pp/7k/p6P/6P1/r4PK1/8 b - - 1 42', 'a4a3 g2h3 g6g5 g3g4', 'mate'],
    ['queenKnightMate', '2r2rk1/6pp/1q2p3/p1ppP1N1/3P1p1P/2PQ2n1/PP4P1/R1B3K1 b - - 3 23', 'h7h6 d3h7', 'mate'],
    ['corridorMate', 'r5rk/1pp3p1/p6p/6Q1/3PB3/2P1R2p/PP6/6K1 b - - 0 41', 'h6g5 e3h3', 'mate'],
    ['openingTrap', 'r1bqk2r/ppp2ppp/2np4/2b3B1/4n3/1NN5/PPP2PPP/R2QKB1R w KQkq - 0 8', 'g5d8 c5f2', 'crushing'],
  ])('%s', (tag, fen, moves, given) => {
    if (given === 'nothing') expect(tags(fen, moves, given)).not.toContain(tag);
    else expect(tags(fen, moves, given)).toContain(tag);
  });
  it('sees a defender with two jobs', () => {
    // The rook on d8 guards the bishop on e8 and the knight on d5.
    expect(tags('3rb1k1/5ppp/8/3n4/8/8/4RPPP/3R2K1 b - - 0 1', 'h7h6 e2e8 d8e8 d1d5', 'crushing')).toContain('overloading');
  });
  it('knows a pawn race and the opposition', () => {
    expect(tags('8/8/8/p6P/8/8/8/k6K w - - 0 1', 'h1g1 a5a4 h5h6 a4a3 h6h7 a3a2 h7h8q', 'pawnEndgame')).toContain('pawnRace');
    expect(tags('4k3/8/8/4K3/4P3/8/8/8 b - - 0 1', 'e8d7 e5d5 d7e7 e4e5', 'pawnEndgame')).toContain('opposition');
  });
  it('does not call a diagonal mate a corridor', () => {
    expect(tags('rnbqkbnr/ppppp2p/5p2/6p1/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 3', 'a2a3 a7a6 d1h5', 'mate')).not.toContain('corridorMate');
  });
});

describe('themes', () => {
  it('has a number, a group and words for every theme', () => {
    expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
    expect([...THEME_IDS].sort()).toEqual(THEMES.map((t) => t.id).sort());
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect(GROUPS[t.group], t.id).toBeDefined();
      expect(t.what, t.id).toMatch(/\.$/);
      expect(t.tip, t.id).toMatch(/[.?]$/);
    }
    expect(isTheme('fork')).toBe(true);
    expect(isTheme('spoon')).toBe(false);
  });
  it('keeps the numbers that files use', () => {
    // Files on readers' devices name themes by these.
    expect([0, 10, 34, 62, 80, 85].map((n) => THEME_IDS[n])).toEqual(['mateIn1', 'fork', 'backRankMate', 'middlegame', 'castling', 'stalemate']);
  });
});

describe('difficulty', () => {
  it('names every rating and leaves no gap', () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].from).toBe(LEVELS[i - 1].to + 1);
    expect([399, 400, 799, 800, 1599, 1600, 3100].map((r) => levelOf(r).id)).toEqual(['beginner', 'beginner', 'beginner', 'easy', 'medium', 'hard', 'expert']);
    expect([500, 3000].map(levelStep)).toEqual([1, 6]);
  });
  it('gives a range around the rating, never too narrow', () => {
    expect(eloRange(1563, 75)).toEqual([1500, 1650]);
    expect(eloRange(1510, 20)).toEqual([1450, 1550]);
    expect(levelText(1563, 75)).toBe('Medium, 1500–1650 Elo');
  });
});

const PUZZLES: RatedPuzzle[] = [
  { id: '000Sa', fen: '2Q2bk1/5p1p/p5p1/2p3P1/2r1B3/7P/qPQ2P2/2K4R b - - 0 32', moves: ['c4c2', 'e4c2', 'a2a1', 'c2b1'], rating: 1563, spread: 75, themes: ['advantage', 'fork'], opening: null },
  { id: 'zzzzz', fen: 'rnbqkb1r/ppp2ppp/8/3pP3/8/8/PPP2PPP/RNBQKBNR w KQkq d6 0 5', moves: ['e5d6', 'f8d6'], rating: 401, spread: 80, themes: ['enPassant'], opening: 'French Defense' },
  { id: '00001', fen: '8/1P6/8/8/8/6k1/8/K7 w - - 0 80', moves: ['b7b8q', 'g3f2', 'b8b7', 'f2e1'], rating: 2999, spread: 90, themes: ['promotion', 'superGM'], opening: null },
  { id: 'AbCdE', fen: '8/1P1n4/8/8/8/6k1/8/K7 w - - 0 300', moves: ['b7b8n', 'd7b8'], rating: 1563, spread: 100, themes: ['underPromotion'], opening: null },
];

describe('packing', () => {
  const openings = ['Sicilian Defense', 'French Defense'];
  it('gives back what went in, sorted by rating', () => {
    const packed = packPuzzles(PUZZLES, openings);
    const back = unpackPuzzles(packed, openings);
    expect(back.map((p) => p.id)).toEqual(['zzzzz', '000Sa', 'AbCdE', '00001']);
    for (const p of PUZZLES) {
      const q = back.find((x) => x.id === p.id)!;
      // Only the counter for the fifty-move rule is dropped, and move numbers end at 255.
      const [board, turn, castling, ep, , full] = p.fen.split(' ');
      expect(q).toEqual({ ...p, fen: `${board} ${turn} ${castling} ${ep} 0 ${Math.min(255, Number(full))}` });
    }
    expect(packed.length / PUZZLES.length).toBeLessThan(60);
  });
  it('refuses other files', () => {
    expect(() => unpackPuzzles(new Uint8Array([1, 2, 3]), [])).toThrow('not a puzzle file');
  });
  it('copes with an empty list', () => expect(unpackPuzzles(packPuzzles([], []), [])).toEqual([]));
});

const shelf = (files: Record<string, RatedPuzzle[]>): { shelf: PuzzleShelf; read: string[] } => {
  const read: string[] = [];
  const index: PuzzleIndex = {
    version: 1, total: 0, openings: ['French Defense'], themes: {}, byOpening: [], ladders: 0,
    files: Object.entries(files).map(([name, list]) => {
      const share = (has: (p: RatedPuzzle) => boolean) => Math.round((100 * list.filter(has).length) / list.length);
      return {
        name, n: list.length, from: Math.min(...list.map((p) => p.rating)), to: Math.max(...list.map((p) => p.rating)),
        themes: THEME_IDS.flatMap((t, i) => (share((p) => p.themes.includes(t)) ? [i, share((p) => p.themes.includes(t))] : [])),
        openings: share((p) => p.opening !== null) ? [0, share((p) => p.opening !== null)] : [],
      };
    }),
  };
  const source: PuzzleSource = { index: async () => index, bytes: async (name) => { read.push(name); return packPuzzles(files[name], index.openings); } };
  return { shelf: new PuzzleShelf(source), read };
};
const make = (n: number, theme: string, from = 1000, step = 10, opening: string | null = null): RatedPuzzle[] =>
  Array.from({ length: n }, (_, i) => ({ ...PUZZLES[0], id: `${theme.slice(0, 2).padEnd(2, '0')}${String(i).padStart(3, '0')}`, rating: from + i * step, themes: [theme], opening }));

describe('finding puzzles', () => {
  const files = { 'fork-0': make(60, 'fork'), 'fork-1': make(60, 'pin', 1600).map((p, i) => ({ ...p, id: `x${p.id.slice(1)}`, themes: i % 3 ? ['pin'] : ['fork', 'pin'] })), pins: make(80, 'pin', 900, 10, 'French Defense') };
  it('draws only what fits, without repeats', async () => {
    const { shelf: s, read } = shelf(files);
    const got = await s.draw({ themes: ['fork'], from: 1100, to: 1300 }, 10);
    expect(got).toHaveLength(10);
    expect(new Set(got.map((p) => p.id)).size).toBe(10);
    expect(got.every((p) => p.themes.includes('fork') && p.rating >= 1100 && p.rating <= 1300)).toBe(true);
    expect(read).toEqual(['fork-0']);
  });
  it('brings solved puzzles back only when nothing else is left', async () => {
    const { shelf: s } = shelf(files);
    const query = { themes: ['fork'], from: 1000, to: 1100 };
    const first = await s.draw(query, 20);
    expect(first).toHaveLength(11);
    const known = new Set(first.slice(0, 5).map((p) => p.id));
    expect((await s.draw(query, 6, known)).filter((p) => known.has(p.id))).toEqual([]);
    expect((await s.draw(query, 8, known)).filter((p) => known.has(p.id))).toHaveLength(2);
  });
  it('looks in several files when one is not enough, and by opening', async () => {
    const { shelf: s } = shelf(files);
    expect(await s.draw({ themes: ['pin'], from: 400, to: 3200 }, 500)).toHaveLength(140);
    const french = await s.draw({ opening: 'French Defense', from: 400, to: 3200 }, 500);
    expect(french).toHaveLength(80);
    expect(french.every((p) => p.opening === 'French Defense')).toBe(true);
  });
  it('mixes several files when asked for variety', async () => {
    const { shelf: s, read } = shelf(files);
    const got = await s.draw({ from: 400, to: 3200 }, 9, new Set(), { spread: 3 });
    expect(got).toHaveLength(9);
    expect(read).toHaveLength(3);
  });
  it('opens a file once', async () => {
    const { shelf: s, read } = shelf(files);
    await Promise.all([s.read('pins'), s.read('pins')]);
    await s.read('pins');
    expect(read).toEqual(['pins']);
  });
  it('knows which files are worth opening', async () => {
    const { shelf: s } = shelf(files);
    const index = await s.index();
    expect(candidates(index, { themes: ['fork'], from: 1000, to: 1590 }).map((c) => c.file.name)).toEqual(['fork-0']);
    expect(candidates(index, { themes: ['castling'], from: 400, to: 3200 })).toEqual([]);
    expect(fits({ themes: ['pin', 'fork'], from: 1000, to: 2000 }, PUZZLES[0])).toBe(true);
  });
  it('counts puzzles in a range', () => {
    expect([399, 400, 499, 500, 9999].map(bandOf)).toEqual([0, 0, 0, 1, BANDS - 1]);
    expect(countIn([10, 20, 30], 400, 699)).toBe(60);
    expect(countIn([10, 20, 30], 450, 599)).toBe(25);
    expect(countIn([40], 400, 599, 400)).toBe(20);
  });
});

describe('puzzle rating', () => {
  const now = Date.UTC(2026, 11, 27);
  it('expects half of the puzzles at the own level', () => {
    expect(solveChance(1500, 1500)).toBe(0.5);
    expect(solveChance(1700, 1500)).toBeCloseTo(0.76, 2);
  });
  it('follows the example in the Glicko paper', () => {
    // One period with three games, taken one after the other here: close to 1464 and 151.4.
    let r = { value: 1500, deviation: 200, at: now, n: 0 };
    for (const [rating, spread, score] of [[1400, 30, 1], [1550, 100, 0], [1700, 300, 0]]) r = rate(r, { rating, spread }, score, now);
    expect(r.value).toBeGreaterThan(1455);
    expect(r.value).toBeLessThan(1475);
    expect(r.deviation).toBeCloseTo(151.4, 0);
  });
  it('moves fast at first, then settles', () => {
    const first = rate(newRating(), { rating: 1000, spread: 80 }, 1, now);
    expect(first.value - RATING.start).toBeGreaterThan(100);
    let r = first;
    for (let i = 0; i < 200; i++) r = rate(r, { rating: r.value, spread: 80 }, i % 2, now);
    const next = rate(r, { rating: r.value, spread: 80 }, 1, now);
    expect(next.value - r.value).toBeGreaterThan(5);
    expect(next.value - r.value).toBeLessThan(14);
  });
  it('is less sure after a break', () => {
    const r = { value: 1500, deviation: 60, at: now, n: 50 };
    expect(deviationNow(r, now)).toBe(60);
    expect(deviationNow(r, now + 90 * 86_400_000)).toBeGreaterThan(120);
    expect(deviationNow(r, now + 9999 * 86_400_000)).toBe(RATING.deviationMax);
  });
  it('stays in the range that puzzles have', () => {
    let r = newRating(RATING.lowest);
    for (let i = 0; i < 20; i++) r = rate(r, { rating: 400, spread: 80 }, 0, now);
    expect(r.value).toBe(RATING.lowest);
  });
  it('estimates a level from results', () => {
    const results = (share: number) => Array.from({ length: 50 }, (_, i) => ({ rating: 1500, score: i < share * 50 ? 1 : 0 }));
    expect(performance(results(0.5), 1500)).toBeCloseTo(1500, -1);
    expect(performance(results(0.8), 1500)).toBeGreaterThan(1680);
    expect(performance([{ rating: 1500, score: 1 }], 1500)).toBeLessThan(1650);
  });
  it('guesses from game ratings', () => {
    expect(fromGames(800)).toBe(1140);
    expect(fromGames(2200)).toBe(2300);
  });
});
