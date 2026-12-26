import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { childrenOf, fenAt, type MoveTree } from '@/core/chess/tree';
import { moveNumber } from '@/core/chess/replay';
import { San } from './San';

interface Props {
  tree: MoveTree;
  at: number;
  onPick: (id: number) => void;
}

/** The analysis tree as running text, with variations indented under the move they replace. */
export function TreeView({ tree, at, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current]');
    const b = box.current;
    if (!el || !b) return;
    const top = el.offsetTop - b.offsetTop;
    if (top < b.scrollTop + 20 || top > b.scrollTop + b.clientHeight - 50) b.scrollTop = top - b.clientHeight / 2;
  }, [at, tree]);

  const move = (id: number, numbered: boolean): ReactNode => {
    const before = fenAt(tree, tree.nodes[id].parent);
    return (
      <button key={id} type="button" aria-current={id === at ? 'step' : undefined} onClick={() => onPick(id)}
        className="inline-flex items-center rounded px-1 py-0.5 font-semibold hover:bg-raised aria-[current=step]:bg-ink aria-[current=step]:text-panel">
        {(numbered || before.split(' ')[1] === 'w') && <span className="num mr-1 text-sm font-normal opacity-60">{moveNumber(before)}</span>}
        <San san={tree.nodes[id].san} />
      </button>
    );
  };

  /** A run of moves starting at `first`, following main continuations. */
  const line = (first: number): ReactNode[] => {
    const out: ReactNode[] = [];
    let id: number | undefined = first;
    let numbered = true;
    while (id !== undefined) {
      out.push(move(id, numbered));
      numbered = false;
      const siblings = childrenOf(tree, tree.nodes[id].parent);
      if (siblings[0] === id && siblings.length > 1) {
        out.push(
          <div key={`v${id}`} className="my-0.5 border-l-2 border-line pl-2 text-[0.94em] text-muted">
            {siblings.slice(1).map((s) => <div key={s}>{line(s)}</div>)}
          </div>,
        );
        numbered = true;
      }
      id = tree.nodes[id].children[0];
    }
    return out;
  };

  return (
    <div ref={box} className="thin-scroll relative h-full overflow-y-auto p-3 text-[0.97rem] leading-relaxed" aria-label="Moves">
      {tree.rootChildren.length ? <Fragment>{line(tree.rootChildren[0])}</Fragment> : <p className="text-muted">Play moves on the board to build a line. Going back and playing something else adds a variation.</p>}
    </div>
  );
}
