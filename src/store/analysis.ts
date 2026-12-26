import { create } from 'zustand';
import { playMove, soundForSan } from '@/audio/sound';
import { START_FEN } from '@/core/chess/position';
import { addMoves, childrenOf, newTree, promoteNode, removeNode, ROOT, type MoveTree } from '@/core/chess/tree';
import type { ColorChar } from '@/core/types';
import { navigate } from './route';

interface AnalysisState {
  tree: MoveTree;
  at: number;
  orientation: ColorChar;
  engine: boolean;
  lines: number;
  load: (fen: string, orientation?: ColorChar, ucis?: string[]) => void;
  /** Plays moves from the current position, reusing moves already in the tree. */
  play: (ucis: string[]) => void;
  goto: (id: number) => void;
  back: () => void;
  forward: () => void;
  start: () => void;
  end: () => void;
  promote: (id: number) => void;
  remove: (id: number) => void;
  flip: () => void;
  setEngine: (on: boolean) => void;
  setLines: (n: number) => void;
}

export const useAnalysis = create<AnalysisState>((set, get) => ({
  tree: newTree(START_FEN),
  at: ROOT,
  orientation: 'w',
  engine: true,
  lines: 3,
  load: (fen, orientation, ucis = []) => {
    const { tree } = addMoves(newTree(fen), ROOT, ucis);
    set((s) => ({ tree, at: ROOT, orientation: orientation ?? s.orientation }));
  },
  play: (ucis) => {
    const s = get();
    const { tree, id } = addMoves(s.tree, s.at, ucis);
    if (id === s.at) return;
    set({ tree, at: id });
    playMove(soundForSan(tree.nodes[id].san));
  },
  goto: (id) => set({ at: id }),
  back: () => set((s) => ({ at: s.at === ROOT ? ROOT : s.tree.nodes[s.at].parent })),
  forward: () => {
    const s = get();
    const next = childrenOf(s.tree, s.at)[0];
    if (next === undefined) return;
    set({ at: next });
    playMove(soundForSan(s.tree.nodes[next].san));
  },
  start: () => set({ at: ROOT }),
  end: () =>
    set((s) => {
      let at = s.at;
      for (let next = childrenOf(s.tree, at)[0]; next !== undefined; next = childrenOf(s.tree, at)[0]) at = next;
      return { at };
    }),
  promote: (id) => set((s) => ({ tree: promoteNode(s.tree, id) })),
  remove: (id) => set((s) => ({ at: s.tree.nodes[id].parent, tree: removeNode(s.tree, id) })),
  flip: () => set((s) => ({ orientation: s.orientation === 'w' ? 'b' : 'w' })),
  setEngine: (engine) => set({ engine }),
  setLines: (lines) => set({ lines }),
}));

/** Opens the analysis board on a position, optionally with a line already entered. */
export function openAnalysis(fen: string, orientation?: ColorChar, ucis?: string[]): void {
  useAnalysis.getState().load(fen, orientation ?? (fen.split(' ')[1] as ColorChar), ucis);
  navigate({ screen: 'analysis' });
}
