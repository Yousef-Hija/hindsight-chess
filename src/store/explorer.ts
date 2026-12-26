import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { playUcis, type PlayedMove } from '@/core/chess/replay';
import type { ColorChar, SpeedClass } from '@/core/types';

interface ExplorerState {
  /** Moves from the starting position. */
  line: PlayedMove[];
  /** How many of them are on the board. */
  at: number;
  color: ColorChar | 'any';
  speed: SpeedClass | 'any';
  orientation: ColorChar;
  engine: boolean;
  play: (uci: string) => void;
  goto: (at: number) => void;
  /** Opens the explorer on a line, from one side of the board. */
  open: (ucis: string[], color?: ColorChar | 'any') => void;
  setColor: (color: ColorChar | 'any') => void;
  setSpeed: (speed: SpeedClass | 'any') => void;
  flip: () => void;
  setEngine: (on: boolean) => void;
}

const facing = (color: ColorChar | 'any', now: ColorChar): ColorChar => (color === 'any' ? now : color);

export const useExplorer = create<ExplorerState>((set, get) => ({
  line: [],
  at: 0,
  color: 'any',
  speed: 'any',
  orientation: 'w',
  engine: false,
  play: (uci) => {
    const { line, at } = get();
    if (line[at]?.uci === uci) return get().goto(at + 1);
    const [move] = playUcis(at ? line[at - 1].fen : START_FEN, [uci]);
    if (!move) return;
    set({ line: [...line.slice(0, at), move], at: at + 1 });
    playMove(soundForSan(move.san));
  },
  goto: (to) => {
    const { line, at } = get();
    const next = Math.max(0, Math.min(line.length, to));
    if (next === at) return;
    set({ at: next });
    if (next > at) playMove(soundForSan(line[next - 1].san));
  },
  open: (ucis, color) =>
    set((s) => {
      const line = playUcis(START_FEN, ucis);
      const side = color ?? s.color;
      return { line, at: line.length, color: side, orientation: facing(side, s.orientation) };
    }),
  setColor: (color) => set((s) => ({ color, orientation: facing(color, s.orientation) })),
  setSpeed: (speed) => set({ speed }),
  flip: () => set((s) => ({ orientation: s.orientation === 'w' ? 'b' : 'w' })),
  setEngine: (engine) => set({ engine }),
}));

export const explorerFen = (s: Pick<ExplorerState, 'line' | 'at'>): string => (s.at ? s.line[s.at - 1].fen : START_FEN);
