import { SILHOUETTES } from '@/ui/board/pieces/silhouettes';

/** A pawn on a coloured tile: how players without a picture are shown. */
export const Portrait = ({ colors: [ground, pawn], size = 44, name, className = '' }: { colors: readonly [string, string]; size?: number; name?: string; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 rounded-lg ${className}`} role={name ? 'img' : undefined} aria-label={name} aria-hidden={name ? undefined : true}>
    <rect width="100" height="100" fill={ground} />
    <path d={SILHOUETTES.p} fill={pawn} transform="translate(5 12) scale(.9)" />
  </svg>
);
