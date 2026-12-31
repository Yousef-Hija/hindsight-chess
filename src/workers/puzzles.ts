/** The puzzle files of the site, read when they are needed. */
import { inflate } from '@/core/inflate';
import { PuzzleShelf, type PuzzleIndex } from '@/core/puzzles/shelf';
import { fetchFile } from '@/core/site';

async function get(file: string): Promise<Response> {
  let r: Response;
  try {
    r = await fetchFile(new URL(`puzzles/${file}`, document.baseURI));
  } catch {
    throw new Error('The puzzles could not be loaded. Check your connection');
  }
  if (!r.ok) throw new Error(`The puzzles could not be loaded (${r.status})`);
  return r;
}

export const shelf = new PuzzleShelf({
  index: async () => (await get('index.json')).json() as Promise<PuzzleIndex>,
  bytes: async (name) => inflate(new Uint8Array(await (await get(`${name}.bin`)).arrayBuffer())),
});
