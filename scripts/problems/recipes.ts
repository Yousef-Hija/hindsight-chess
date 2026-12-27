/** What kinds of problems to compose: the stipulation, the rules, and which men may stand on the board. */
import type { Twist } from '../../src/core/problems/rules';
import type { ForcedKind, Goal } from '../../src/core/problems/solve';

export interface Recipe {
  kind: ForcedKind | 'help' | 'series' | 'serieshelp' | 'seriesself';
  /** Moves as printed. Half a move more means that White begins a helpmate. */
  n: number;
  goal?: Goal;
  twist?: Twist;
  files?: number;
  ranks?: number;
  /** Men to choose from besides the kings, by weight: a letter that stands twice comes twice as often. */
  white: string;
  black: string;
  /** Fewest and most men of each side besides the kings. */
  men: [number, number, number, number];
  /** One of these has to be on the board. */
  must?: string;
}

const W = 'QRRBBNNPPPP';
const B = 'qrrbbnnppppppp';

export const RECIPES: Record<string, Recipe> = {
  direct2: { kind: 'direct', n: 2, white: W, black: B, men: [2, 7, 0, 7] },
  direct3: { kind: 'direct', n: 3, white: W, black: B, men: [2, 5, 0, 5] },
  direct4: { kind: 'direct', n: 4, white: W, black: B, men: [1, 4, 0, 4] },
  self1: { kind: 'self', n: 1, white: W, black: B, men: [3, 8, 1, 5] },
  self2: { kind: 'self', n: 2, white: W, black: B, men: [3, 9, 1, 4] },
  self3: { kind: 'self', n: 3, white: W, black: B, men: [3, 7, 1, 3] },
  reflex1: { kind: 'reflex', n: 1, white: W, black: B, men: [2, 6, 1, 5] },
  reflex2: { kind: 'reflex', n: 2, white: W, black: B, men: [2, 6, 1, 4] },
  help1: { kind: 'help', n: 1, white: W, black: B, men: [1, 4, 1, 5] },
  help15: { kind: 'help', n: 1.5, white: W, black: B, men: [1, 4, 1, 5] },
  help2: { kind: 'help', n: 2, white: W, black: B, men: [1, 3, 1, 5] },
  help25: { kind: 'help', n: 2.5, white: W, black: B, men: [1, 3, 1, 4] },
  help3: { kind: 'help', n: 3, white: W, black: B, men: [1, 2, 1, 4] },
  series3: { kind: 'series', n: 3, white: W, black: B, men: [1, 4, 1, 5] },
  series4: { kind: 'series', n: 4, white: W, black: B, men: [1, 3, 1, 5] },
  series5: { kind: 'series', n: 5, white: W, black: B, men: [1, 2, 1, 5] },
  series6: { kind: 'series', n: 6, white: W, black: B, men: [1, 2, 1, 5] },
  serieshelp2: { kind: 'serieshelp', n: 2, white: W, black: B, men: [1, 3, 1, 4] },
  serieshelp3: { kind: 'serieshelp', n: 3, white: W, black: B, men: [1, 3, 1, 4] },
  serieshelp4: { kind: 'serieshelp', n: 4, white: W, black: B, men: [1, 2, 1, 3] },
  serieshelp5: { kind: 'serieshelp', n: 5, white: W, black: B, men: [1, 2, 1, 3] },
  seriesstale3: { kind: 'series', n: 3, goal: 'stalemate', white: W, black: B, men: [1, 4, 0, 4] },
  seriesstale4: { kind: 'series', n: 4, goal: 'stalemate', white: W, black: B, men: [1, 3, 0, 4] },
  seriesstale5: { kind: 'series', n: 5, goal: 'stalemate', white: W, black: B, men: [1, 2, 0, 4] },
  seriesself2: { kind: 'seriesself', n: 2, white: W, black: B, men: [2, 7, 1, 3] },
  seriesself3: { kind: 'seriesself', n: 3, white: W, black: B, men: [2, 6, 1, 3] },
  seriesself4: { kind: 'seriesself', n: 4, white: W, black: B, men: [2, 5, 1, 3] },

  // Fairy pieces.
  grasshopper2: { kind: 'direct', n: 2, white: `${W}GGGG`, black: `${B}ggg`, men: [2, 6, 0, 5], must: 'g' },
  grasshopperhelp2: { kind: 'help', n: 2, white: 'QRBNPPGGGG', black: `${B}ggg`, men: [1, 3, 1, 4], must: 'g' },
  nightrider2: { kind: 'direct', n: 2, white: `${W}HHHH`, black: `${B}hh`, men: [2, 6, 0, 5], must: 'h' },
  nightriderhelp2: { kind: 'help', n: 2, white: 'QRBPPHHHH', black: `${B}hh`, men: [1, 3, 1, 4], must: 'h' },
  compound2: { kind: 'direct', n: 2, white: 'RBNPPPPCCAAM', black: `${B}`, men: [1, 4, 0, 6], must: 'cam' },
  compoundhelp2: { kind: 'help', n: 2, white: 'NBPPCCAAM', black: `${B}ca`, men: [1, 2, 1, 4], must: 'cam' },
  leaper2: { kind: 'direct', n: 2, white: `${W}LLLZZZ`, black: `${B}lz`, men: [2, 6, 0, 5], must: 'lz' },
  leaperhelp2: { kind: 'help', n: 2, white: 'QRBPPLLZZ', black: `${B}lz`, men: [1, 3, 1, 4], must: 'lz' },
  // Other boards.
  small2: { kind: 'direct', n: 2, files: 5, ranks: 5, white: W, black: B, men: [1, 5, 0, 5] },
  small3: { kind: 'direct', n: 3, files: 5, ranks: 5, white: W, black: B, men: [1, 4, 0, 5] },
  six2: { kind: 'direct', n: 2, files: 6, ranks: 6, white: W, black: B, men: [2, 6, 0, 6] },
  six3: { kind: 'direct', n: 3, files: 6, ranks: 6, white: W, black: B, men: [1, 4, 0, 5] },
  cylinder2: { kind: 'direct', n: 2, twist: { cylinder: true }, white: W, black: B, men: [2, 6, 0, 6] },
  cylinderhelp2: { kind: 'help', n: 2, twist: { cylinder: true }, white: W, black: B, men: [1, 3, 1, 4] },
  // Other rules.
  circe2: { kind: 'direct', n: 2, twist: { circe: true }, white: W, black: B, men: [2, 6, 0, 6] },
  circehelp2: { kind: 'help', n: 2, twist: { circe: true }, white: W, black: B, men: [1, 3, 1, 5] },
  andernach2: { kind: 'direct', n: 2, twist: { andernach: true }, white: W, black: B, men: [2, 6, 0, 6] },
  andernachhelp2: { kind: 'help', n: 2, twist: { andernach: true }, white: W, black: B, men: [1, 3, 1, 5] },
  madrasi2: { kind: 'direct', n: 2, twist: { madrasi: true }, white: W, black: 'qrrbbnnppp', men: [2, 6, 1, 6] },
  madrasihelp2: { kind: 'help', n: 2, twist: { madrasi: true }, white: W, black: 'qrrbbnnppp', men: [1, 3, 1, 5] },
  grid2: { kind: 'direct', n: 2, twist: { grid: true }, white: W, black: B, men: [2, 7, 0, 5] },
  gridhelp2: { kind: 'help', n: 2, twist: { grid: true }, white: W, black: B, men: [1, 4, 1, 5] },
};
