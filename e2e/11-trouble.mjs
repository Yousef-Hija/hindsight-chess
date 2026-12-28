// When things go wrong: a full disk, blocked storage, a screen that can't be fetched, a damaged review, threads that don't work.
import { existsSync } from 'node:fs';
import { BASE, check, host, importPgn, launch, seed, SHOTS, WITHOUT_INNER } from './lib.mjs';

const PGN = '[White "Ana"]\n[Black "Bo"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';

export default async function () {
  // ---- no space left ----
  {
    const { browser, page, errors } = await launch({ width: 390, height: 844, mobile: true });
    try {
      await page.addInitScript(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (window.full) throw new DOMException('Full', 'QuotaExceededError');
          return put.apply(this, args);
        };
      });
      await page.goto(BASE);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await page.evaluate(() => { window.full = true; });
      await importPgn(page, PGN);
      await page.locator('.board .piece').first().waitFor();
      const notice = page.getByRole('alert').filter({ hasText: 'no space left' });
      await notice.waitFor();
      check(true, 'a full disk is reported, and the game opens all the same');
      await page.screenshot({ path: `${SHOTS}/11-full.png` });
      const [file] = await Promise.all([page.waitForEvent('download'), notice.getByRole('button', { name: 'Save a backup' }).click()]);
      check(/^hindsight-.*\.json\.gz$/.test(file.suggestedFilename()), 'a backup can be saved from the message');
      await notice.getByRole('button', { name: 'Close this message' }).click();
      await page.goto(`${BASE}#games`);
      await page.locator('main').getByText('Ana').first().waitFor();
      check(!(await notice.isVisible()), 'the game is in the list, and the message stays away once closed');
      check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
    } finally {
      await browser.close();
    }
  }

  // ---- storage blocked altogether ----
  {
    const { browser, page, errors } = await launch();
    try {
      await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('No', 'SecurityError'); }; });
      await page.goto(BASE);
      await page.getByText('This browser is blocking storage').waitFor();
      await importPgn(page, PGN);
      await page.locator('.board .piece').first().waitFor();
      await page.goto(`${BASE}#games`);
      await page.locator('main').getByText('Ana').first().waitFor();
      check(await page.getByText('This browser is blocking storage').isVisible(), 'without storage the app works for the visit and says so');
      check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
    } finally {
      await browser.close();
    }
  }

  // ---- two versions at once ----
  {
    const { browser, context, page, errors } = await launch();
    try {
      // A tab from the time when the storage had fewer parts. It doesn't give way.
      const old = await context.newPage();
      await old.goto(`${BASE}icon.svg`);
      await old.evaluate(() => new Promise((res, rej) => {
        const r = indexedDB.open('hindsight', 1);
        r.onupgradeneeded = () => { for (const s of ['games', 'reviews', 'evals', 'puzzles', 'attempts', 'meta']) r.result.createObjectStore(s); };
        r.onsuccess = () => { window.held = r.result; res(); };
        r.onerror = () => rej(r.error);
      }));
      await page.goto(BASE);
      const waiting = page.getByRole('alert').filter({ hasText: 'still open in another tab, in an older version' });
      await waiting.waitFor();
      check(true, 'a tab with an older version is named as the reason for waiting');
      await old.close();
      await page.getByRole('heading', { level: 1 }).waitFor();
      await waiting.waitFor({ state: 'detached' });
      check(true, 'once it is closed, this one goes on');
      const next = await context.newPage();
      await next.goto(`${BASE}icon.svg`);
      await next.evaluate(() => new Promise((res) => { indexedDB.open('hindsight', 99).onsuccess = res; }));
      await page.getByRole('alert').filter({ hasText: 'A newer version is running in another tab.' }).waitFor();
      check(true, 'a tab with a newer version is let through, and this one says so');
      check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
    } finally {
      await browser.close();
    }
  }

  // ---- broken parts ----
  {
    // The offline copy would step in for a missing file.
    const { browser, page } = await launch({ serviceWorkers: 'block' });
    try {
      const id = await seed(page, 'club');
      await page.route(/InsightsScreen/, (r) => r.abort());
      await page.goto(`${BASE}#insights`);
      await page.getByRole('heading', { name: 'This screen could not be loaded' }).waitFor();
      check(await page.getByRole('button', { name: 'Reload' }).isVisible(), 'a screen that cannot be fetched says so');
      await page.getByRole('navigation').getByRole('button', { name: 'Games', exact: true }).click();
      await page.getByRole('heading', { name: 'Your games' }).waitFor();
      check(true, 'the other screens go on working');
      // A review that was damaged in storage.
      await page.evaluate(async (key) => {
        const db = await new Promise((res) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); });
        const tx = db.transaction('reviews', 'readwrite');
        tx.objectStore('reviews').put({ gameId: key, moves: [{}], positions: [{}] }, key);
        await new Promise((res) => { tx.oncomplete = res; });
        db.close();
      }, id);
      await page.goto(`${BASE}#review-${id}`);
      await page.reload();
      await page.getByRole('button', { name: 'Analyse the game' }).waitFor();
      check(true, 'a game whose review was damaged can be reviewed again');
      await page.getByRole('navigation').getByRole('button', { name: 'Games', exact: true }).click();
      await page.getByRole('heading', { name: 'Your games' }).waitFor();
      check(true, 'and the way out still works');
    } finally {
      await browser.close();
    }
  }

  // ---- threads that are promised, and then refused ----
  if (existsSync(new URL('../dist/index.html', import.meta.url))) {
    const site = await host({ headers: WITHOUT_INNER });
    const { browser, page, errors } = await launch({ serviceWorkers: 'block' });
    try {
      await page.goto(`${site.url}#analysis`);
      check(await page.evaluate(() => crossOriginIsolated), 'a browser promises threads');
      await page.getByText(/^Depth \d\d/).waitFor({ timeout: 20_000 });
      check(page.workers().every((w) => w.url().endsWith('/stockfish-19-lite-single.js')), 'and when it refuses them, the engine works with one');
      await page.goto(`${site.url}#preferences`);
      await page.getByText('More threads are not available right now.').waitFor();
      check(true, 'which the options say, too');
      check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
    } finally {
      await browser.close();
      await site.stop();
    }
  }
}
