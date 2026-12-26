import type { CSSProperties, ReactNode } from 'react';
import type { Score } from '@/core/review/types';
import type { ColorChar } from '@/core/types';
import { EvalBar } from '@/ui/charts/EvalBar';
import { LookButton } from '@/ui/look/LookButton';

interface Props {
  /** Player bars above and below the board. */
  top?: ReactNode;
  bottom?: ReactNode;
  board: ReactNode;
  orientation: ColorChar;
  /** Undefined hides the evaluation bar. Null shows it empty. */
  score?: Score | null;
  children: ReactNode;
}

/** A board sized to the window with a panel beside it, or below it on small screens. */
export function BoardLayout({ top, bottom, board, orientation, score, children }: Props) {
  // What stands above and below the board, less the evaluation bar beside it.
  const extra = (top ? 2.75 : 0) + (bottom ? 2.75 : 0) - (score !== undefined ? 2.06 : 0);
  return (
    <div className="mx-auto flex max-w-[1480px] flex-col gap-2 p-2 sm:p-3 wide:h-full wide:flex-row wide:justify-center roomy:gap-10 roomy:p-3.5 roomy:pr-4 short:p-2" style={{ '--extra': `${extra}rem` } as CSSProperties}>
      <div className="relative w-full shrink-0 narrow:mx-auto narrow:max-w-[min(100%,calc(100dvh-15rem))] max-sm:max-w-none short:w-[min(calc(var(--room)-1.1rem-var(--extra)),calc(100%-20rem))] roomy:w-[min(calc(var(--room)-2.1rem-var(--extra)),calc(100%-26rem))]">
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
      <section className="panel thin-scroll flex min-h-0 flex-col wide:flex-1 short:block short:overflow-y-auto roomy:max-w-[30rem] roomy:min-w-[24rem] roomy:overflow-hidden">{children}</section>
    </div>
  );
}
