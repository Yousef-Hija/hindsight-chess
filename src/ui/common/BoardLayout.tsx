import { createContext, useContext, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Score } from '@/core/review/types';
import type { ColorChar } from '@/core/types';
import { EvalBar } from '@/ui/charts/EvalBar';
import { LookButton } from '@/ui/look/LookButton';
import { useBoardInView, useUpright } from './useUpright';

/** The place for the coach's words at the bottom of the window. Undefined where they stay in the panel, null until it is there. */
const Place = createContext<HTMLElement | null | undefined>(undefined);

/** Whether the coach's words stand at the bottom of the window. */
export const useDocked = (): boolean => useContext(Place) !== undefined;

/** The coach's words. On a phone held upright they stay in view at the bottom of the window, above the buttons. */
export function Words({ children }: { children: ReactNode }): ReactNode {
  const place = useContext(Place);
  return place === undefined ? children : place && createPortal(children, place);
}

interface Props {
  /** Player bars above and below the board. */
  top?: ReactNode;
  bottom?: ReactNode;
  /** Null for a page without a board. */
  board: ReactNode;
  orientation: ColorChar;
  /** Undefined hides the evaluation bar. Null shows it empty. */
  score?: Score | null;
  /** The top of the panel. On a phone held upright it is above the board. */
  head?: ReactNode;
  /** For phones held upright: buttons that stay in view at the bottom of the window, below the coach's words, and a bar above both. */
  dock?: { bar?: ReactNode; buttons: ReactNode };
  /** What the page is about. When that changes, a phone held upright shows it from its beginning, or from the board on. */
  view?: string;
  /** What is on the board. Whoever changes it from the panel below gets the board back into view. */
  shows?: string;
  children: ReactNode;
}

/** A board sized to the window with a panel beside it, or below it on small screens. */
export function BoardLayout({ top, bottom, board, orientation, score, head, dock, view, shows, children }: Props) {
  const upright = useUpright();
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const inView = useBoardInView({ page, stage, foot }, view, shows);
  // What stands above and below the board, less the evaluation bar beside it.
  const extra = (top ? 2.75 : 0) + (bottom ? 2.75 : 0) - (score !== undefined ? 2.06 : 0);
  return (
    <div ref={page} className="mx-auto flex max-w-[1480px] flex-col gap-2 p-2 sm:p-3 wide:h-full wide:flex-row wide:justify-center roomy:gap-10 roomy:p-3.5 roomy:pr-4 short:p-2" style={{ '--extra': `${extra}rem` } as CSSProperties}>
      {upright && head && <div className="panel shrink-0 overflow-hidden">{head}</div>}
      {board && (
        <div ref={stage} className="relative w-full shrink-0 narrow:mx-auto narrow:max-w-[min(100%,calc(100dvh-15rem))] max-sm:max-w-none short:w-[min(calc(var(--room)-1.1rem-var(--extra)),calc(100%-20rem))] roomy:w-[min(calc(var(--room)-2.1rem-var(--extra)),calc(100%-26rem))]">
          {top}
          <LookButton size={19} className="absolute top-0.5 left-full hidden roomy:inline-flex" />
          <div className="flex flex-col gap-1.5 wide:flex-row wide:gap-2">
            {score !== undefined && (
              <>
                <EvalBar score={score} orientation={orientation} axis="x" className="wide:hidden" />
                <div className="hidden wide:block"><EvalBar score={score} orientation={orientation} /></div>
              </>
            )}
            <div className="flex-1">{board}</div>
          </div>
          {bottom}
        </div>
      )}
      <section {...inView} className="panel thin-scroll flex min-h-0 flex-col wide:flex-1 short:block short:scroll-pb-20 short:overflow-y-auto roomy:max-w-[30rem] roomy:min-w-[24rem] roomy:overflow-hidden">
        {!upright && head}
        <Place value={upright && dock ? place : undefined}>{children}</Place>
      </section>
      {upright && dock && (
        <div ref={foot} className="dock sticky bottom-0 z-10 -mx-2 -mb-2 overflow-hidden rounded-t-xl bg-panel shadow-[0_-4px_18px_rgb(0_0_0/0.28)] sm:-mx-3 sm:-mb-3">
          {dock.bar}
          <div ref={setPlace} className="thin-scroll max-h-[45dvh] overflow-y-auto px-3 pt-2.5 empty:hidden" />
          {dock.buttons}
        </div>
      )}
    </div>
  );
}
