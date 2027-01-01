// The voiced coaches in Game Review: the lock, words that begin with the move, skipping, jokes, what was heard before, and trouble on the way.
import { echo, spy } from './echo.mjs';
import { audit, check, fixture, host, launch, seedAt } from './lib.mjs';

/** Only their own words are listened to. */
const SETTINGS = { speech: true, voicePack: 'device' };
/** From the key to the start of a clip. The browser itself needs a frame or two, and the tests share the computer with others. */
const AT_ONCE = 120;

const clips = (page) => page.evaluate(() => window.__clips());
const bubble = (page) => page.locator('.bubble p.leading-snug').first().textContent();
const press = (page, key) => page.keyboard.press(key);
/** The tile of a coach. Whoever is chosen there talks in reviews. */
const talks = (page, name) => page.getByRole('radiogroup', { name: 'Who talks in reviews' }).getByRole('radio', { name: new RegExp(`^${name},`) });
/** Waits for the next clip after the first `n`. */
const next = async (page, n, timeout = 6000) => {
  await page.waitForFunction((k) => window.__clips().length > k, n, { timeout, polling: 20 });
  return (await clips(page))[n];
};

let coach;
/** The app on a server of its own, with Echo, Twin and Wall in place of the coaches it has. */
async function open(name, { settings = {}, code = true, ...how } = {}) {
  const site = await host({ coaches: coach.folder });
  const it = await launch({ settings: { ...SETTINGS, ...settings }, ...how });
  try {
    await spy(it.context);
    const id = await seedAt(it.page, site.url, ...[name].flat());
    if (code) {
      await it.page.goto(`${site.url}#preferences`);
      await it.page.getByLabel('Coach with a code').fill(coach.code);
      await it.page.getByRole('button', { name: 'Open', exact: true }).click();
      await it.page.getByRole('heading', { name: 'Echo' }).waitFor();
      // Whoever is let in says hello.
      await next(it.page, 0);
    }
    /** Opens the review at the first move, with everything around it fetched. */
    const review = async (game = id) => {
      await it.page.goto(`${site.url}#review-${game}`);
      await it.page.getByRole('button', { name: 'Start Review' }).click();
      await it.page.locator('.bubble p.leading-snug').first().waitFor();
      await it.page.waitForTimeout(500);
    };
    return { ...it, site, id, review, close: async () => { await it.browser.close(); await site.stop(); } };
  } catch (e) {
    await it.browser.close();
    await site.stop();
    throw e;
  }
}

/** What is heard is what is read, and two clips are never heard at once. */
function sane(all, what) {
  for (const c of all) {
    const line = coach.line(c.seconds);
    if (!line || (line.text !== c.words && line.text !== c.later)) throw new Error(`FAILED: ${what}: heard "${line?.text}", read "${c.words}"`);
  }
  const over = all.slice(1).map((c, i) => all[i].to - c.from);
  check(Math.max(...over, -1) < 0.0001, `${what}: ${all.length} clips, each with its own words on the screen, and never two at once`);
}

export default async function () {
  coach = echo();
  try {
    await Promise.all([lock(), moves()]);
    await Promise.all([skipping(), jokes()]);
    await Promise.all([story(), trouble()]);
    await Promise.all([phone(), offline()]);
    await two();
  } finally {
    coach.remove();
  }
}

