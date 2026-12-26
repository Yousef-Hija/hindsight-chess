import type { Theme } from './ideas';

/** Names for what an error comes down to, used by training and the dashboard. */
export const THEME_NAMES: Record<Theme, string> = {
  hanging: 'Hanging piece', fork: 'Fork', pin: 'Pin', skewer: 'Skewer', discovered: 'Discovered attack', backRank: 'Back rank',
  trapped: 'Trapped piece', overloaded: 'Overloaded defender', removedGuard: 'Removed defender', missedMate: 'Checkmate', allowedMate: 'Checkmate',
  kingSafety: 'King safety', pawnStructure: 'Pawn structure', quiet: 'Better plan',
};

/** Some themes are one subject to a reader: finding a mate and seeing one coming. */
export const sameTheme = (a: Theme, b: Theme): boolean => THEME_NAMES[a] === THEME_NAMES[b];

/** Patterns that count as tactics. The rest are judgement. */
export const TACTICS: readonly Theme[] = ['missedMate', 'hanging', 'fork', 'pin', 'skewer', 'discovered', 'backRank', 'trapped', 'overloaded', 'removedGuard'];
