/** Brings what is in memory up to date after another device or another tab has changed the storage. */
import { getDb, type StoreName } from '@/db/db';

/**
 * The list with these entries as they are stored now, at its end. What changes in memory while they are read stays, because
 * it is about to be stored itself.
 */
export async function reread<T>(store: StoreName, keys: readonly string[], list: () => readonly T[], keyOf: (x: T) => string): Promise<T[]> {
  const asked = [...new Set(keys)];
  const wanted = new Set(asked);
  const here = (): Map<string, T> => new Map(list().flatMap((x) => (wanted.has(keyOf(x)) ? [[keyOf(x), x] as const] : [])));
  const before = here();
  const found = await (await getDb()).getMany<T>(store, asked);
  const after = here();
  const fresh = asked.map((k, i) => (after.get(k) === before.get(k) ? found[i] : after.get(k))).filter((x) => x !== undefined);
  return [...list().filter((x) => !wanted.has(keyOf(x))), ...fresh];
}
