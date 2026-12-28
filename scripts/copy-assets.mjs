// Copies the Stockfish builds, and a script of the natural voices' runtime, out of node_modules into public/engine.
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules');
const to = join(root, 'public/engine');
mkdirSync(to, { recursive: true });

const files = [
  ['stockfish/bin/stockfish-19-lite.js', 'stockfish-19-lite.js'],
  ['stockfish/bin/stockfish-19-lite.wasm', 'stockfish-19-lite.wasm'],
  ['stockfish/bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['stockfish/bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['stockfish/Copying.txt', 'COPYING.txt'],
  ['onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.mjs'],
];
for (const [src, dst] of files) {
  const a = join(from, src);
  const b = join(to, dst);
  if (!existsSync(a)) throw new Error(`Missing ${a}. Run npm install first.`);
  if (existsSync(b) && statSync(b).size === statSync(a).size) continue;
  copyFileSync(a, b);
  console.log('copied', dst);
}

writeFileSync(join(to, 'ORT-LICENSE.txt'), `ort-wasm-simd-threaded.mjs is part of ONNX Runtime Web (https://github.com/microsoft/onnxruntime).

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`);
