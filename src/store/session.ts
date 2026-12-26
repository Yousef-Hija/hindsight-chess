/** The game on the review board: where we are in it, and any side line being explored. */
import { create } from 'zustand';
import { playMove, playLabel, soundForSan } from '@/audio/sound';
import { gameFens, playUcis, type PlayedMove } from '@/core/chess/replay';
import type { LabelId } from '@/config/labels';
import { retryable, studentSide } from '@/core/review/view';
import type { GameReview } from '@/core/review/types';
import type { ColorChar, GameRecord } from '@/core/types';
import { navigate } from './route';

export type LineKind = 'explore' | 'line' | 'trap';

export interface Variation {
  kind: LineKind;
  title: string;
  /** Game position the line starts from. */
  basePly: number;
  baseFen: string;
  moves: PlayedMove[];
  /** How many of its moves are on the board. */
  at: number;
  /** Where "Return to game" goes: the move that was being looked at. */
  returnPly: number;
}

export type Mode = 'summary' | 'moves' | 'moments' | 'retry' | 'story';

export interface Tour {
  title: string;
  label?: LabelId;
  /** Plies to visit (position after the move). */
  plies: number[];
}

interface SessionState {
  game: GameRecord | null;
  fens: string[];
  review: GameReview | null;
  /** Half-moves played: 0 is the starting position. */
  ply: number;
  mode: Mode;
  orientation: ColorChar;
  variation: Variation | null;
  tour: Tour | null;
  /** The mistake being retried: whose, and which move. */
  retry: { color: ColorChar; index: number } | null;
  /** Whose lessons the story draws, when the reader picked a side. */
  storySide: ColorChar | null;
  autoplay: boolean;
  /** A move to show as soon as its game is open. */
  aim: { id: string; ply: number } | null;
  open: (game: GameRecord, review: GameReview | null) => void;
  close: () => void;
  setReview: (review: GameReview | null) => void;
  setMode: (mode: Mode) => void;
  /** Opens Retry at a move, or at the first mistake of the side the reader cares about. */
  startRetry: (index?: number, color?: ColorChar) => void;
  goto: (ply: number, silent?: boolean) => void;
  step: (delta: number) => void;
  /** Plays a move on the board: follows the game when it matches, otherwise starts or extends a side line. */
  play: (uci: string) => void;
  showLine: (kind: LineKind, title: string, basePly: number, ucis: string[], at?: number) => void;
  leaveVariation: () => void;
  flip: () => void;
  setTour: (tour: Tour | null) => void;
  /** Moves to the next or previous stop of the tour. */
  tourStep: (delta: 1 | -1) => void;
  setAutoplay: (on: boolean) => void;
}

function sound(san: string, state: SessionState, ply: number, silent?: boolean): void {
  if (silent) return;
  playMove(soundForSan(san));
  const label = state.review?.moves[ply - 1]?.label;
  if (label) playLabel(label);
}

