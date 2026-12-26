/** The app's data files, read from disk. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodePolicy, encodePlanes, type MoveProbability } from '@/core/maia/encode';
import { MaiaNetwork } from '@/core/maia/network';
import { nearestLevel, type MaiaPredictor } from '@/core/maia/predictor';
import { OpeningBook, type BookData } from '@/core/openings/book';

const file = (path: string): URL => new URL(`../../public/${path}`, import.meta.url);

export const nodeBook = (): OpeningBook => new OpeningBook(JSON.parse(readFileSync(file('data/openings.json'), 'utf8')) as BookData);

export class NodeMaia implements MaiaPredictor {
  private readonly nets = new Map<number, MaiaNetwork>();
  async predict(fens: readonly string[], rating: number): Promise<MoveProbability[]> {
    const level = nearestLevel(rating);
    let net = this.nets.get(level);
    if (!net) this.nets.set(level, (net = MaiaNetwork.fromBytes(gunzipSync(readFileSync(file(`maia/maia-${level}.pb.gz`))))));
    return decodePolicy(net.run(encodePlanes(fens)), fens[fens.length - 1]);
  }
}
