import { playUcis, type PlayedMove } from './replay';

/** A move in the analysis tree. The first child continues the main line, the rest are variations. */
export interface TreeNode extends PlayedMove {
  id: number;
  parent: number;
  children: number[];
}

export interface MoveTree {
  rootFen: string;
  rootChildren: number[];
  nodes: Record<number, TreeNode>;
  nextId: number;
}

/** The position before any move. */
export const ROOT = 0;

export const newTree = (fen: string): MoveTree => ({ rootFen: fen, rootChildren: [], nodes: {}, nextId: 1 });
export const fenAt = (t: MoveTree, id: number): string => (id === ROOT ? t.rootFen : t.nodes[id].fen);
export const childrenOf = (t: MoveTree, id: number): number[] => (id === ROOT ? t.rootChildren : (t.nodes[id]?.children ?? []));

const withChildren = (t: MoveTree, id: number, children: number[]): MoveTree =>
  id === ROOT ? { ...t, rootChildren: children } : { ...t, nodes: { ...t.nodes, [id]: { ...t.nodes[id], children } } };

/** Adds moves after `at`, following ones already there. Returns the tree and the last node reached. */
export function addMoves(tree: MoveTree, at: number, ucis: readonly string[]): { tree: MoveTree; id: number } {
  let t = tree;
  let id = at;
  for (const move of playUcis(fenAt(t, at), ucis)) {
    const existing = childrenOf(t, id).find((c) => t.nodes[c].uci === move.uci);
    if (existing !== undefined) {
      id = existing;
      continue;
    }
    const next = t.nextId;
    t = withChildren(t, id, [...childrenOf(t, id), next]);
    t = { ...t, nextId: next + 1, nodes: { ...t.nodes, [next]: { ...move, id: next, parent: id, children: [] } } };
    id = next;
  }
  return { tree: t, id };
}

/** Removes a move and everything after it. */
export function removeNode(t: MoveTree, id: number): MoveTree {
  const node = t.nodes[id];
  if (!node) return t;
  const nodes = { ...t.nodes };
  const drop = (n: number): void => {
    nodes[n].children.forEach(drop);
    delete nodes[n];
  };
  drop(id);
  const next = { ...t, nodes };
  return withChildren(next, node.parent, childrenOf(next, node.parent).filter((c) => c !== id));
}

/** Makes the line through `id` the main line. */
export function promoteNode(t: MoveTree, id: number): MoveTree {
  let tree = t;
  for (let n = id; n !== ROOT; n = tree.nodes[n].parent) {
    const parent = tree.nodes[n].parent;
    tree = withChildren(tree, parent, [n, ...childrenOf(tree, parent).filter((c) => c !== n)]);
  }
  return tree;
}

/** Moves from the start to `id`. */
export function pathTo(t: MoveTree, id: number): TreeNode[] {
  const out: TreeNode[] = [];
  for (let n = id; n !== ROOT; n = t.nodes[n].parent) out.unshift(t.nodes[n]);
  return out;
}

/** True when every move up to `id` is a first child. */
export const onMainLine = (t: MoveTree, id: number): boolean => pathTo(t, id).every((n) => childrenOf(t, n.parent)[0] === n.id);
