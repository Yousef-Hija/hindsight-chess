import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

export const BASE = process.env.BASE ?? 'http://localhost:5173/';
export const SHOTS = process.env.SHOTS ?? 'e2e/shots';

/** `settings` are stored before the page loads. Reviews don't start by themselves and the coaches keep quiet, unless a test asks. */
export async function launch({ width = 1360, height = 860, scale = 1, dark = true, mobile = false, settings = {}, ...rest } = {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light', hasTouch: mobile, isMobile: mobile, acceptDownloads: true, bypassCSP: false, ...rest,
  });
  await context.addInitScript((state) => {
    // A blank page has no storage.
    if (location.protocol.startsWith('http') && !localStorage.getItem('hindsight-settings')) localStorage.setItem('hindsight-settings', JSON.stringify({ state, version: 3 }));
  }, { autoReview: false, speech: false, speechPlay: false, speechPuzzles: false, ...settings });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`.slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`.slice(0, 300)));
  return { browser, context, page, errors };
}

const DIST = new URL('../dist/', import.meta.url).pathname;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
const hashOf = (body) => createHash('sha256').update(body).digest('hex').slice(0, 12);

/**
 * The built app on a plain web server: as a project page would be, below the root of the host, and without any special headers.
 * `headers` may add some for a request, `change` may alter a file on its way. `coaches` is a folder with other voiced coaches than the app's.
 */
export async function host({ headers = () => ({}), change = (_name, body) => body, coaches = '' } = {}) {
  const asked = [];
  const read = (name) => {
    if (coaches && name.startsWith('coaches/')) return readFileSync(join(coaches, name.slice('coaches/'.length)));
    const body = readFileSync(join(DIST, name));
    // The offline helper takes a file only as the build had it.
    return coaches && name === 'sw.js' ? body.toString().replace(/("coaches\/index\.json":")\w+/, `$1${hashOf(read('coaches/index.json'))}`) : body;
  };
  const serve = (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(path.replace(/^\/chess\//, '')).replace(/^(\.\.[/\\])+/, '') || 'index.html';
    asked.push(file);
    try {
      const name = file === '.' || file === '/' ? 'index.html' : file;
      const body = change(name, read(name));
      res.writeHead(200, { 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream', ...headers(req) });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  };
  let server;
  const start = (port) => new Promise((done) => {
    server = createServer(serve);
    server.listen(port, () => done(server.address().port));
  });
  const port = await start(0);
  return {
    url: `http://localhost:${port}/chess/`,
    /** Every file that was asked for. */
    asked,
    start: () => start(port),
    stop: async () => {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    },
  };
}

/**
 * Headers for `host` with which a browser has shared memory, and refuses the workers that a worker starts: their files come without them.
 * That is how it goes in a browser that doesn't ask the offline helper for these files.
 */
export const WITHOUT_INNER = (req) =>
  req.headers['sec-fetch-dest'] === 'worker' && /\.m?js$/.test(req.headers.referer ?? '') ? {} : { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/** Composed problems of a type, as the site has them. */
export function problemsOf(type) {
  return JSON.parse(readFileSync(new URL(`../public/problems/${type}.json`, import.meta.url), 'utf8')).map((text) => {
    const [name, rows, turn, task, twist, line, rating, source] = text.split('|');
    return { id: `${type}-${name}`, rows, turn, task, twist, line: line.split(' '), rating: Number(rating), source };
  });
}

/** Puts finished reviews into the browser's storage: fixtures by name, or as they are given. Returns the first game's id. */
export const seed = (page, ...wanted) => seedAt(page, '', ...wanted);

/** The same with a page of the app, which is open afterwards: a part of BASE, or the address of another host. */
export async function seedAt(page, where, ...wanted) {
  const items = wanted.map((x) => (typeof x === 'string' ? fixture(x) : x));
  await page.goto(new URL(where, BASE).href);
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'hindsight'));
  await page.evaluate(async (list) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = db.transaction(['games', 'reviews'], 'readwrite');
    for (const { game, review } of list) {
      tx.objectStore('games').put(game, game.id);
      tx.objectStore('reviews').put(review, game.id);
    }
    await new Promise((res) => { tx.oncomplete = res; });
    db.close();
  }, items);
  await page.reload();
  return items[0].game.id;
}

/** Centre of a square on the main board, in page pixels. `size` counts the squares each way. */
export async function square(page, name, orientation = 'w', size = 8) {
  const box = await page.locator('.board').first().boundingBox();
  const f = name.charCodeAt(0) - 97;
  const r = Number(name[1]) - 1;
  const [x, y] = orientation === 'w' ? [f, size - 1 - r] : [size - 1 - f, r];
  return { x: box.x + ((x + 0.5) * box.width) / size, y: box.y + ((y + 0.5) * box.height) / size };
}

export async function drag(page, from, to, orientation = 'w', size = 8) {
  const a = await square(page, from, orientation, size);
  const b = await square(page, to, orientation, size);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

export async function tap(page, name, orientation = 'w') {
  const p = await square(page, name, orientation);
  await page.mouse.click(p.x, p.y);
}

export async function importPgn(page, pgn) {
  await page.goto(BASE + '#import');
  await page.getByRole('tab', { name: 'Paste PGN or FEN' }).click();
  await page.locator('#paste').fill(pgn);
  await page.getByRole('button', { name: /Review this game|Add \d+ games/ }).click();
}

const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

/** Waits until nothing on the page has changed for a tenth of a second. A page that never rests, such as one with a clock, gets half a second. */
const settled = (page) => page.evaluate(() => new Promise((done) => {
  const end = () => { clearTimeout(quiet); clearTimeout(late); watch.disconnect(); document.fonts.ready.then(() => requestAnimationFrame(() => done())); };
  let quiet = setTimeout(end, 100);
  const late = setTimeout(end, 500);
  const watch = new MutationObserver(() => { clearTimeout(quiet); quiet = setTimeout(end, 100); });
  watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
}));

/** What the axe rules find on the page as it is now, and what doesn't fit. The page needs `bypassCSP`. */
export async function audit(page) {
  await settled(page);
  return page.evaluate(async (source) => {
    if (!window.axe) new Function(source).call(window);
    const { violations } = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    // A bar that sticks to the bottom covers part of what scrolls behind it. That is not a target that is too small.
    const real = violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !(v.id === 'target-size' && /partially obscured/.test(n.failureSummary))) })).filter((v) => v.nodes.length);
    const out = real.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => `${n.target.join(' ')} (${n.any[0]?.message ?? n.all[0]?.message ?? n.none[0]?.message ?? v.help})`).join('; ')}${v.nodes.length > 2 ? ` and ${v.nodes.length - 2} more` : ''}`);
    const wide = document.documentElement.scrollWidth - innerWidth;
    if (wide > 0) out.push(`the page is ${wide}px too wide`);
    for (const b of document.querySelectorAll('.btn, .chip')) {
      const box = b.getBoundingClientRect();
      const words = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while (words.nextNode()) {
        if (!box.width || words.currentNode.parentElement.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNode(words.currentNode);
        const label = range.getBoundingClientRect();
        if (label.width && (label.left < box.left + 4 || label.right > box.right - 4)) out.push(`the button "${b.textContent}" is too narrow for its label`);
      }
    }
    return out;
  }, AXE);
}

export function check(cond, message) {
  if (!cond) throw new Error(`FAILED: ${message}`);
  console.log('  ok', message);
}
