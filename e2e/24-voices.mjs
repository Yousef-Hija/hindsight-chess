// The voices themselves: natural ones made on this device, and what happens without them. The first half needs "npm run voices" before the build.
import { existsSync } from 'node:fs';
import { BASE, check, fixture, host, launch, seed, seedAt, WITHOUT_INNER } from './lib.mjs';

const { game } = fixture('club');

/**
 * Writes down every sound of a voice: how long it is, how fast it is played and how loud. Voices have 24,000 samples a second.
 * And counts the sentences that are being made.
 */
const listen = (context) => context.addInitScript(() => {
  window.__heard = [];
  window.__making = 0;
  window.__rests = performance.now();
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function (...args) {
    if (args[0]?.kind === 'say') window.__making++;
    if (args[0]?.kind === 'load') {
      this.addEventListener('message', ({ data }) => {
        if (data.kind !== 'said' && data.kind !== 'unsaid') return;
        window.__making--;
        window.__rests = performance.now();
      });
    }
    return postMessage.apply(this, args);
  };
  const { start } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const { buffer } = this;
    if (buffer.sampleRate === 24000) {
      const wave = buffer.getChannelData(0);
      window.__heard.push({ seconds: buffer.duration, rate: this.playbackRate.value, level: Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length) });
    }
    return start.apply(this, args);
  };
});
const heard = (page, n, timeout = 60_000) => page.waitForFunction((k) => window.__heard.length >= k, n, { timeout }).then(() => page.evaluate(() => window.__heard));
const count = (page) => page.evaluate(() => window.__heard.length);
/** Waits until the next comments are made, however long that takes while other browsers do the same. */
const prepared = (page) => page.waitForFunction(() => !window.__making && performance.now() - window.__rests > 500, null, { timeout: 30_000 });
/** Waits until this move of the game is on the board. */
const at = (page, index) => page.waitForFunction((san) => document.querySelector('ol[aria-label=Moves] [aria-current=step] .sr-only')?.textContent === san, game.moves[index].san, { timeout: 15_000 });

export default async function () {
  const { browser, context, page } = await launch();
  let there = false;
  try {
    there = (await context.request.get(`${BASE}voices/index.json`)).headers()['content-type']?.includes('json');
    await page.goto(BASE);
  } finally {
    await browser.close();
  }
  if (there) await Promise.all([computer(), phone(), visits()]);
  else console.log('  skipped the natural voices: run "npm run voices" and "npm run build" first');
  await Promise.all([without(), silent(), refused()]);
}

