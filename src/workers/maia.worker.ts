/** Runs Maia off the main thread. Weights load on first use. */
import { inflate } from '@/core/inflate';
import { decodePolicy, encodePlanes } from '@/core/maia/encode';
import { MaiaNetwork } from '@/core/maia/network';
import { fetchFile } from '@/core/site';

interface Request {
  id: number;
  base: string;
  level: number;
  fens: string[];
}

const nets = new Map<number, Promise<MaiaNetwork>>();

async function load(base: string, level: number): Promise<MaiaNetwork> {
  const res = await fetchFile(`${base}maia-${level}.pb.gz`);
  if (!res.ok) throw new Error(`Maia weights: HTTP ${res.status}`);
  return MaiaNetwork.fromBytes(await inflate(new Uint8Array(await res.arrayBuffer())));
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, base, level, fens } = e.data;
  try {
    let net = nets.get(level);
    if (!net) {
      net = load(base, level);
      nets.set(level, net);
      net.catch(() => nets.delete(level));
    }
    const moves = decodePolicy((await net).run(encodePlanes(fens)), fens[fens.length - 1]);
    self.postMessage({ id, moves });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : 'Maia failed' });
  }
};
