/**
 * What is usual at each rating, measured on 78,263 rated games from the open Lichess database (October 2026) with
 * scripts/corpus/usual.ts. Every number was worked out with the same code that looks at the reader's games. Where fewer
 * than 300 games stand behind a number, it follows the column beside it.
 */

/** The ratings of the columns below, on the scale of Lichess. The first stands for everything under 900. */
const AT = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400] as const;

const TABLE = {
  /** Points from games with a lead of three pawns or more that lasted for two moves, or to the end of the game. */
  ahead: [0.707, 0.729, 0.742, 0.756, 0.751, 0.755, 0.761, 0.764, 0.787],
  /** Points from games with such a deficit. */
  behind: [0.242, 0.255, 0.252, 0.241, 0.239, 0.243, 0.255, 0.262, 0.263],
  /** Share of games with castling by move 10, and with castling at all. */
  castledSoon: [0.324, 0.374, 0.422, 0.457, 0.483, 0.521, 0.539, 0.554, 0.566],
  castled: [0.548, 0.672, 0.746, 0.791, 0.815, 0.845, 0.853, 0.859, 0.868],
  /** Share of games lost within 20 moves. */
  quickLoss: [0.207, 0.158, 0.131, 0.11, 0.096, 0.075, 0.063, 0.051, 0.036],
  /** Share of the losses that end in checkmate. */
  mated: [0.424, 0.348, 0.311, 0.272, 0.248, 0.232, 0.216, 0.205, 0.2],
  /** Share of games that reach an endgame. */
  endgame: [0.24, 0.287, 0.32, 0.353, 0.375, 0.406, 0.425, 0.451, 0.5],
  /** Points from the game right after a loss and right after a win, on the same day. */
  afterLoss: [0.426, 0.443, 0.473, 0.488, 0.481, 0.496, 0.5, 0.493, 0.512],
  afterWin: [0.492, 0.52, 0.514, 0.51, 0.507, 0.507, 0.532, 0.54, 0.555],
  /** Share of games lost on time without being lost on the board. */
  flagBullet: [0.207, 0.198, 0.186, 0.181, 0.18, 0.158, 0.151, 0.143, 0.114],
  flagBlitz: [0.072, 0.06, 0.066, 0.069, 0.068, 0.073, 0.08, 0.082, 0.066],
  flagRapid: [0.028, 0.028, 0.027, 0.024, 0.03, 0.031, 0.033, 0.04, 0.04],
  /** Share of games in which the clock runs low. */
  lowBullet: [0.427, 0.462, 0.478, 0.469, 0.496, 0.491, 0.508, 0.511, 0.53],
  lowBlitz: [0.194, 0.189, 0.188, 0.195, 0.201, 0.227, 0.264, 0.297, 0.357],
  lowRapid: [0.055, 0.053, 0.062, 0.066, 0.082, 0.095, 0.129, 0.178, 0.235],
  /** Share of the starting time used for the first ten moves. */
  firstBullet: [0.266, 0.237, 0.203, 0.177, 0.157, 0.138, 0.128, 0.119, 0.113],
  firstBlitz: [0.212, 0.175, 0.154, 0.134, 0.122, 0.114, 0.117, 0.115, 0.13],
  firstRapid: [0.129, 0.118, 0.113, 0.105, 0.098, 0.096, 0.096, 0.113, 0.13],
  /** Share of the starting time that is still there when a game is lost. */
  leftBullet: [0.237, 0.192, 0.192, 0.202, 0.187, 0.198, 0.194, 0.192, 0.196],
  leftBlitz: [0.414, 0.407, 0.407, 0.392, 0.392, 0.352, 0.315, 0.273, 0.232],
  leftRapid: [0.646, 0.63, 0.604, 0.581, 0.556, 0.52, 0.486, 0.411, 0.358],
} satisfies Record<string, readonly number[]>;
export type UsualName = keyof typeof TABLE;

/** The usual number at a rating on the scale of Lichess. */
export function usually(name: UsualName, rating: number): number {
  const row = TABLE[name];
  const at = Math.max(AT[0], Math.min(AT.at(-1)!, rating));
  const i = Math.min(AT.length - 2, AT.findLastIndex((r) => at >= r));
  return row[i] + ((at - AT[i]) / (AT[i + 1] - AT[i])) * (row[i + 1] - row[i]);
}

/** Ratings on Chess.com are lower than on Lichess for the same strength, most of all for beginners. A rough conversion. */
export const lichessScale = (chesscom: number): number => chesscom + Math.max(0, Math.min(350, (2500 - chesscom) * 0.2));
