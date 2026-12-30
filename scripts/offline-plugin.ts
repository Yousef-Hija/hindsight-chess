/** Writes dist/sw.js once a build is complete: the service worker with the list of files it looks after. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** Not part of the app itself. The natural voices and the clips of the voiced coaches have stores of their own, which outlive a new version of the app. */
const SKIP = /^(sw\.js|_headers|voices\/.*|coaches\/[^/]+\/.*|.*\.(txt|map))$/;
/** Fetched when first needed: large files, surfaces of boards, and letters most readers never see. */
const LATER = /^(engine|maia|boards|puzzles|problems|samples)\/|-(ext|extra|vietnamese|cyrillic)-/;

export function offline(): Plugin {
  let out = '';
  return {
    name: 'hindsight-offline',
    apply: 'build',
    configResolved(config) {
      out = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => relative(out, join(f.parentPath, f.name)).split(sep).join('/'))
        .filter((f) => !SKIP.test(f))
        .sort();
      const hashes = Object.fromEntries(files.map((f) => [f, createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 12)]));
      const source = readFileSync(new URL('../src/offline/sw.js', import.meta.url), 'utf8');
      writeFileSync(join(out, 'sw.js'), source.replace('__FILES__', () => JSON.stringify(hashes)).replace('__SHELL__', () => JSON.stringify(files.filter((f) => !LATER.test(f)))));
    },
  };
}