export const useSession = create<SessionState>((set, get) => ({
  game: null,
  fens: [],
  review: null,
  ply: 0,
  mode: 'summary',
  orientation: 'w',
  variation: null,
  tour: null,
  retry: null,
  storySide: null,
  autoplay: false,
  aim: null,
  open: (game, review) => {
    const aim = get().aim;
    const ply = aim?.id === game.id ? aim.ply : null;
    set({
      game, review, fens: gameFens(game), ply: ply ?? 0, mode: ply === null ? 'summary' : 'moves', orientation: game.userColor ?? 'w', variation: null, tour: null, retry: null, storySide: null, autoplay: false,
    });
    // Used up, but not before this turn is over: the screen may close and open the game again while it mounts.
    if (aim) setTimeout(() => get().aim === aim && set({ aim: null }));
  },
  close: () => set({ game: null, review: null, fens: [], variation: null, tour: null, retry: null, autoplay: false, ply: 0 }),
  setReview: (review) => set({ review }),
  startRetry: (index, color) => {
    const { game, review } = get();
    if (!game || !review) return;
    const side = index !== undefined ? review.moves[index].color : (color ?? studentSide(game, review));
    const at = index ?? retryable(review, side)[0];
    set({ mode: 'retry', variation: null, autoplay: false, tour: null, orientation: side, retry: at === undefined ? null : { color: side, index: at }, ...(at === undefined ? {} : { ply: at }) });
  },
  setMode: (mode) => {
    if (mode === 'retry') return get().startRetry();
    const { review, ply } = get();
    set({ mode, variation: null, autoplay: false, tour: null, retry: null });
    if (mode === 'moments' && review?.moments.length) {
      const plies = review.moments.map((i) => i + 1);
      set({ tour: { title: 'Key moments', plies } });
      get().goto(plies.find((p) => p >= ply) ?? plies[0]);
    }
  },
  goto: (ply, silent) => {
    const s = get();
    const target = Math.max(0, Math.min(s.fens.length - 1, ply));
    if (target === s.ply && !s.variation) return;
    set({ ply: target, variation: null });
    if (target > 0 && s.game) sound(s.game.moves[target - 1].san, s, target, silent);
  },
  step: (delta) => {
    const s = get();
    if (s.variation) {
      const v = s.variation;
      const at = Math.max(0, Math.min(v.moves.length, v.at + delta));
      if (at === v.at) {
        if (delta < 0) set({ variation: null });
        return;
      }
      set({ variation: { ...v, at } });
      if (at > 0) playMove(soundForSan(v.moves[at - 1].san));
      return;
    }
    s.goto(s.ply + delta);
  },
  play: (uci) => {
    const s = get();
    const v = s.variation;
    if (v) {
      if (v.moves[v.at]?.uci === uci) return s.step(1);
      const fen = v.at ? v.moves[v.at - 1].fen : v.baseFen;
      const [move] = playUcis(fen, [uci]);
      if (!move) return;
      set({ autoplay: false, variation: { ...v, kind: 'explore', title: 'Your line', moves: [...v.moves.slice(0, v.at), move], at: v.at + 1 } });
      playMove(soundForSan(move.san));
      return;
    }
    if (s.game?.moves[s.ply]?.uci === uci) return s.goto(s.ply + 1);
    const [move] = playUcis(s.fens[s.ply], [uci]);
    if (!move) return;
    set({ autoplay: false, variation: { kind: 'explore', title: 'Your line', basePly: s.ply, baseFen: s.fens[s.ply], moves: [move], at: 1, returnPly: s.ply } });
    playMove(soundForSan(move.san));
  },
  showLine: (kind, title, basePly, ucis, at = 0) => {
    const s = get();
    const baseFen = s.fens[basePly];
    const moves = playUcis(baseFen, ucis);
    if (!moves.length) return;
    set({ ply: basePly, autoplay: false, variation: { kind, title, basePly, baseFen, moves, at: Math.min(at, moves.length), returnPly: s.variation?.returnPly ?? s.ply } });
  },
  leaveVariation: () => set((s) => ({ ply: s.variation?.returnPly ?? s.ply, variation: null, autoplay: false })),
  flip: () => set((s) => ({ orientation: s.orientation === 'w' ? 'b' : 'w' })),
  setTour: (tour) => set({ tour }),
  tourStep: (delta) => {
    const { tour, ply, goto } = get();
    const next = delta > 0 ? tour?.plies.find((p) => p > ply) : tour?.plies.findLast((p) => p < ply);
    if (next !== undefined) goto(next);
  },
  setAutoplay: (autoplay) => set({ autoplay }),
}));

/** Opens a game at one of its moves. */
export function openGameAt(id: string, ply: number): void {
  useSession.setState({ aim: { id, ply } });
  navigate({ screen: 'review', id });
}

/** What the board shows right now. */
export function boardView(s: Pick<SessionState, 'fens' | 'ply' | 'variation' | 'game'>): { fen: string; lastMove: { from: string; to: string } | null } {
  const v = s.variation;
  if (v) {
    const m = v.at ? v.moves[v.at - 1] : null;
    const before = v.basePly > 0 ? s.game?.moves[v.basePly - 1].uci : undefined;
    return {
      fen: m?.fen ?? v.baseFen,
      lastMove: m ? { from: m.from, to: m.to } : before ? { from: before.slice(0, 2), to: before.slice(2, 4) } : null,
    };
  }
  const uci = s.ply ? s.game?.moves[s.ply - 1].uci : undefined;
  return { fen: s.fens[s.ply], lastMove: uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null };
}
