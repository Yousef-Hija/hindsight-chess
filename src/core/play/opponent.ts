/** How an opponent picks moves: at a chosen strength, and to a taste. */
import { fileOf, isAttacked, KING, kingSquare, other, PAWN, parseFen, rankOf, sideOf, typeOf, uciToMove, VALUE, applyMove, inCheck } from '../chess/position';
import { COACH_ORDER, VOICES, type CoachId, type Taste } from '../coach/voices';
import type { MoveProbability } from '../maia/encode';
import { nearestLevel, type MaiaLevel } from '../maia/predictor';
import type { ColorChar, GameRecord } from '../types';

export const MIN_STRENGTH = 400;
/** Anything at or above this plays without a limit. */
export const FULL_STRENGTH = 3200;
/** From here on the engine chooses the moves. Below, a network that learned from people does. */
const ENGINE_FROM = 2000;

export type Strength =
  /** Samples from Maia, which learned from human games, so weaker levels err the way people do. */
  | { kind: 'maia'; level: MaiaLevel; temperature: number; floor: number }
  /** Stockfish's own way to play at a rating: a shallow look at a few moves, and a choice that isn't always the best of them. */
  | { kind: 'limited'; level: number }
  | { kind: 'full' };

/** Stockfish's formula from a rating to its skill level, as in its search.h. */
export function skillLevel(elo: number): number {
  const e = (elo - 1320) / (3190 - 1320);
  return Math.min(19, Math.max(0, ((37.2473 * e - 40.8525) * e + 22.2943) * e - 0.311438));
}

export function strengthFor(rating: number): Strength {
  if (rating >= FULL_STRENGTH) return { kind: 'full' };
  if (rating >= ENGINE_FROM) return { kind: 'limited', level: skillLevel(rating) };
  const level = nearestLevel(rating);
  // Below Maia's lowest level the choice gets steadily looser. Between levels it tightens or loosens a little.
  if (rating < 1100) return { kind: 'maia', level, temperature: 1 + (1100 - rating) / 700, floor: 0.002 };
  return { kind: 'maia', level, temperature: 1 - (rating - level) / 1000, floor: 0.01 };
}

const distance = (a: number, b: number): number => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

/** How much a move is to somebody's taste. Around zero for an ordinary move, one or two for just their kind of thing. */
export function appeal(fen: string, uci: string, taste: Taste): number {
  const pos = parseFen(fen);
  const m = uciToMove(uci);
  const [me, them] = [pos.turn, other(pos.turn)];
  const piece = typeOf(pos.board[m.from]);
  const taken = pos.board[m.to] && sideOf(pos.board[m.to]) === them ? typeOf(pos.board[m.to]) : 0;
  const king = kingSquare(pos.board, them);
  const after = applyMove(pos, m);
  const closer = piece === KING || king < 0 ? 0 : Math.max(0, distance(m.from, king) - distance(m.to, king)) / 4 + (distance(m.to, king) <= 2 ? 0.4 : 0);
  const attack = (inCheck(after) ? 0.8 : 0) + (taken && piece !== PAWN ? 0.3 : 0) + Math.min(0.9, closer);
  // A piece for one of about the same worth, which will be taken back.
  const trade = taken && Math.abs(VALUE[taken] - VALUE[piece]) <= 1 && isAttacked(after.board, m.to, them) ? 1 : 0;
  return taste.attack * attack + taste.trade * trade * (sideOf(pos.board[m.from]) === me ? 1 : 0) + taste.pawns * (piece === PAWN ? 0.5 : 0);
}

/** A promotion to less than a queen. Nobody does that without a reason, so only a first choice may be one. */
const lesser = (uci: string): boolean => uci.length > 4 && !uci.endsWith('q');

/** Draws a move from the policy. Moves under the floor are left out so odd ones stay rare. `lean` favours some, as powers of e. */
export function sampleMove(moves: readonly MoveProbability[], temperature: number, floor: number, random: () => number, lean: (uci: string) => number = () => 0): string {
  const kept = moves.filter((m, i) => i === 0 || (m.prob >= floor && !lesser(m.uci)));
  const weights = kept.map((m) => m.prob ** (1 / temperature) * Math.exp(lean(m.uci)));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < kept.length; i++) {
    r -= weights[i];
    if (r <= 0) return kept[i].uci;
  }
  return kept[0].uci;
}

/** Lines a limited engine looks at before it chooses. */
export const LIMITED_LINES = 4;
/** Depth at which it chooses. */
export const limitedDepth = (level: number): number => 1 + Math.floor(level);
/** The most one good move can be ahead of another and still count in full, in centipawns: about a pawn in Stockfish's own units. */
const PAWN_CP = 60;

/**
 * Stockfish's choice for limited strength (Skill::pick_best): every move gets a push that is larger the further it is
 * behind, plus some luck. `lean` adds to it, in centipawns. Lines are best first, values as the player sees them.
 */
export function pickLimited(found: readonly { uci: string; value: number }[], level: number, random: () => number, lean: (uci: string) => number = () => 0): string {
  const lines = found.filter((l, i) => i === 0 || !lesser(l.uci));
  const top = lines[0].value;
  const spread = Math.min(top - lines[lines.length - 1].value, PAWN_CP);
  const weakness = 120 - 2 * level;
  let best = lines[0].uci;
  let most = -Infinity;
  for (const { uci, value } of lines) {
    const push = (weakness * (top - value) + spread * Math.floor(random() * weakness)) / 128;
    const total = value + push + lean(uci);
    if (total >= most) [best, most] = [uci, total];
  }
  return best;
}

/** A pause before the computer moves, in ms: longer with more time on the clock, short in the opening. */
export function thinkTime(o: { remainingMs: number | null; incrementMs: number; ply: number; random: () => number }): number {
  const spread = 0.45 + o.random() * 1.1;
  if (o.remainingMs === null) return 450 + 500 * spread;
  const budget = o.remainingMs / 45 + o.incrementMs * 0.7;
  const early = o.ply < 10 ? 0.4 : 1;
  return Math.min(6000, Math.max(120, Math.min(o.remainingMs * 0.2, budget * spread * early)));
}

export const strengthName = (rating: number): string => (rating >= FULL_STRENGTH ? 'Full strength' : String(rating));

/** What the opponent is called in a saved game. */
export const rivalName = ({ rival, strength }: { rival: CoachId | null; strength: number }): string => (rival ? VOICES[rival].name : `Computer (${strengthName(strength)})`);

/** The coach who had this side in a game played here. */
export const rivalIn = (game: Pick<GameRecord, 'source' | 'userColor' | 'white' | 'black'>, color: ColorChar): CoachId | null =>
  (game.source === 'played' && game.userColor !== color ? COACH_ORDER.find((id) => VOICES[id].name === (color === 'w' ? game.white : game.black).name) : null) ?? null;
