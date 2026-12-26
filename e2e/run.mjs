// Runs every e2e file (or the ones named on the command line) against the built app, or against the server that BASE names.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

if (!process.env.BASE) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  if (!existsSync(`${root}dist/index.html`)) {
    console.error('There is no build to test yet: run "npm run build" first.');
    process.exit(1);
  }
  const server = await preview({ root, logLevel: 'warn', preview: { port: 4180 } });
  process.env.BASE = server.resolvedUrls.local[0];
}
const { SHOTS } = await import('./lib.mjs');

mkdirSync(SHOTS, { recursive: true });
const wanted = process.argv.slice(2);
const files = readdirSync(new URL('.', import.meta.url)).filter((f) => /^\d\d-.*\.mjs$/.test(f) && (!wanted.length || wanted.some((w) => f.startsWith(w)))).sort();
const total = files.length;
const failed = [];

async function run(file) {
  const t = Date.now();
  try {
    await (await import(`./${file}`)).default();
    console.log(`PASS ${file} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failed.push(file);
    console.log(`FAIL ${file}: ${e.message}`);
  }
}

// Each file drives browsers with an engine inside, so only a few run at a time.
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, async () => {
  for (let file; (file = files.shift()); ) await run(file);
}));
console.log(failed.length ? `${failed.length} of ${total} failed: ${failed.sort().join(', ')}` : `All ${total} passed`);
process.exit(failed.length ? 1 : 0);