/** A computer fetches the voices by itself. */
async function computer() {
  const { browser, context, page, errors } = await launch({ settings: { speech: true, voicePack: 'light' } });
  try {
    await listen(context);
    const id = await seed(page, 'club');
    await page.goto(`${BASE}#review-${id}`);
    const asked = [];
    page.on('request', (r) => { if (/voices\/.*\.bin$/.test(r.url())) asked.push(r.url()); });
    await page.getByRole('button', { name: 'Start Review' }).click();
    const [first] = await heard(page, 1);
    check(first.seconds > 0.8 && first.level > 0.05 && first.level < 0.3, `the coach talks with a natural voice (${first.seconds.toFixed(1)} s, level ${first.level.toFixed(2)})`);
    check(Math.abs(first.rate - 2 ** (-3 / 12)) < 0.01, 'moved to the pitch of the character');
    await prepared(page);
    let n = await count(page);
    const start = Date.now();
    await page.keyboard.press('ArrowRight');
    await heard(page, n + 1, 5000);
    const after = Date.now() - start;
    check(after < 700, `the next comment is made ahead of time and follows at once (${after} ms)`);
    // The mouth moves with the words.
    const mouth = await page.evaluate(async () => {
      const seen = [];
      for (let i = 0; i < 25; i++) { seen.push(Number(document.querySelector('.coach-face').style.getPropertyValue('--mouth') || 0)); await new Promise((r) => setTimeout(r, 40)); }
      return seen;
    });
    check(Math.max(...mouth) - Math.min(...mouth) > 0.15, 'and the mouth follows the words');

    // ---- playing through the game waits for the words ----
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await at(page, 0);
    n = await count(page);
    await page.keyboard.press(' ');
    await at(page, 1);
    check((await count(page)) > n, 'playing through the game goes on when a comment is over');
    await page.keyboard.press(' ');

    // ---- kept for the next time ----
    const kept = await page.evaluate(async () => (await (await caches.open('hindsight-voices')).keys()).length);
    check(kept > 3 && asked.length > 3, `the voices are kept in the browser (${kept} files)`);
    asked.length = 0;
    await context.setOffline(false);
    await page.reload();
    await page.getByRole('button', { name: 'Start Review' }).click();
    await heard(page, 1);
    check(asked.length === 0, 'and not fetched again');
    await page.goto(`${BASE}#preferences`);
    await page.getByText('You hear the light voices.').waitFor();
    await page.getByRole('button', { name: 'Delete the downloaded voices' }).click();
    await page.getByText('The voices are deleted.').waitFor();
    check(!(await page.evaluate(() => caches.has('hindsight-voices'))), 'until they are deleted');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** Many hosts can't send the headers that threads need, so a first visit has none: it gets the small voices. The large ones follow quietly. */
async function visits() {
  const { browser, context, page, errors } = await launch({ settings: { speech: true } });
  const sends = (await context.request.get(BASE)).headers()['cross-origin-opener-policy'];
  const site = sends ? await host() : { url: BASE, stop: () => {} };
  try {
    await listen(context);
    await context.clock.install();
    // The offline helper brings threads from the second visit on. Until the first one is over, it has to wait.
    await context.addInitScript(() => {
      if (location.protocol.startsWith('http') && !localStorage.getItem('helper')) navigator.serviceWorker.register = () => Promise.reject(new Error('Not yet'));
    });
    const asked = [];
    page.on('request', (r) => { if (/voices\/.*\.bin$/.test(r.url())) asked.push(r.url()); });
    const id = await seedAt(page, site.url, 'club');
    const visit = async (threads) => {
      asked.length = 0;
      await page.goto('about:blank');
      await page.goto(`${site.url}#review-${id}`);
      check((await page.evaluate(() => crossOriginIsolated)) === threads, threads ? 'with threads' : 'without threads');
      await page.getByRole('button', { name: 'Start Review' }).click();
      return (await heard(page, 1))[0];
    };
    await visit(false);
    check(asked.length > 3 && !asked.some((url) => url.includes('studio')), 'a first visit without threads gets the light voices');
    await page.evaluate(() => localStorage.setItem('helper', 'yes'));
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30_000 });
    await visit(true);
    check(asked.length === 0, 'the next one begins with them at once');
    await context.clock.fastForward(15_000);
    const large = async () => page.evaluate(async () => (await (await caches.open('hindsight-voices')).keys()).filter((r) => r.url.includes('studio')).length);
    const parts = (await (await context.request.get(`${site.url}voices/index.json`)).json()).studio;
    const all = parts.model.parts.length + parts.styles.parts.length;
    for (let i = 0; i < 100 && (await large()) < all; i++) await page.waitForTimeout(200);
    check((await large()) === all && asked.every((url) => url.includes('studio')), 'while they speak, the studio voices are fetched');
    await visit(true);
    await page.goto(`${site.url}#preferences`);
    await page.getByText('You hear the studio voices.').waitFor();
    check(asked.length === 0, 'and speak from the next visit on');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
    await site.stop();
  }
}

