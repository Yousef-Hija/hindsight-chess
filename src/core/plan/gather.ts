/** Brings together what the plan needs to know from everything that is stored. */
import { endingFeat, ENDINGS } from '../endgames/catalog';
import type { Outcome, Solve } from '../puzzles/log';
import { myGames } from '../stats/insights';
import type { Brief } from '../stats/brief';
import type { GameRecord } from '../types';
import { findingsIn, gamesThatCount, levelOfPlayer, type Evidence, type Finding } from './findings';
import { endingsFor, type Logs, type WeekInput } from './week';

export interface Sources {
  /** Every known game, oldest first. */
  career: readonly Brief[];
  library: readonly GameRecord[];
  solves: readonly Solve[];
  puzzleRating: number;
  feats: ReadonlyMap<string, { at: number; best: Outcome; last: Outcome }>;
  answers: readonly { at: number }[];
  runs: readonly { at: number; mode: string }[];
  /** Own mistakes that can be trained. */
  mistakes: number;
  /** Openings with puzzles of their own. */
  openings: ReadonlySet<string>;
}

export interface PlanData {
  now: number;
  evidence: Evidence;
  findings: Finding[];
  logs: Logs;
  /** For making a week or swapping a task. */
  input: Omit<WeekInput, 'minutes' | 'before'>;
}

const DAY = 86_400_000;
/** Reviews that say how someone plays now. */
const LATEST = 150;
/** Games that are still worth a look, newest first. */
const TO_REVIEW = 40;
/** Shorter ones have nothing to show. */
const MIN_PLIES = 16;
/** Without a rating from games: people play at a lower number than they solve puzzles at. */
const PUZZLES_ABOVE = 150;

/** Whether the reader has looked at the review of a game. */
export const isSeen = (g: GameRecord): boolean => g.review.state === 'done' && g.review.seen !== undefined;

/** Own games that wait for a look, newest first. Losses teach most, so they can be asked for alone. */
export const waitingGames = (library: readonly GameRecord[], now: number, losses = false): GameRecord[] =>
  myGames(library, { speed: 'any', color: 'any', days: 120 }, now).slice(-TO_REVIEW).reverse()
    .filter((g) => g.game.moves.length >= MIN_PLIES && !isSeen(g.game) && (!losses || g.outcome === 'loss')).map((g) => g.game);

export function gather(s: Sources, now: number): PlanData {
  const games = gamesThatCount(s.career, now);
  const mine = myGames(s.library, { speed: 'any', color: 'any', days: null }, now);
  const done = new Set(ENDINGS.filter((e) => { const f = s.feats.get(endingFeat(e.id)); return f && f.best !== 'bad'; }).map((e) => e.id));
  const wanted = endingsFor(s.puzzleRating);
  const evidence: Evidence = {
    now, games, level: levelOfPlayer(games) ?? s.puzzleRating - PUZZLES_ABOVE, reviewed: mine.filter((g) => g.game.playedAt > now - 365 * DAY).slice(-LATEST),
    solves: s.solves, puzzleRating: s.puzzleRating, endings: { done: wanted.filter((e) => done.has(e.id)).length, of: wanted.length },
  };
  const findings = findingsIn(evidence);
  return {
    now, evidence, findings,
    logs: {
      solves: s.solves, games: s.career.filter((b) => b.from !== 'here'), feats: s.feats, runs: s.runs, answers: s.answers,
      reviews: mine.flatMap((g) => (g.game.review.state === 'done' && g.game.review.seen ? [{ at: g.game.review.seen, lost: g.outcome === 'loss' }] : [])),
    },
    input: { evidence, findings, done, openings: s.openings, mistakes: s.mistakes, waiting: { games: waitingGames(s.library, now).length, losses: waitingGames(s.library, now, true).length } },
  };
}