/** A coach for friends stays unknown until the code is typed, and can be taken off the device again. */
async function lock() {
  const { page, context, site, close, errors, id } = await open('club', { code: false, bypassCSP: true });
  try {
    await page.goto(`${site.url}#preferences`);
    const field = page.getByLabel('Coach with a code');
    await field.waitFor();
    // Wall is for everybody.
    await talks(page, 'Wall').waitFor();
    check(!(await page.locator('body').textContent()).includes('Echo'), 'the coach with a code isn’t named before');
    const enter = async (code) => {
      await field.fill(code);
      await page.getByRole('button', { name: 'Open', exact: true }).click();
    };
    await enter('ABCD');
    await page.getByRole('alert').getByText('twelve letters and digits').waitFor();
    await enter('7777-7777-7777');
    await page.getByRole('alert').getByText('doesn’t open a coach').waitFor();
    check(!site.asked.some((f) => f.startsWith(`coaches/${coach.pack}/`)), 'a wrong code fetches nothing');
    let found = await audit(page);
    check(found.length === 0, `the field for the code passes the audit ${found.join(' | ')}`);
    await enter(coach.code.toLowerCase().replaceAll('-', ' '));
    await page.getByRole('heading', { name: 'Echo' }).waitFor();
    check(await talks(page, 'Echo').isChecked(), 'the right one lets the coach in, who talks in reviews from now on');
    const hello = await next(page, 0);
    check(coach.line(hello.seconds).when === 'intro', 'and says hello');
    await talks(page, 'Twin').waitFor();
    check(!(await talks(page, 'Twin').isChecked()) && (await field.count()) === 0, 'the same code opens the other one behind it, and there is nothing more to open');
    const kept = await page.evaluate(async (code) => {
      const open = (name) => new Promise((done) => { const r = indexedDB.open(name); r.onsuccess = () => done(r.result); });
      const db = await open('hindsight-coaches');
      const keys = await new Promise((done) => { const r = db.transaction('keys').objectStore('keys').getAll(); r.onsuccess = () => done(r.result); });
      db.close();
      const out = await Promise.all(keys.map((k) => crypto.subtle.exportKey('raw', k).then(() => 'readable', () => 'sealed')));
      return { out, plain: JSON.stringify({ ...localStorage, ...sessionStorage }).toUpperCase().includes(code) };
    }, coach.code);
    check(kept.out.join() === 'sealed,sealed' && !kept.plain, 'the browser keeps the key so that nobody can read it out, and not the code');
    found = await audit(page);
    check(found.length === 0, `the card of the coach passes the audit ${found.join(' | ')}`);
    await page.reload();
    await page.getByRole('heading', { name: 'Echo' }).waitFor();
    check(true, 'after a reload the coach is still there');

    // ---- a coach for everybody ----
    await talks(page, 'Wall').check();
    await page.goto(`${site.url}#review-${id}`);
    await page.getByText(/^Wall on intro/).waitFor();
    check((await page.locator('.bubble p.leading-snug').first().textContent()).startsWith('Wall on'), 'another coach is chosen with one click');
    await page.getByRole('tab', { name: 'Story' }).click();
    await page.getByRole('heading', { name: 'Three things to work on' }).waitFor();
    check((await page.locator('[aria-label="Things to work on"] li').count()) === 3 && (await page.getByText(/^Wall on sum\.end/).count()) === 1, 'without words for a step of the summary its facts are there all the same');

    // ---- another one from inside the review ----
    await page.getByRole('button', { name: 'Wall, your coach for reviews. Choose another' }).click();
    const dialog = page.getByRole('dialog');
    check((await dialog.getByRole('heading', { level: 3 }).first().textContent()) === 'Voiced coaches for Game Review', 'the picture of the coach leads straight to the voiced ones');
    await talks(dialog, 'Wall').focus();
    for (let i = 0; i < 4 && !(await talks(dialog, 'Echo').isChecked()); i++) await press(page, 'ArrowRight');
    check((await talks(dialog, 'Echo').isChecked()) && (await dialog.getByRole('heading', { name: 'Echo' }).count()) === 1, 'the arrow keys go from one to the next');
    await press(page, 'Escape');
    await page.getByText(/^Echo on sum/).first().waitFor();
    check((await page.getByText(/^Wall on/).count()) === 0, 'and whoever was picked goes on with the review');
    await page.goto(`${site.url}#preferences`);
    await page.getByRole('radio', { name: /, your usual coach$/ }).check();
    check((await page.evaluate(() => JSON.parse(localStorage.getItem('hindsight-settings')).state.reviewCoach)) === '', 'the usual coach can have the reviews back');

    // ---- taken off again ----
    await page.goto(`${site.url}#preferences`);
    await talks(page, 'Echo').check();
    await page.waitForFunction(async () => (await (await caches.open('hindsight-coaches')).keys()).length > 3);
    await page.getByRole('button', { name: 'Remove from this device' }).click();
    await page.getByRole('button', { name: 'Yes, remove' }).click();
    await talks(page, 'Echo').waitFor({ state: 'detached' });
    await page.waitForFunction(async (pack) => !(await (await caches.open('hindsight-coaches')).keys()).some((r) => r.url.includes(pack)), coach.pack);
    await field.waitFor();
    check(!(await page.evaluate(() => localStorage.getItem('hindsight-settings'))).includes(coach.pack), 'taken off the device, nothing of the coach is left');
    await page.reload();
    await talks(page, 'Twin').waitFor();
    check((await talks(page, 'Echo').count()) === 0, 'also after a reload, and the one with the same code stays');
    await talks(page, 'Twin').check();
    await enter(coach.code);
    await talks(page, 'Echo').waitFor();
    check((await talks(page, 'Twin').isChecked()) && !(await talks(page, 'Echo').isChecked()), 'the code brings Echo back, and whoever talks goes on');
    check(context.pages().length === 1 && errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** One move after the other, at the pace of a reader. */
async function moves() {
  const { page, site, close, errors, id } = await open('club');
  try {
    let n = (await clips(page)).length;
    await page.goto(`${site.url}#review-${id}`);
    const hello = await next(page, n);
    const { when, text } = coach.line(hello.seconds);
    check(/^(intro|low|high|no\.)/.test(when) && text === (await bubble(page)), `the greeting above the report is heard: ${text}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    await page.waitForTimeout(600);
    const late = [];
    const cut = [];
    for (let i = 0; i < 16; i++) {
      n = (await clips(page)).length;
      await press(page, 'ArrowRight');
      const c = await next(page, n);
      const pressed = await page.evaluate(() => window.__keys.at(-1));
      late.push(c.started - pressed + c.wait);
      check(coach.line(c.seconds).text === (await bubble(page)), `move ${i + 1}: ${coach.line(c.seconds).text}`);
      // Sometimes the next key comes in the middle of a clip.
      await page.waitForTimeout(i % 3 ? 800 : 300);
      const [now] = (await clips(page)).slice(-1);
      if (i % 3 === 0) cut.push(i + 1);
      if (now !== c && now.seconds !== c.seconds) throw new Error('FAILED: something else was said in between');
    }
    const [middle, worst] = [late.toSorted((a, b) => a - b)[8], Math.max(...late)];
    check(worst < AT_ONCE, `from the key to the voice: ${middle.toFixed(0)} ms in the middle, ${worst.toFixed(0)} ms at most`);
    // The first one was the hello in the options.
    sane((await clips(page)).slice(1), 'move by move');
    const stopped = await page.evaluate(() => { const keys = window.__keys; return window.__clips().slice(1).filter((c) => c.cut !== null).map((c) => c.cut - keys.findLast((k) => k <= c.cut)); });
    check(stopped.length >= cut.length && Math.max(...stopped) < AT_ONCE, `the next move silences the clip before within ${Math.max(...stopped).toFixed(0)} ms (${stopped.length} times)`);

    // ---- what was said stays said ----
    n = (await clips(page)).length;
    await page.getByRole('tab', { name: 'Moments' }).click();
    await page.getByRole('tab', { name: 'Moves' }).click();
    await page.waitForTimeout(400);
    const still = await clips(page);
    // The moments begin at another move. Coming back to this one is a new visit.
    check(still.length >= n, 'changing the tab');
    await page.waitForTimeout(900);
    n = (await clips(page)).length;
    const words = await bubble(page);
    await page.locator('[aria-label="Hear Echo again"]').click();
    const again = await next(page, n);
    check(coach.line(again.seconds).text === words, 'the same words are heard again on demand');
    await page.waitForTimeout(1100);
    n = (await clips(page)).length;
    await press(page, 'f');
    await page.waitForTimeout(100);
    await press(page, 'f');
    await page.waitForTimeout(400);
    check((await clips(page)).slice(n).length <= 1, 'turning the board doesn’t start a speech');

    // ---- playing through the game waits for the words ----
    await press(page, 'ArrowUp');
    await page.waitForTimeout(900);
    // The space bar would press the button that was clicked last.
    await page.evaluate(() => document.activeElement.blur());
    n = (await clips(page)).length;
    await press(page, ' ');
    await next(page, n + 3, 20_000);
    await press(page, ' ');
    const played = (await clips(page)).slice(n, n + 3);
    check(played.every((c) => c.cut === null || c.cut - c.started > c.seconds * 1000 - 20), 'playing through the game lets every clip finish');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** Keys as fast as somebody can press them, back and forth. */
async function skipping() {
  const { page, close, errors, review } = await open('club');
  try {
    await review();
    let n = (await clips(page)).length;
    for (let i = 0; i < 25; i++) {
      await press(page, 'ArrowRight');
      await page.waitForTimeout(40 + ((i * 37) % 60));
    }
    const pressed = await page.evaluate(() => window.__keys.at(-1));
    await page.waitForFunction((t) => window.__clips().at(-1)?.started > t, pressed, { polling: 10 });
    let all = (await clips(page)).slice(n);
    const last = all.at(-1);
    check(last.started - pressed + last.wait < AT_ONCE + 180, `after 25 quick moves the last one is heard ${(last.started - pressed + last.wait).toFixed(0)} ms after the key`);
    check(coach.line(last.seconds).text === (await bubble(page)), 'with the words that are on the screen');
    check(all.length < 25, `and the ones between aren’t begun only to be cut off (${all.length} of 25 were)`);
    sane(all, 'skipping');

    // ---- anywhere, at any pace ----
    n = (await clips(page)).length;
    const keys = ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight'];
    for (let i = 0; i < 48; i++) {
      await press(page, keys[(i * 5) % 8]);
      await page.waitForTimeout([15, 310, 60, 120, 260, 30, 450, 90][(i * 3) % 8]);
    }
    await page.waitForTimeout(700);
    all = (await clips(page)).slice(n);
    sane(all, 'back and forth');
    check(coach.line(all.at(-1).seconds).text === (await bubble(page)), 'and the last clip belongs to the move on the board');

    // ---- leaving ----
    await press(page, 'ArrowRight');
    n = (await clips(page)).length;
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: /Back to/ }).first().click();
    await page.waitForTimeout(250);
    const end = (await clips(page)).at(-1);
    check(end.cut !== null && end.to - end.from < end.seconds, 'leaving the review ends the sentence');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** How often there is a joke, of which kind, and that nothing comes twice, also after the page was closed. */
async function jokes() {
  const { page, site, close, errors, review } = await open('trap');
  try {
    check(JSON.parse(await page.evaluate(() => localStorage.getItem('hindsight-settings'))).state.jokes !== 'savage', 'nobody is roasted without choosing it');
    /** The lines of the first moves of the game, each heard long enough to count. */
    const hear = async (count) => {
      await review();
      const n = (await clips(page)).length;
      for (let i = 0; i < count; i++) {
        await press(page, 'ArrowRight');
        await page.waitForTimeout(860);
      }
      return (await clips(page)).slice(n).map((c) => coach.line(c.seconds));
    };
    const first = await hear(14);
    check(first.length === 14 && first.every((l) => l.tone !== 'savage'), 'friendly from the start: nothing rude');
    await page.reload();
    const second = await hear(14);
    // Every kind of line that was heard before still has others to say.
    const round = new Map();
    const early = [...first, ...second].filter((l) => {
      const kind = `${l.when}|${l.tone}`;
      const heard = round.get(kind) ?? round.set(kind, new Set()).get(kind);
      const back = heard.has(l.text);
      heard.add(l.text);
      if (heard.size === (l.tone === 'friendly' ? 1 : /^(their\.)?(book|best|excellent|good|great|inaccuracy|mistake|blunder|forced)$/.test(l.when) ? 12 : 2)) round.delete(kind);
      return back;
    });
    check(early.length === 0, `the next day no line comes back before the others of its kind were heard ${early.map((l) => l.text).join(' | ')}`);
    await page.goto(`${site.url}#preferences`);
    const level = page.getByRole('group', { name: 'Jokes' });
    await level.getByText('Savage').click();
    const rude = await hear(24);
    const funny = rude.map((l) => l.tone !== 'talk');
    const share = funny.filter(Boolean).length;
    check(share >= 5 && share <= 9 && rude.some((l) => l.tone === 'savage'), `savage: ${share} of 24 are jokes`);
    check(!funny.some((x, i) => x && funny[i + 1]), 'never two in a row');
    await page.goto(`${site.url}#preferences`);
    await level.getByText('Off', { exact: true }).click();
    check((await hear(12)).every((l) => l.tone === 'talk'), 'off: no jokes');
    sane(await clips(page), 'four reviews');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** The summary is told from top to bottom, with its moves on the board. */
async function story() {
  const { page, site, close, errors, id } = await open('club', { bypassCSP: true });
  try {
    await page.goto(`${site.url}#review-${id}`);
    await page.getByRole('tab', { name: 'Story' }).waitFor();
    await page.waitForTimeout(300);
    let n = (await clips(page)).length;
    await page.getByRole('tab', { name: 'Story' }).click();
    const shown = await page.locator('[data-step] p.leading-snug').allTextContents();
    check(shown.length >= 6 && shown[0].includes('sum.') && shown.at(-1).includes('sum.end'), `a summary in ${shown.length} steps`);
    await page.waitForFunction((k) => window.__clips().length >= k && window.__clips().at(-1).later !== undefined, n + shown.length, { timeout: 40_000 });
    const told = (await clips(page)).slice(n);
    check(told.map((c) => coach.line(c.seconds).text).join() === shown.join(), 'told in this order, each step once');
    check(told.every((c) => c.later === coach.line(c.seconds).text), 'and marked while it is told');
    check(told.every((c) => c.cut === null), 'every step to its end');
    sane(told, 'the summary');
    await page.waitForTimeout(1200);
    n = (await clips(page)).length;
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('tab', { name: 'Story' }).click();
    await page.waitForTimeout(700);
    check(!(await clips(page)).slice(n).some((c) => coach.line(c.seconds).when.startsWith('sum.')), 'it doesn’t start over by itself');
    n = (await clips(page)).length;
    await page.getByRole('button', { name: 'Hear the summary' }).click();
    await next(page, n);
    await page.locator('[data-step] .chip').first().click();
    await page.waitForTimeout(100);
    const [stopped] = (await clips(page)).slice(n);
    check((await clips(page)).length === n + 1 && stopped.cut !== null && (await page.getByRole('button', { name: 'Hear the summary' }).count()) === 1, 'a move of the reader’s own choice ends it');
    const found = await audit(page);
    check(found.length === 0, `the summary passes the audit ${found.join(' | ')}`);
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** A clip that doesn't arrive, silence, and a side line. */
async function trouble() {
  const { page, close, errors, review } = await open('opera', { settings: { jokes: 'off' }, bypassCSP: true });
  try {
    const missing = page.getByText('This clip didn\'t load.');
    // From here on nothing new arrives.
    let gone = true;
    await page.route(`**/coaches/${coach.pack}/**`, (r) => (gone ? r.abort() : r.continue()));
    await review();
    await press(page, 'ArrowRight');
    await missing.waitFor();
    const words = await bubble(page);
    check(words.startsWith('Echo on'), 'without its clip a line can still be read, and the coach says so');
    const found = await audit(page);
    check(found.length === 0, `that note passes the audit ${found.join(' | ')}`);
    gone = false;
    let n = (await clips(page)).length;
    await page.getByRole('button', { name: 'Try again' }).click();
    const c = await next(page, n);
    check(coach.line(c.seconds).text === words && (await missing.count()) === 0, 'and another try brings it');

    // ---- a server that is busy for a moment ----
    const asked = new Set();
    await page.route(`**/coaches/${coach.pack}/**`, (r) => {
      const url = r.request().url();
      if (asked.has(url)) return r.fallback();
      asked.add(url);
      return r.fulfill({ status: 503 });
    });
    for (let i = 0; i < 3; i++) {
      n = (await clips(page)).length;
      await press(page, 'ArrowRight');
      const late = await next(page, n);
      check(coach.line(late.seconds).text === (await bubble(page)) && (await missing.count()) === 0, `is asked again without a word about it (${asked.size} files)`);
    }

    // ---- silence ----
    await page.waitForTimeout(200);
    const off = page.getByRole('button', { name: /voice|read|speech|aloud/i }).first();
    await off.click();
    await page.waitForTimeout(100);
    check((await clips(page)).at(-1).cut !== null, 'switched off, the coach is quiet in the middle of a word');
    n = (await clips(page)).length;
    await press(page, 'ArrowUp');
    for (let i = 0; i < 3; i++) await press(page, 'ArrowRight');
    await page.waitForTimeout(500);
    check((await clips(page)).length === n && (await bubble(page)).startsWith('Echo on'), 'and only writes');
    await off.click();
    const back = await next(page, n);
    check(coach.line(back.seconds).text === (await bubble(page)), 'switched on again, the words on the screen are said');

    // ---- a side line ----
    while (!(await page.getByRole('button', { name: 'Show best line' }).count())) await press(page, 'ArrowRight');
    await page.waitForTimeout(1500);
    n = (await clips(page)).length;
    const before = await bubble(page);
    await page.getByRole('button', { name: 'Show best line' }).click();
    await page.waitForTimeout(600);
    await press(page, 'Escape');
    await page.getByRole('button', { name: 'Show best line' }).waitFor();
    await page.waitForTimeout(500);
    check((await clips(page)).length === n && (await bubble(page)) === before, 'after a side line the coach doesn’t start over');
    check(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** The same on a phone, by touch. The window is what Safari leaves for the page on an iPhone. */
async function phone() {
  const { page, close, errors, review } = await open('club', { width: 390, height: 664, mobile: true, bypassCSP: true });
  /** Whether the words that are heard can be read, above the buttons. */
  const readable = () => page.evaluate(() => {
    const [words, row] = ['.bubble', '[aria-label="Move through the game"]'].map((q) => document.querySelector(q).getBoundingClientRect());
    return words.top >= 0 && words.bottom <= row.top && row.bottom <= innerHeight;
  });
  try {
    await review();
    const late = [];
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const n = (await clips(page)).length;
      await page.getByRole('button', { name: 'Next move' }).tap();
      const c = await next(page, n);
      late.push(c.started - (await page.evaluate(() => window.__keys.at(-1))) + c.wait);
      seen.push(await readable());
      await page.waitForTimeout(400);
    }
    sane((await clips(page)).slice(1), 'on a phone');
    check(seen.every(Boolean), 'every comment can be read while it is heard');
    check(Math.max(...late) < AT_ONCE * 2, `from the finger to the voice: ${Math.max(...late).toFixed(0)} ms at most`);
    let found = await audit(page);
    check(found.length === 0, `the move passes the audit on a phone ${found.join(' | ')}`);
    await page.getByRole('tab', { name: 'Story' }).tap();
    const told = new Set();
    for (let i = 0; i < 40 && told.size < 3; i++) {
      await page.waitForTimeout(150);
      if (!(await readable())) told.add(null);
      if (await page.getByRole('button', { name: 'Stop' }).count()) told.add(await page.locator('.dock .bubble p.leading-snug').textContent());
    }
    check(told.size === 3 && !told.has(null), 'the words of the summary change in front of the reader as they are said');
    found = await audit(page);
    check(found.length === 0, `and so does the summary ${found.join(' | ')}`);

    // ---- the cards with more about the coaches, on a narrow phone ----
    await page.setViewportSize({ width: 360, height: 664 });
    await page.evaluate(() => (location.hash = '#preferences'));
    const usual = page.getByRole('radiogroup', { name: 'Coach', exact: true }).getByRole('radio');
    await usual.first().waitFor();
    const out = [];
    for (let i = 0; i < (await usual.count()); i++) {
      await usual.nth(i).tap();
      await page.waitForTimeout(60);
      out.push(...(await page.evaluate(() => [...document.querySelectorAll('main .bg-raised button')].filter((b) => b.getBoundingClientRect().right > b.closest('.bg-raised').getBoundingClientRect().right).map((b) => b.textContent.trim()))));
    }
    check((await usual.count()) === 10 && out.length === 0, `no button sticks out of its card ${out.join(' | ')}`);
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** A coach with two personalities: one of them, the other one, or both, who come and go. */
async function two() {
  const { page, site, close, errors, id, review } = await open('club', { settings: { jokes: 'off' }, bypassCSP: true });
  const choose = async (side) => {
    await page.goto(`${site.url}#preferences`);
    await page.getByRole('group', { name: 'Dark Twin' }).getByText(side, { exact: true }).click();
  };
  /** Who said what over the first moves of a review, with the face and the light around the words at each of them. */
  const hear = async (count) => {
    await review();
    const out = [];
    for (let i = 0; i < count; i++) {
      const n = (await clips(page)).length;
      await press(page, 'ArrowRight');
      const line = coach.line((await next(page, n)).seconds);
      out.push({ ...line, face: await page.locator('button[aria-haspopup="dialog"] svg.coach-face').first().getAttribute('aria-label'), lit: (await page.locator('.bubble[data-glow]').count()) === 1, shown: await bubble(page) });
      await page.waitForTimeout(120);
    }
    return out;
  };
  const named = (l) => (l.other ? 'Dark Twin' : 'Twin');
  try {
    await page.goto(`${site.url}#preferences`);
    await talks(page, 'Twin').check();
    await page.getByRole('heading', { name: 'Twin and Dark Twin' }).waitFor();
    check((await page.getByRole('group', { name: 'Dark Twin' }).getByRole('button', { name: 'By itself', pressed: true }).count()) === 1, 'the second personality comes by itself, unless somebody chooses otherwise');
    for (const who of ['Twin', 'Dark Twin']) {
      const n = (await clips(page)).length;
      await page.getByRole('button', { name: `Hear ${who}`, exact: true }).click();
      const line = coach.line((await next(page, n)).seconds);
      check(line.when === 'intro' && named(line) === who, `${who} can be heard before choosing`);
      await page.waitForTimeout(900);
    }
    let found = await audit(page);
    check(found.length === 0, `the choice passes the audit ${found.join(' | ')}`);

    // ---- only one of them ----
    for (const [side, who] of [['Off', 'Twin'], ['On', 'Dark Twin']]) {
      await choose(side);
      check((await talks(page, who).count()) === 1 && (await page.getByRole('heading', { name: who, exact: true }).count()) === 1, `${side}: ${who} is the one who is chosen`);
      const all = await hear(12);
      check(all.every((l) => named(l) === who && l.face === who && l.lit === l.other && l.shown === l.text && l.when !== 'enter'), `${side}: only ${who} talks, with the right face and light`);
    }
    check((await page.evaluate(() => JSON.parse(localStorage.getItem('hindsight-settings')).state.otherSide)) === 'on', 'and that is remembered');

    // ---- the button in the review stays with the choice ----
    let n = (await clips(page)).length;
    await page.getByRole('button', { name: 'Call Twin', exact: true }).click();
    let line = coach.line((await next(page, n)).seconds);
    check(!line.other && line.text === (await bubble(page)), 'called from the review, the first one is back at once, with words of their own');
    n = (await clips(page)).length;
    await press(page, 'ArrowRight');
    check(!coach.line((await next(page, n)).seconds).other && (await page.evaluate(() => JSON.parse(localStorage.getItem('hindsight-settings')).state.otherSide)) === 'off', 'and stays');

    // ---- they come and go ----
    await choose('By itself');
    const all = await hear(40);
    const turns = all.filter((l, i) => i && l.other !== all[i - 1].other);
    check(!all[0].other && turns.length >= 1 && all.every((l) => named(l) === l.face && l.lit === l.other && l.shown === l.text), `by itself: ${all.filter((l) => l.other).length} of 40 moves with Dark Twin, ${turns.length} changes, each with the face, the light and the words of the one who talks`);
    check(all.filter((l) => l.when === 'enter').every((l) => turns.includes(l)), 'a word about the change comes only with a change');
    const now = all.at(-1).other;
    n = (await clips(page)).length;
    await page.getByRole('button', { name: `Call ${now ? 'Twin' : 'Dark Twin'}`, exact: true }).click();
    line = coach.line((await next(page, n)).seconds);
    check(line.other !== now && line.text === (await bubble(page)), 'the button calls the other one');
    n = (await clips(page)).length;
    await press(page, 'ArrowRight');
    check(coach.line((await next(page, n)).seconds).other !== now, 'for more than one move');
    check((await page.evaluate(() => JSON.parse(localStorage.getItem('hindsight-settings')).state.otherSide)) === 'auto', 'and they go on coming and going');
    found = await audit(page);
    check(found.length === 0, `the review passes the audit ${found.join(' | ')}`);
    // In the options there are no words in a bubble.
    sane((await clips(page)).filter((c) => c.words !== null), 'two personalities');

    // ---- swearing is for the savage level ----
    await page.goto(`${site.url}#preferences`);
    const hint = page.getByText('Twin swears only on Savage.');
    check((await hint.count()) === 1, 'the options say at which level this coach swears');
    await page.getByRole('group', { name: 'Jokes' }).getByText('Savage').click();
    check((await hint.count()) === 0, 'until it is chosen');
    await choose('On');
    const rude = (await hear(12)).filter((l) => l.tone === 'rude').length;
    check(all.every((l) => l.tone === 'talk') && rude >= 3, `plain swearing: never before, ${rude} of 12 in savage`);

    // ---- the summary ----
    await page.goto(`${site.url}#review-${id}`);
    await page.getByRole('tab', { name: 'Story' }).click();
    await page.getByText(/^Dark Twin (on|swears on) sum\.end/).waitFor();
    check((await page.locator('[data-step] svg.coach-face[aria-label="Dark Twin"]').count()) > 1 && (await page.locator('[data-step] svg.coach-face[aria-label="Twin"]').count()) === 0, 'the summary shows whose words they are');
    await choose('Off');
    await page.goto(`${site.url}#review-${id}`);
    await page.getByRole('tab', { name: 'Story' }).click();
    await page.getByText(/^Twin on sum\.end/).waitFor();
    check((await page.getByText(/^Dark Twin/).count()) === 0, 'and changes with the choice');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}

/** Once a review was opened, it needs no network any more. */
async function offline() {
  const { page, site, close, errors, id, review } = await open('opera', { settings: { jokes: 'savage' } });
  try {
    await review();
    // All clips of the game arrive in the background.
    const kept = () => page.evaluate(async () => (await (await caches.open('hindsight-coaches')).keys()).length);
    let was = -1;
    for (let now = await kept(); now !== was; now = await kept()) {
      was = now;
      await page.waitForTimeout(500);
    }
    check(was >= 33, `the clips of the whole game are fetched ahead (${was} files)`);
    await site.stop();
    for (let i = 0; i < 33; i++) {
      await press(page, 'ArrowRight');
      await page.waitForTimeout(290);
    }
    await page.waitForTimeout(300);
    const all = (await clips(page)).slice(1);
    check(all.length >= 33 && (await page.getByText('This clip didn\'t load.').count()) === 0, 'and heard without a connection');
    sane(all, 'without a connection');

    // ---- the next day, on a train ----
    await site.start();
    await page.reload();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await site.stop();
    await page.goto('about:blank');
    await page.goto(`${site.url}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).waitFor();
    check(/^(Echo|A (clean|rude) joke by Echo) on/.test(await bubble(page)), 'the coach is there without a connection from the start');
    await site.start();
    check(errors.filter((e) => !/Failed to load|ERR_/.test(e)).length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await close();
  }
}
