// Copies the Stockfish builds out of node_modules into public/engine.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/stockfish');
const to = join(root, 'public/engine');
mkdirSync(to, { recursive: true });

const files = [
  ['bin/stockfish-19-lite.js', 'stockfish-19-lite.js'],
  ['bin/stockfish-19-lite.wasm', 'stockfish-19-lite.wasm'],
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'COPYING.txt'],
];
for (const [src, dst] of files) {
  const a = join(from, src);
  const b = join(to, dst);
  if (!existsSync(a)) throw new Error(`Missing ${a}. Run npm install first.`);
  if (existsSync(b) && statSync(b).size === statSync(a).size) continue;
  copyFileSync(a, b);
  console.log('copied', dst);
}