/** Threads that a browser promises and then refuses. The voices don't wait for them. */
async function refused() {
  if (!existsSync(new URL('../dist/voices/index.json', import.meta.url))) return;
  const site = await host({ headers: WITHOUT_INNER });
  const { browser, context, page, errors } = await launch({ settings: { speech: true }, serviceWorkers: 'block' });
  try {
    await listen(context);
    const id = await seedAt(page, site.url, 'club');
    check(await page.evaluate(() => crossOriginIsolated), 'a browser promises threads');
    await page.goto(`${site.url}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    await heard(page, 1, 25_000);
    await page.goto(`${site.url}#preferences`);
    await page.getByText('You hear the light voices.').waitFor();
    check(true, 'and when it refuses them, the coach talks all the same');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
    await site.stop();
  }
}

/** A phone asks first, and can say no. */
async function phone() {
  const { browser, context, page, errors } = await launch({ width: 390, height: 844, mobile: true, settings: { speech: true, speechPlay: true, speechPuzzles: true } });
  try {
    await listen(context);
    const asked = [];
    page.on('request', (r) => { if (/voices\/.*\.bin$/.test(r.url())) asked.push(r.url()); });
    const id = await seed(page, 'club');
    await page.goto(`${BASE}#review-${id}`);
    const offer = page.getByRole('button', { name: /^Hear Marlow, \d+ MB$/ });
    await offer.waitFor();
    await page.waitForTimeout(600);
    check(asked.length === 0, 'a phone asks before it fetches a voice');
    await offer.click();
    // The sample is an mp3 with the browser's own rate, so what is counted here is the voice itself.
    await heard(page, 1);
    check(asked.length > 3, 'and then does');
    await page.goto(`${BASE}#preferences`);
    await page.getByText('You hear the light voices.').waitFor();
    check(true, 'it takes the small pack');
    check(errors.length === 0, `no page errors on the phone ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
  const other = await launch({ width: 390, height: 844, mobile: true, settings: { speech: true, speechPlay: true, speechPuzzles: true } });
  try {
    const id = await seed(other.page, 'club');
    await other.page.goto(`${BASE}#review-${id}`);
    await other.page.getByRole('button', { name: 'No, thanks' }).click();
    check((await other.page.getByRole('button', { name: /^Hear Marlow/ }).count()) === 0, 'no means no');
    await other.page.goto(`${BASE}#puzzles-daily`);
    await other.page.getByRole('button', { name: /^Solve( again)?$/ }).click();
    await other.page.getByRole('button', { name: 'Hint' }).waitFor();
    await other.page.waitForTimeout(400);
    check((await other.page.getByRole('button', { name: /^Hear / }).count()) === 0, 'in the other places, too');
  } finally {
    await other.browser.close();
  }
}

/** A site without the natural voices: the device's own are used, and nothing is offered. */
async function without() {
  const { browser, context, page, errors } = await launch({ settings: { speech: true } });
  try {
    await context.route('**/voices/index.json', (r) => r.fulfill({ status: 404, body: '' }));
    await page.addInitScript(() => {
      window.__said = [];
      const fake = { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {}, speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 60); } };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    });
    const id = await seed(page, 'club');
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    await page.waitForFunction(() => window.__said.length > 0);
    check(true, 'without natural voices the device reads aloud');
    await page.goto(`${BASE}#preferences`);
    await page.getByLabel('Voice of this device').waitFor();
    check((await page.getByLabel('Voices', { exact: true }).count()) === 0, 'and the options offer only what there is');
    // A 404 is an answer, but the browser notes it in its console all the same.
    check(errors.filter((e) => !e.includes('404')).length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** Some browsers have voices that never answer. Nothing may wait for them for ever. */
async function silent() {
  const { browser, page } = await launch({ settings: { speech: true, voicePack: 'device' } });
  try {
    await page.addInitScript(() => {
      const fake = { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {}, speak() {} };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    });
    const id = await seed(page, 'club');
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    await at(page, 0);
    await page.keyboard.press(' ');
    await at(page, 1);
    check(true, 'a voice that never answers does not hold up the game');
  } finally {
    await browser.close();
  }
}
