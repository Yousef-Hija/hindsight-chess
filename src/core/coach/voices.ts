/** The coaches: who they are, how each one talks and plays. What they talk about in a review comes from comment.ts. */
import type { LabelId } from '@/config/labels';
import type { Cast } from '../speech/pack';
import { bravo } from './cast/bravo';
import { dash } from './cast/dash';
import { ember } from './cast/ember';
import { ledger } from './cast/ledger';
import { marlow } from './cast/marlow';
import { nickel } from './cast/nickel';
import { pip } from './cast/pip';
import { rufus } from './cast/rufus';
import { sable } from './cast/sable';
import { velvet } from './cast/velvet';
import type { Theme } from './ideas';

export type CoachId = 'marlow' | 'velvet' | 'rufus' | 'dash' | 'bravo' | 'ember' | 'nickel' | 'sable' | 'pip' | 'ledger';

/** Moments a coach has words for: every label, and the same from the other side of the board. */
export type Mood = LabelId | 'theirError' | 'theirBest' | 'rushed' | 'pressure';

/** Moments in a game against a coach, seen from the coach's chair. "They" is the person at the other side. */
export type TableMoment =
  | 'start' | 'theyBlunder' | 'theyShine' | 'iTake' | 'theyTake' | 'iCheck' | 'theyCheck' | 'ahead' | 'behind' | 'quiet' | 'slow'
  | 'takeback' | 'drawNo' | 'drawYes' | 'won' | 'lost' | 'drew';

/** What a coach likes on the board, from -1 (avoids it) to 1. */
export interface Taste {
  /** Captures and checks, and moves toward the enemy king. */
  attack: number;
  /** Trading pieces off. */
  trade: number;
  /** Pawn moves. */
  pawns: number;
}

export interface Voice {
  id: CoachId;
  name: string;
  role: string;
  /** Shown when choosing a coach. */
  blurb: string;
  /** How they introduce themselves. The samples in public/samples say this. */
  intro: string;
  /** Says only what matters: no opinions, numbers instead. */
  terse?: true;
  /** First words. Not every move gets them. */
  open: Partial<Record<Mood, readonly string[]>>;
  /** Share of moves with an opening remark: errors and special moves, and ordinary good moves. */
  openRate: { special: number; plain: number };
  /** Last words: a lesson or a remark, by what the error came down to. */
  close: Partial<Record<Theme | 'develop' | 'castle' | 'error' | 'rushed' | 'pressure' | 'good', readonly string[]>>;
  closeRate: number;
  /** For moves with nothing special about them. */
  filler: Record<'best' | 'excellent' | 'good' | 'error', readonly string[]>;
  /** Introduces the better move. {move} is replaced. */
  better: readonly string[];
  /** Before the first move. {moments} is a phrase like "eight key moments". */
  hello: readonly string[];
  /** How the story of the game begins, by the reader's result, and how it leads into the three things to work on. */
  story: { won: string; lost: string; drew: string; neutral: string; work: string };
  /** Remarks while playing against the reader. */
  table: Record<TableMoment, readonly string[]>;
  /** Strength as an opponent, and what they go for. */
  rating: number;
  plays: string;
  taste: Taste;
  /** Who reads the words aloud: a voice of each natural pack, and pace, pitch and names to look for among the device's own. */
  speech: { studio: Cast; light: Cast; device: { rate: number; pitch: number; prefer: readonly string[] } };
}

export const VOICES: Record<CoachId, Voice> = { marlow, velvet, rufus, dash, bravo, ember, nickel, sable, pip, ledger };

export const COACH_ORDER = Object.keys(VOICES) as readonly CoachId[];
