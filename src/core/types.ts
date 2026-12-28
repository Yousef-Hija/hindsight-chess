import type { ColorChar } from './chess/position';
import type { GameDigest } from './stats/digest';

export type { ColorChar } from './chess/position';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
export type GameSource = 'pgn' | 'file' | 'chesscom' | 'lichess' | 'played' | 'sample';
export type SpeedClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence' | 'unknown';

export interface TimeControl {
  /** Original tag text, e.g. "600+5". */
  raw: string;
  /** Starting time in seconds, or null when unknown. */
  base: number | null;
  increment: number;
  speed: SpeedClass;
}

export interface PlayerInfo {
  name: string;
  rating: number | null;
  title?: string;
}

export interface GameMove {
  san: string;
  uci: string;
  /** Clock after the move in seconds. */
  clock?: number;
  /** Seconds spent on the move. */
  spent?: number;
  comment?: string;
  nags?: number[];
}

export interface GameRecord {
  id: string;
  source: GameSource;
  url?: string;
  headers: Record<string, string>;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  termination?: string;
  /** Local calendar date YYYY-MM-DD when known. */
  date: string | null;
  /** Milliseconds, for sorting. Falls back to the import time. */
  playedAt: number;
  importedAt: number;
  timeControl: TimeControl;
  eco?: string;
  opening?: string;
  initialFen: string;
  moves: GameMove[];
  /** Which side the user played, when known. */
  userColor: ColorChar | null;
  review: ReviewStatus;
}

export type ReviewStatus =
  | { state: 'none' }
  | { state: 'partial'; preset: string; done: number; total: number }
  /** `seen`: when the reader first looked at it. */
  | { state: 'done'; preset: string; at: number; white: number; black: number; digest?: GameDigest; seen?: number };
