import { eloRange, levelOf, LEVELS, levelStep, rangeText } from '@/core/puzzles/level';

/** Six bars, filled up to the level. */
export function LevelBars({ rating, size = 18, className = '' }: { rating: number; size?: number; className?: string }) {
  const step = levelStep(rating);
  return (
    <svg width={size * 1.25} height={size} viewBox="0 0 25 20" className={`shrink-0 ${className}`} aria-hidden="true">
      {LEVELS.map((l, i) => <rect key={l.id} x={i * 4.25} y={14.5 - i * 2.5} width="3.1" height={5.5 + i * 2.5} rx="1" fill={i < step ? `var(--level-${step})` : 'var(--button)'} />)}
    </svg>
  );
}

/** How hard a puzzle is: a word, and the range of Elo points it belongs to. */
export const LevelTag = ({ rating, spread, estimate, className = '' }: { rating: number; spread: number; estimate?: boolean; className?: string }) => (
  <span className={`inline-flex items-center gap-1.5 text-[0.86rem] leading-tight whitespace-nowrap ${className}`}>
    <LevelBars rating={rating} size={16} />
    <span className="font-bold">{levelOf(rating).name}</span>
    <span className="num text-muted">{rangeText(eloRange(rating, spread))} Elo{estimate && ' (estimate)'}</span>
  </span>
);
