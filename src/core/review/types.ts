import type { LabelId } from '@/config/labels';
import type { ColorChar } from '../types';

/**
 * An evaluation, always from White's side. Exactly one field is set.
 * The engine reports scores for the side to move; they are flipped once, where UCI is parsed.
 */
export interface Score {
  cp?: number;
  /** Moves to mate. Positive when White mates. Never 0: a finished game uses `final`. */
  mate?: number;
  /** White's points when the game is over in this position. */
  final?: 0 | 0.5 | 1;
}

export interface EngineLine {
  score: Score;
  depth: number;
  /** Principal variation in UCI. pv[0] is the move this line is about. */
  pv: string[];
}

export interface PositionEval {
  fen: string;
  /** Depth reached and depth asked for (they differ when the time cap stops a search). */
  depth: number;
  asked: number;
  multipv: number;
  /** Best first. Empty when the game is over. */
  lines: EngineLine[];
  score: Score;
}

export type Phase = 'opening' | 'middlegame' | 'endgame';

export interface TracePart {
  text: string;
  ok: boolean;
  /** Parts marked "any" are alternatives: one of them is enough. */
  any?: boolean;
}

/** Why a label was or was not given. The debug panel prints these in order. */
export interface TraceEntry {
  label: LabelId;
  passed: boolean;
  parts: TracePart[];
}

export interface SacrificeInfo {
  /** Net pawns offered after counting what the move itself captured. */
  offered: number;
  /** Least material the player could have lost with another move. */
  unavoidable: number;
  /** Square and type of the piece on offer. */
  square: string;
  piece: string;
  /** The capture that accepts it. */
  accept: string;
  /** How much of it the player can take straight back elsewhere when the offer is accepted. */
  regained: number;
  /** False when the same piece was already on offer a move earlier and the opponent left it. */
  fresh: boolean;
  /** Expected play if the opponent accepts, starting with the capture. Only for Brilliant moves. */
  line?: string[];
}

export interface TrapReply {
  uci: string;
  san: string;
  /** Probability that a player of this rating plays it, when Maia ran. */
  prob: number | null;
  /** Expected points the reply loses for the opponent. */
  loss: number;
  /** Why it looks natural: "takes back", "wins a pawn", ... */
  why: string;
  /** The most natural reply of all. */
  first: boolean;
  /** How it is punished, starting with the reply itself. */
  line: string[];
}

/** What a trick is built on: a piece given up, or a threat to mate or to win material. */
export type Aim = 'sacrifice' | 'mate' | 'material';

/** What the opponent can do after a possible trap. */
export interface TrapCheck {
  /** SAN of the replies that hold. */
  holds: string[];
  /** Every searched reply holds, so there may be more. */
  manyHold: boolean;
  /** Natural-looking replies with what each one costs, most dangerous first. */
  replies: TrapReply[];
  /** Total chance of a losing natural reply, when Maia ran. */
  fallFor: number | null;
  /** Total chance of a natural reply that holds, when Maia ran. */
  holdFor: number | null;
  /** Chance that a player of the mover's rating plays the move at all, when Maia ran. Only asked when everything else fits. */
  found?: number | null;
  /** What the best move would have been built on. Only asked when everything else fits. */
  instead?: Aim[];
}

export interface TrapInfo extends TrapCheck {
  /** Whether the opponent fell for it. Null when the game ended first. */
  sprung: boolean | null;
}

export interface ThreatInfo {
  uci: string;
  san: string;
  pv: string[];
  /** Expected points the threat would win for the side making it. */
  gain: number;
  score: Score;
}

export interface MoveReview {
  /** 0-based: this move leads from position `index` to `index + 1`. */
  index: number;
  color: ColorChar;
  san: string;
  uci: string;
  label: LabelId;
  /** Expected points for the mover with best play, and after the move played. */
  before: number;
  after: number;
  /** Expected points of the best move other than the one played, when there was one. */
  second: number | null;
  loss: number;
  accuracy: number;
  score: Score;
  bestScore: Score;
  bestUci: string | null;
  bestSan: string | null;
  bestLine: string[];
  /** Expected play after the move, starting with the opponent's reply. */
  reply: string[];
  /** Name of the known opening this move reaches, when the position has one. */
  opening?: string;
  phase: Phase;
  tactical: boolean;
  defensive: boolean;
  timePressure: boolean;
  /** Set for every move whose replies were checked, not only Tricky ones. */
  trap?: TrapInfo;
  sacrifice?: SacrificeInfo;
  /** What the opponent threatened before this move. */
  threat?: ThreatInfo;
}

export type SkillArea = Phase | 'tactics' | 'defense';

export interface AreaScore {
  accuracy: number | null;
  grade: string | null;
  moves: number;
}

export interface SideReport {
  color: ColorChar;
  accuracy: number;
  averageLoss: number;
  counts: Record<LabelId, number>;
  areas: Record<SkillArea, AreaScore>;
  /** Fitted estimate of the level this side played at. */
  estimatedRating: number | null;
}

export interface GameReview {
  gameId: string;
  /** Bumped when classification rules change, so stored reviews are relabelled on load. */
  rules: number;
  preset: string;
  depth: number;
  engine: string;
  at: number;
  opening: { eco: string; name: string; ply: number } | null;
  positions: PositionEval[];
  moves: MoveReview[];
  sides: Record<ColorChar, SideReport>;
  /** Move indexes worth stopping at. */
  moments: number[];
}
