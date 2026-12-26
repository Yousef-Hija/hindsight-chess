/**
 * Every number that decides a label or a score lives here. The debug panel on the review screen prints
 * these values next to what a move actually measured.
 *
 * Terms: E is expected points (0 to 1) for the player who moved. L is the loss, E of the best move minus
 * E of the move played, never below 0.
 */

/** Bump when a rule changes, so stored reviews are brought up to date. */
export const RULES_VERSION = 3;

/** A value that depends on rating: linear between two ratings and flat outside them. */
export interface ByRating {
  ratings: readonly [number, number];
  values: readonly [number, number];
}

export function byRating(rule: ByRating, rating: number): number {
  const [r0, r1] = rule.ratings;
  const [v0, v1] = rule.values;
  const t = Math.min(1, Math.max(0, (rating - r0) / (r1 - r0)));
  return v0 + (v1 - v0) * t;
}

export const EXPECTED = {
  /** E = 1 / (1 + exp(-k * cp)) */
  k: 0.00368208,
  /**
   * k is multiplied by this. scripts/corpus/fit-k.ts measures the factor on real results: about 0.47 at
   * 1030, 0.65 at 1300, 0.86 at 1800 and 1.2 above 2000. We go half way from 1 to the measured line, so
   * a piece dropped by a beginner still registers as the serious error it is.
   */
  kFactor: { ratings: [1000, 2400], values: [0.74, 1.12] } as ByRating,
  /** Used when a game carries no rating. */
  defaultRating: 1500,
} as const;

/** Upper limits of L for the plain labels. Anything above the last one is a Blunder. */
export const LOSS = {
  /** Below this L rounds to 0.00: as good as the engine's first choice, and also called Best. */
  best: 0.005,
  excellent: 0.02,
  good: 0.05,
  inaccuracy: 0.1,
  mistake: 0.2,
} as const;

export const BOOK = {
  /**
   * A named opening move that loses more than this (E at the plain k, whatever the rating) is not theory, and nothing
   * after it is. Settled once by scripts/build-openings.ts, which marks such positions in public/data/openings.json. For the
   * common doubtful openings it goes by what Chess.com counts as book instead: see data/openings/theory.tsv.
   */
  maxLoss: 0.08,
} as const;

export const BRILLIANT = {
  /** Largest L that still counts as near-best. */
  maxLoss: { ratings: [1000, 2200], values: [0.05, 0.02] } as ByRating,
  /** Net pawns really on offer, after what the move itself captured and what is won straight back. */
  minOffer: 2,
  /**
   * How much of what is won straight back counts against a piece that moves to where it can be taken. Newer players get full
   * credit for the offer, even when taking it loses more. For a piece merely left hanging all of it always counts.
   */
  regainedShare: { ratings: [1000, 1800], values: [0, 1] } as ByRating,
  /** Giving up the queen counts even when almost her full value comes back in other pieces. */
  minQueenOffer: 1,
  /** Another legal move would have kept at least this much of the offer. */
  minVoluntary: 2,
  /** E after the move. Lower means the position is bad afterwards. */
  minAfter: { ratings: [1000, 2200], values: [0.42, 0.46] } as ByRating,
  /** E of the best other move. Higher means the player was completely winning without it. */
  maxWithout: { ratings: [1000, 2200], values: [0.92, 0.86] } as ByRating,
  /** The same for a sacrifice that is only near the best. With a better move that wins as well, there was no need for it. */
  maxWithoutNear: { ratings: [1000, 1800], values: [0.92, 0.8] } as ByRating,
} as const;

export const GREAT = {
  /** The move has to be the engine's choice, or tie with it. */
  maxLoss: 0.005,
  /** The only good move: every other one gives up at least this much E. Newer players get it for a smaller gap. */
  onlyGap: { ratings: [1000, 2200], values: [0.1, 0.15] } as ByRating,
  /** E after the move, so the best way to lose slowly is not called great. */
  minAfter: 0.37,
  /** E of the second-best move. Higher means the alternative was winning too. */
  maxSecond: 0.8,
  /** Outcome bands for "turns a loss into a level game" and "turns a level game into a win". */
  losing: 0.35,
  level: 0.43,
  levelTop: 0.6,
  winning: 0.72,
} as const;

export const MISS = {
  /** L of the opponent's move just before: this much counts as an error to punish. */
  opponentError: 0.1,
  /** L of the reply that let it go. */
  minLoss: 0.1,
  /** E the opponent's error had given the player. Less means the game was still going badly, so nothing was there to win. */
  minChance: 0.5,
  /** The player must be no worse off than before the opponent's error, give or take this much E. */
  slack: 0.05,
  /** Longest mate (in moves) that a player is expected to see. */
  mateIn: { ratings: [1000, 2200], values: [3, 6] } as ByRating,
  /** L needed for a missed mate, so +15 instead of mate in 3 is not held against anyone. */
  mateMinLoss: 0.02,
  /** A win was there (E at least this)... */
  winning: 0.8,
  /** ...and afterwards the game is roughly level: E between these. */
  levelFrom: 0.4,
  levelTo: 0.72,
} as const;

