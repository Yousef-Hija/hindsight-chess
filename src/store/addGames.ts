/** Games that were just read, on their way into the library. */
import { toRecord, type ParsedGame } from '@/core/pgn/parse';
import type { GameRecord, GameSource } from '@/core/types';
import { claimName, ownSide, sideUnknown } from './derived';
import { useLibrary } from './library';
import { navigate } from './route';
import { useSettings } from './settings';

export const toRecords = (games: ParsedGame[], source: GameSource): GameRecord[] => {
  const { usernames } = useSettings.getState();
  return games.filter((g) => g.moves.length).map((g) => toRecord(g, source, { usernames }));
};

/** Saves games found by username. `mine` tells whether that player is the reader. */
export async function addFound(name: string, games: GameRecord[], mine: boolean): Promise<void> {
  if (mine) {
    await claimName(name);
    return addAndOpen(games);
  }
  const { strangersUntil, set } = useSettings.getState();
  // The reader has just said that these are other people's games, so nothing needs to ask again. Older games may still need the question.
  if (!useLibrary.getState().games.some((g) => sideUnknown(g, strangersUntil))) set({ strangersUntil: Date.now() });
  return addAndOpen(games.map((g) => ({ ...g, userColor: ownSide(g) })));
}

/** Saves games and goes to the review for a single game, or the list for several. */
export async function addAndOpen(games: GameRecord[]): Promise<void> {
  const saved = await useLibrary.getState().add(games);
  navigate(saved.length === 1 ? { screen: 'review', id: saved[0].id } : { screen: 'games' });
}
