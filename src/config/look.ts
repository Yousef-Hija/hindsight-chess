/** What the reader can choose about how the app looks, and the ready-made combinations. */
import { LABELS, LABEL_ORDER, type LabelId } from '@/config/labels';
import type { BoardThemeId } from '@/ui/board/themes';
import type { PieceSetId } from '@/ui/board/pieceArt';
import type { LabelStyle } from '@/ui/common/labelArt';

export type LabelColors = Record<LabelId, string>;
export type LabelPaletteId = 'standard' | 'clear' | 'soft';

export const LABEL_PALETTES: Record<LabelPaletteId, { label: string; hint: string; colors: LabelColors }> = {
  standard: { label: 'Standard', hint: 'Teal, blue and green to yellow, orange and red', colors: Object.fromEntries(LABEL_ORDER.map((id) => [id, LABELS[id].color])) as LabelColors },
  // Blues against yellow, orange and red. Any two stay apart for the three common kinds of colour blindness; tests/look.test.ts measures it.
  clear: {
    label: 'Colour-blind friendly', hint: 'Blues for good moves, yellow to red for errors',
    colors: {
      brilliant: '#56c7c3', great: '#6d9efa', tricky: '#a352fb', book: '#bfb088', best: '#3c57c6', excellent: '#3b88c3', good: '#a4d9fc', forced: '#999b9e',
      inaccuracy: '#f0cb45', mistake: '#df8512', miss: '#db3971', blunder: '#ab3708',
    },
  },
  soft: {
    label: 'Soft', hint: 'The same order in quieter tones',
    colors: {
      brilliant: '#5fb8a8', great: '#89a6c4', tricky: '#a292d8', book: '#c4a98a', best: '#8db06f', excellent: '#9dba82', good: '#adc299', forced: '#9ea59b',
      inaccuracy: '#ddc06a', mistake: '#dba87c', miss: '#d99a93', blunder: '#cf7467',
    },
  },
};

/** Colours for buttons, switches and marks. Any other colour works too. */
export const ACCENTS: [name: string, color: string][] = [
  ['Green', '#69a345'], ['Teal', '#2b9d8b'], ['Blue', '#3f86c9'], ['Purple', '#8b6bc4'], ['Pink', '#cc5b93'], ['Red', '#cc4b3f'], ['Orange', '#cf7a24'], ['Grey', '#7d7a75'],
];

export type BackdropId = 'plain' | 'squares' | 'wood' | 'cloth' | 'stone' | 'night' | 'warm';
export const BACKDROPS: Record<BackdropId, string> = { plain: 'Plain', squares: 'Chequered', wood: 'Wood', cloth: 'Felt', stone: 'Stone', night: 'Night', warm: 'Warm' };

export interface LookPreset {
  label: string;
  board: BoardThemeId;
  pieces: PieceSetId;
  labelStyle: LabelStyle;
  accent: string;
  backdrop: BackdropId;
}

const [GREEN, TEAL, BLUE, PURPLE, PINK, , ORANGE, GREY] = ACCENTS.map(([, color]) => color);

/** One tap sets all of these together. Dark or light, colours of labels and the rest stay as they are. */
export const LOOKS: LookPreset[] = [
  { label: 'Dark wood', board: 'wood', pieces: 'classic', labelStyle: 'round', accent: GREEN, backdrop: 'plain' },
  { label: 'Green', board: 'green', pieces: 'modern', labelStyle: 'round', accent: GREEN, backdrop: 'plain' },
  { label: 'Tournament', board: 'tournament', pieces: 'wood', labelStyle: 'round', accent: TEAL, backdrop: 'cloth' },
  { label: 'Walnut', board: 'walnut', pieces: 'wood', labelStyle: 'round', accent: ORANGE, backdrop: 'wood' },
  { label: 'Marble', board: 'marble', pieces: 'marble', labelStyle: 'round', accent: GREY, backdrop: 'stone' },
  { label: 'Ice', board: 'ice', pieces: 'ice', labelStyle: 'round', accent: BLUE, backdrop: 'night' },
  { label: 'Glass', board: 'glass', pieces: 'glass', labelStyle: 'square', accent: BLUE, backdrop: 'night' },
  { label: 'Metal', board: 'metal', pieces: 'metal', labelStyle: 'square', accent: GREY, backdrop: 'stone' },
  { label: 'Bubblegum', board: 'pink', pieces: 'candy', labelStyle: 'round', accent: PINK, backdrop: 'warm' },
  { label: 'Neon', board: 'midnight', pieces: 'neon', labelStyle: 'round', accent: PURPLE, backdrop: 'night' },
  { label: '8-bit', board: 'arcade', pieces: 'pixel', labelStyle: 'square', accent: PURPLE, backdrop: 'squares' },
  { label: 'Newspaper', board: 'newspaper', pieces: 'print', labelStyle: 'plain', accent: GREY, backdrop: 'plain' },
  { label: 'Hindsight', board: 'slate', pieces: 'club', labelStyle: 'tag', accent: BLUE, backdrop: 'plain' },
];