export const TRICKY = {
  /** L range. Below it the move is simply good, above it the trap costs too much. */
  minLoss: 0.02,
  maxLoss: 0.1,
  /** Like Chess.com, it takes a sacrifice or a threat to call a move tricky: mate, or at least this much material. */
  minThreat: 2,
  /** A move that more players of that rating than this would choose is not tricky either. */
  maxFound: 0.5,
  /** A reply "holds" when it costs the opponent less than this. */
  holds: 0.04,
  /** At most this many replies may hold. */
  maxHolds: 2,
  /** A trap reply costs the opponent at least this. */
  trapLoss: 0.15,
  /** Maia's probability, at the opponent's rating, for a reply to count as natural. */
  natural: 0.12,
  /** How likely the opponent is to go wrong in total. It also has to be at least as likely as finding a reply that holds. */
  minFallFor: 0.35,
  /** Without Maia: a capture, recapture, check or threat this close (in E) to the best move of a shallow search. */
  shallowDepth: 3,
  shallowGap: 0.03,
  /** Natural replies checked per position. */
  maxReplies: 4,
} as const;

/** Which moves go back to the engine at the higher depth. Limits are looser than the labels' own. */
export const RECHECK = {
  /** A candidate Brilliant may be this much further from best. */
  brilliantSlack: 0.05,
  /** A candidate Great may miss the gap by this much. */
  greatSlack: 0.04,
  /** L this close to a label boundary at Mistake or Blunder is settled at the higher depth. */
  nearBoundary: 0.015,
  /** The search before and the search after the move disagree by this much E. */
  disagreement: 0.05,
  /** Rounds of rechecking, as a deeper look can turn up a new candidate. */
  rounds: 2,
} as const;

/** What the other side threatens: found by letting them move twice. */
export const THREAT = {
  /** E the threat would win. */
  minGain: 0.1,
  /** Pawns a capture, a check or a promotion would win, unless it mates. */
  minMaterial: 1,
  /** The same for a quiet move: going for a loose pawn is a plan, not a threat. */
  quietMaterial: 2,
} as const;

/**
 * Accuracy the way Chess.com counts it. The formula is not public: this one was worked out from the accuracies in its public
 * game archives with scripts/corpus/fit-accuracy.ts. It has a win chance of its own, x pawns ahead, the same for every rating:
 * E = 1/2 + 1/2 * x^power / (x^power + half^power), mirrored for the side that is behind. A mate counts as a certain win.
 */
export const ACCURACY = {
  /** Pawns ahead at which three quarters of the point are expected. */
  half: 2.9,
  power: 1.75,
  /** Accuracy of a move: A = 100 * exp(-decay * L), where L is lost on the curve above. The game's is 2 * mean(A) - 100, at least 0. */
  decay: 5.4,
} as const;

/** Lowest accuracy for each grade. */
export const GRADES: readonly (readonly [string, number])[] = [
  ['A+', 97], ['A', 93], ['A-', 90], ['B+', 87], ['B', 83], ['B-', 79], ['C+', 75], ['C', 70], ['C-', 65], ['D', 55], ['F', 0],
];
/** Fewer moves than this in an area get no grade. */
export const GRADE_MIN_MOVES = 3;

export const PHASE = {
  /** Endgame: both sides have at most this much besides king and pawns (queen 9, rook 5, minor 3). */
  endgameMaterial: 13,
  /** The opening never lasts past this many half-moves. */
  openingMaxPly: 30,
  /** Minor pieces off their home squares (or traded), out of 8, that end the opening. */
  developedMinors: 6,
  /** Pieces traded that end the opening. */
  tradedPieces: 6,
} as const;

export const AREAS = {
  /** Tactics: the best move beat the third-best by this much E, and wins material or mates. */
  tacticGap: 0.12,
  /** Defense: the opponent had a real threat, or the player stood worse than this E but was not lost. */
  worseThan: 0.42,
  lostBelow: 0.08,
} as const;

export const TIME_PRESSURE = {
  /** Under this share of the starting time... */
  share: 0.1,
  /** ...kept within these limits, in seconds. */
  minSeconds: 10,
  maxSeconds: 60,
} as const;

export const MOMENTS = {
  /** Most positions shown in Key Moments. */
  max: 10,
} as const;

/** Straight lines between points, level beyond the first and the last. */
export type Curve = readonly (readonly [x: number, y: number])[];

export const RATING = {
  /** The accuracy, by rating, with which a player's game rating equals their own rating. */
  usual: {
    /**
     * Follows the mean accuracy of 41,000 sides of games in Chess.com's public archives, lowered by 5 points: there the game
     * rating mostly lies above the player's own. Neither formula nor examples are published, so by how much is a guess from
     * a few reviews.
     */
    chesscom: [[100, 57], [500, 63.8], [1000, 67.2], [1500, 69.8], [2000, 72.8], [2500, 77.2], [3000, 82]] as Curve,
    /** Median of 420 sides of rated Lichess games between 1000 and 2200, with scripts/corpus/fit-rating.ts. The ends are drawn on by hand. */
    other: [[400, 55], [1000, 63.5], [2200, 85], [2700, 89], [3000, 91]] as Curve,
  },
  /** Rating points for each point of accuracy above or below the usual... */
  perPoint: 77,
  /** ...levelling off at this many: one game never says a player is somebody else. */
  reach: 900,
  min: 100,
  max: 3500,
  /** Fewer judged moves than this give no estimate. */
  minMoves: 6,
  /** A game of this many judged moves counts as much as the player's known rating. */
  priorMoves: 8,
  /** Stands in for a missing rating. */
  typical: 1500,
  /** How far one game's estimate usually lands from the real rating, on games the fit had not seen. */
  typicalMiss: 400,
} as const;
