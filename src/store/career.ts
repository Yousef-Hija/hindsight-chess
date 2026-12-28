/** Every game of the reader that is known, whether it is in the library or only in the linked account. Read by the statistics and the plan. */
import { useEffect } from 'react';
import { create } from 'zustand';
import { breather } from '@/core/breathe';
import type { OpeningBook } from '@/core/openings/book';
import { briefOf, type Brief } from '@/core/stats/brief';
import type { GameRecord } from '@/core/types';
import { openingBook } from '@/workers/services';
import { useLibrary } from './library';
import { useProfile } from './profile';

interface CareerState {
  ready: boolean;
  /** Oldest first, each game once. */
  list: readonly Brief[];
}

export const useCareerStore = create<CareerState>(() => ({ ready: false, list: [] }));

/** Worked out once for each game. Changes to a game other than its side leave the list of moves as it is. */
const made = new WeakMap<GameRecord['moves'], { side: GameRecord['userColor']; book: OpeningBook | null; brief: Brief | null }>();

function briefIn(game: GameRecord, book: OpeningBook | null): Brief | null {
  const have = made.get(game.moves);
  if (have && have.side === game.userColor && have.book === book) return have.brief;
  const brief = briefOf(game, book);
  made.set(game.moves, { side: game.userColor, book, brief });
  return brief;
}

let turn = 0;
async function build(): Promise<void> {
  const mine = ++turn;
  const book = await openingBook().catch(() => null);
  const breathe = breather();
  const all = new Map<string, Brief>();
  for (const game of useLibrary.getState().games) {
    await breathe();
    if (mine !== turn) return;
    const brief = game.userColor && briefIn(game, book);
    if (brief) all.set(brief.id, brief);
  }
  // The site knows more about its own games: how they are rated, and its accuracies.
  for (const brief of useProfile.getState().briefs) all.set(brief.id, brief);
  if (mine === turn) useCareerStore.setState({ ready: true, list: [...all.values()].sort((a, b) => a.at - b.at) });
}

let watching = false;
/** Loads what is needed and follows its changes from then on. */
export async function followCareer(): Promise<void> {
  if (watching) return;
  watching = true;
  await Promise.all([useLibrary.getState().load(), useProfile.getState().load()]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Changes come in bursts: many months, many reviews.
  const soon = (): void => { clearTimeout(timer); timer = setTimeout(() => void build(), 60); };
  useLibrary.subscribe((s, old) => { if (s.games !== old.games) soon(); });
  useProfile.subscribe((s, old) => { if (s.briefs !== old.briefs) soon(); });
  await build();
}

export function useCareer(): CareerState {
  useEffect(() => void followCareer(), []);
  return useCareerStore();
}
