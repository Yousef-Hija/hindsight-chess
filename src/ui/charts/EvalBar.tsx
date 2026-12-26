import { formatScore, scoreValue } from '@/core/engine/uci';
import { expectedPoints } from '@/core/review/expected';
import type { Score } from '@/core/review/types';
import type { ColorChar } from '@/core/types';

/** Share of the bar held by White. A sliver always stays visible, so a lost side never looks absent. */
const share = (score: Score | null): number => {
  if (!score) return 0.5;
  const e = expectedPoints(score, 'w');
  return score.final !== undefined ? e : Math.min(0.97, Math.max(0.03, e));
};

/** Short text for the bar: "2.4", "M3", "1-0". The sign is shown by which end it sits at. */
export const barText = (s: Score): string => {
  if (s.cp === undefined) return formatScore(s).replace('-M', 'M');
  const v = Math.abs(s.cp) / 100;
  return v.toFixed(v >= 10 ? 0 : 1);
};

/** How the game stands, as a two-tone bar. White's share sits on White's side of the board. */
export function EvalBar({ score, orientation, axis = 'y', className = '' }: { score: Score | null; orientation: ColorChar; axis?: 'x' | 'y'; className?: string }) {
  const white = share(score);
  const whiteAhead = score ? scoreValue(score, 'w') >= 0 : true;
  const whiteFirst = axis === 'x' ? orientation === 'w' : orientation === 'b';
  const transform = axis === 'y' ? `scaleY(${white})` : `scaleX(${white})`;
  const origin = axis === 'y' ? (whiteFirst ? 'top' : 'bottom') : whiteFirst ? 'left' : 'right';
  const textAtStart = whiteAhead === whiteFirst;
  return (
    <div role="meter" aria-label="Evaluation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(white * 100)} aria-valuetext={score ? formatScore(score) : 'Not evaluated yet'}
      className={`relative overflow-hidden rounded-[4px] bg-[var(--black-side)] ${axis === 'y' ? 'h-full w-7' : 'h-5 w-full'} ${className}`}>
      <div className="absolute inset-0 bg-[var(--white-side)] transition-transform duration-300 ease-out" style={{ transform, transformOrigin: origin }} />
      <div className={`absolute bg-faint/70 ${axis === 'y' ? 'inset-x-0 top-1/2 h-px' : 'inset-y-0 left-1/2 w-px'}`} />
      {score && (
        <span className={`num absolute text-[0.68rem] font-bold ${whiteAhead ? 'text-[#26221f]' : 'text-[#f6f3ec]'} ${axis === 'y' ? `inset-x-0 text-center ${textAtStart ? 'top-1' : 'bottom-1'}` : `top-1/2 -translate-y-1/2 ${textAtStart ? 'left-1.5' : 'right-1.5'}`}`}>
          {barText(score)}
        </span>
      )}
    </div>
  );
}
