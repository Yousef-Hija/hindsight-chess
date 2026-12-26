// The built app on a plain web server: threads without special headers, no network at all, and an update. Needs `npm run build`.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { check, launch } from './lib.mjs';

const DIST = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const PGN = '[White "Ann"]\n[Black "Ben"]\n[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';

export default async function () {
  if (!existsSync(join(DIST, 'sw.js'))) return console.log('  skipped: run "npm run build" first');
  const page0 = readFileSync(join(DIST, 'index.html'), 'utf8');
  const page1 = page0.replace('<title>', '<meta name="version" content="next" /><title>');
  const hashOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
  /** What the host has of the next version. */
  const next = { worker: false, page: false };
  const asked = [];
  const serve = (req, res) => {
    // As a project page would be: below the root of the host, and without any extra headers.
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(path.replace(/^\/chess\//, '')).replace(/^(\.\.[/\\])+/, '') || 'index.html';
    asked.push(file);
    try {
      const name = file === '.' || file === '/' ? 'index.html' : file;
      let body = readFileSync(join(DIST, name));
      if (name === 'sw.js' && next.worker) body = body.toString().replace(hashOf(page0), hashOf(page1));
      if (name === 'index.html' && next.page) body = page1;
      res.writeHead(200, { 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  };
  let server = createServer(serve);
  await new Promise((r) => server.listen(0, r));
  const { port } = server.address();
  const url = `http://localhost:${port}/chess/`;
  const { browser, context, page, errors } = await launch({ settings: { animation: 'off', preset: 'fast', usernames: ['Ann'], autoReview: true } });
  const stop = async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  try {
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    check(!(await page.evaluate(() => crossOriginIsolated)), 'the first visit runs without threads');
    await page.reload();
    check(await page.evaluate(() => crossOriginIsolated), 'from the second visit on, threads work on a host without special headers');
    await page.goto(`${url}#import`);
    await page.getByRole('tab', { name: 'Paste PGN or FEN' }).click();
    await page.locator('#paste').fill(PGN);
    await page.getByRole('button', { name: 'Review this game' }).click();
    await page.getByRole('button', { name: 'Walk through the game' }).waitFor({ timeout: 40_000 });
    check(true, 'a game is reviewed');
    const cached = () => page.evaluate(async () => (await (await caches.open('hindsight')).keys()).map((r) => new URL(r.url).pathname.split('/chess/')[1]));
    let have = [];
    for (let i = 0; i < 100 && have.length < 7; i++) {
      await page.waitForTimeout(200);
      have = (await cached()).filter((f) => /^(engine|maia)\//.test(f));
    }
    check(have.length === 7, `the engine and the networks are kept for later (${have.length} files)`);

    // ---- no network, no server ----
    await stop();
    await context.setOffline(true);
    await page.goto('about:blank');
    await page.goto(`${url}#games`);
    await page.getByText('Ben').first().waitFor();
    check(true, 'the app opens without a network');
    await page.goto(`${url}#analysis`);
    await page.getByText(/^Depth \d\d/).waitFor({ timeout: 20_000 });
    check(await page.evaluate(() => crossOriginIsolated), 'and so does the engine, with threads');

    // ---- a new version ----
    await context.setOffline(false);
    next.worker = true;
    server = createServer(serve);
    await new Promise((r) => server.listen(port, r));
    asked.length = 0;
    /** Looks for an update and tells what became of it. */
    const update = () => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const found = new Promise((r) => registration.addEventListener('updatefound', () => r(registration.installing), { once: true }));
      await registration.update().catch(() => {});
      const worker = await found;
      while (worker.state === 'installing') await new Promise((r) => worker.addEventListener('statechange', r, { once: true }));
      return worker.state;
    });
    check((await update()) === 'redundant' && (await page.getByText('A new version is ready.').count()) === 0, 'an update waits while the host still sends old files');
    next.page = true;
    check((await update()) === 'installed', 'and is taken once they are all there');
    await page.getByText('A new version is ready.').waitFor();
    check(!asked.some((f) => f.startsWith('assets/')), 'an update only downloads what changed');
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload', exact: true }).click()]);
    await page.locator('.board').waitFor();
    check((await page.getByText('A new version is ready.').count()) === 0 && (await page.locator('meta[name=version]').count()) === 1, 'it takes over when the reader says so');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
    await stop().catch(() => {});
  }
}
