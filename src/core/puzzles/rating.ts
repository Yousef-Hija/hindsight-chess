/**
 * The reader's own puzzle rating, after Mark Glickman's Glicko system. Solving and failing count like games against the puzzle.
 * The deviation says how sure the number is: it shrinks with every puzzle and grows again during a break.
 */

export interface Rating {
  value: number;
  deviation: number;
  /** When it last changed. */
  at: number;
  /** Rated puzzles so far. */
  n: number;
}

export const RATING = {
  start: 1000,
  /** Nothing is known yet. */
  deviationMax: 350,
  /** A guess from game ratings is worth this much. */
  deviationGuess: 200,
  deviationMin: 50,
  /** After this many idle days a settled rating counts as unknown again. */
  forgetDays: 720,
  lowest: 400,
  highest: 3200,
} as const;

const Q = Math.log(10) / 400;
const DAY = 86_400_000;

export const newRating = (value: number = RATING.start, deviation: number = RATING.deviationMax, at = 0): Rating => ({ value: clamp(value), deviation, at, n: 0 });

const clamp = (v: number): number => Math.max(RATING.lowest, Math.min(RATING.highest, v));
const g = (deviation: number): number => 1 / Math.sqrt(1 + (3 * Q * Q * deviation * deviation) / (Math.PI * Math.PI));

/** The chance to solve a puzzle. */
export const solveChance = (own: number, puzzle: number, spread = 0): number => 1 / (1 + 10 ** ((-g(spread) * (own - puzzle)) / 400));

/** How sure the rating is today, after the days since the last puzzle. */
export function deviationNow(r: Rating, now: number): number {
  const days = r.at ? Math.max(0, (now - r.at) / DAY) : 0;
  const perDay = (RATING.deviationMax ** 2 - RATING.deviationMin ** 2) / RATING.forgetDays;
  return Math.min(RATING.deviationMax, Math.sqrt(r.deviation ** 2 + perDay * days));
}

/** The rating after one more puzzle. `score` is 1 for solved and 0 for failed. */
export function rate(r: Rating, puzzle: { rating: number; spread: number }, score: number, now: number): Rating {
  const deviation = deviationNow(r, now);
  const weight = g(puzzle.spread);
  const chance = solveChance(r.value, puzzle.rating, puzzle.spread);
  const information = Q * Q * weight * weight * chance * (1 - chance);
  const spread2 = 1 / (1 / (deviation * deviation) + information);
  const value = r.value + Q * spread2 * weight * (score - chance);
  return { value: clamp(value), deviation: Math.max(RATING.deviationMin, Math.sqrt(spread2)), at: now, n: r.n + 1 };
}

/** Still finding its level: shown with a question mark. */
export const isProvisional = (r: Rating, now: number): boolean => deviationNow(r, now) > 110;

/**
 * The level at which someone would score what they scored: solved shares of puzzles with known ratings. `around` keeps a few
 * lucky answers from saying too much, like two drawn games against that rating.
 */
export function performance(results: readonly { rating: number; score: number }[], around: number): number {
  const all = [...results, { rating: around, score: 0.5 }, { rating: around, score: 0.5 }];
  const got = all.reduce((sum, x) => sum + x.score, 0);
  let [low, high] = [RATING.lowest - 400, RATING.highest + 400];
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    const expected = all.reduce((sum, x) => sum + solveChance(mid, x.rating), 0);
    if (expected < got) low = mid;
    else high = mid;
  }
  return Math.round((low + high) / 2);
}

/** A first guess from a rating in games. People solve puzzles at a higher number than they play at, most of all below 1500. */
export const fromGames = (game: number): number => clamp(Math.round(game + Math.max(100, 500 - 0.2 * game)));
