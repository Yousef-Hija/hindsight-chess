/**
 * Numbers behind the difficulty of puzzles from the reader's own games. Nobody has rated those, so it is estimated, on the scale
 * of the puzzle ratings of Lichess: how src/core/training/difficulty.ts uses the numbers is explained there.
 */

/** Where every puzzle starts. */
export const START = 1363;

/**
 * What the position and the move look like, in points. Least squares over 133,000 rated puzzles, by scripts/puzzles/fit-difficulty.ts.
 * On 33,000 others the ratings differ by 465 from their mean, and by 357 from this estimate.
 */
export const LOOKS = {
  'mate in 1': -387,
  'mate in 2': -182,
  'mate in 3': -4,
  'mate in 4': 281,
  'mate in 5 or more': 491,
  'one move': -214,
  'three moves': 215,
  'four moves or more': 436,
  'check': -184,
  'winning capture': 4,
  'even capture': 77,
  'capture at a loss': 134,
  'offer': 114,
  'taking back': -53,
  'quiet': 132,
  'quiet on the way to mate': 218,
  'promotion': 30,
  'underpromotion': 124,
  'castling': 276,
  'en passant': 234,
  'pawn': 79,
  'knight': -39,
  'bishop': -12,
  'rook': -8,
  'king': 98,
  'backwards': 65,
  'far': -22,
  'in check': 157,
  'choice': 60,
  'hardly a choice': -34,
  'other checks': 207,
  'other captures': 81,
  'something else to take': 61,
  'under threat': 5,
  'pieces': -3,
  'ending': -10,
  'pawn ending': 22,
  'behind': 10,
};
export type Sign = keyof typeof LOOKS;
export const SIGNS = Object.keys(LOOKS) as Sign[];

/**
 * What makes a position from a game easier than a rated puzzle that looks alike, measured on 906 serious errors in reviewed games by
 * scripts/puzzles/fit-missed.ts. A rated puzzle goes on after its first move, but in a game a capture that takes back or simply wins
 * something is often all there is to find.
 */
export const PLAIN_CAPTURE = -500;
/** With one, two or three good moves among the engine's first three. Three often means that there are even more. */
export const GOOD_MOVES = [0, -330, -700];

/**
 * How often a player finds the move of a rated puzzle during the game, by the rating of both: 1229 puzzles in the games they come
 * from, with the same script. Even easy moves are missed by a slip now and then.
 */
export const AT_THE_BOARD = { slips: 0.07, lead: 450, scale: 650 };

/** By how much the looks miss the true rating, as a standard deviation. */
export const MISSES_BY = 357;
/** This much of a standard deviation to both sides holds half of all cases. That is the range shown. */
export const HALF = 0.6745;
/** Stands in for a player without a rating. */
export const UNRATED = 1500;
