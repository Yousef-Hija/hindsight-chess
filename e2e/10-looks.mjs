// Themes, boards, piece sets, safe areas and reduced motion.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BASE, SHOTS, check, drag, launch, seed } from './lib.mjs';

const BOARDS = [
  'wood', 'green', 'walnut', 'maple', 'rosewood', 'brown', 'tournament', 'blue', 'marble', 'stone', 'metal', 'glass', 'ice', 'sky', 'parchment', 'sand',
  'orange', 'coral', 'red', 'pink', 'purple', 'slate', 'midnight', 'arcade', 'checkers', 'newspaper', 'contrast',
];
const SETS = ['classic', 'modern', 'wood', 'marble', 'glass', 'ice', 'metal', 'candy', 'neon', 'pixel', 'club', 'print', 'block'];
/** Every board with the usual pieces, and every other set on the green board. */
const PAIRS = [...BOARDS.map((b) => [b, SETS[0]]), ...SETS.slice(1).map((s) => ['green', s])];

async function themes() {
  const { browser, context, page, errors } = await launch({ settings: { animation: 'off' } });
  const save = (patch) => page.evaluate((p) => {
    const s = JSON.parse(localStorage.getItem('hindsight-settings'));
    localStorage.setItem('hindsight-settings', JSON.stringify({ ...s, state: { ...s.state, ...p } }));
  }, patch);
  try {
    await page.goto(BASE);
    const wrong = [];
    for (const reader of ['system', 'dark', 'light']) {
      await save({ theme: reader });
      await page.reload();
      await page.getByRole('navigation', { name: 'Main' }).waitFor();
      for (const device of ['dark', 'light']) {
        await page.emulateMedia({ colorScheme: device });
        for (const host of [null, 'dark', 'light']) {
          const got = await page.evaluate((h) => {
            if (h) document.documentElement.dataset.theme = h;
            else delete document.documentElement.dataset.theme;
            const root = getComputedStyle(document.documentElement);
            return { scheme: root.colorScheme, ground: root.getPropertyValue('--ground').trim() };
          }, host);
          const want = reader !== 'system' ? reader : host ?? device;
          if (got.scheme !== want || got.ground !== (want === 'dark' ? '#302e2b' : '#ebe9e6')) wrong.push([reader, host, device, got.scheme].join('/'));
        }
      }
    }
    check(!wrong.length, `the reader's theme wins over a host page, and that over the device ${wrong.join(' ')}`);
    await context.route(/main\.tsx|assets\/index-.*\.js/, (r) => r.abort());
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    check((await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme + document.documentElement.dataset.mode)).endsWith('light'), 'the theme is set before the app has loaded');
    await context.unroute(/main\.tsx|assets\/index-.*\.js/);
    const mine = errors.filter((e) => !/ERR_FAILED/.test(e));
    check(!mine.length, `no page errors ${mine.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

async function boards() {
  const { browser, page, errors } = await launch({ width: 1000, height: 760, settings: { animation: 'off', sound: false } });
  try {
    const id = await seed(page, 'trap');
    const seen = new Map();
    mkdirSync(SHOTS, { recursive: true });
    for (const [board, pieces] of PAIRS) {
      await page.evaluate(([b, p]) => {
        const s = JSON.parse(localStorage.getItem('hindsight-settings'));
        localStorage.setItem('hindsight-settings', JSON.stringify({ ...s, state: { ...s.state, board: b, pieces: p } }));
      }, [board, pieces]);
      await page.goto('about:blank');
      await page.goto(`${BASE}#review-${id}`);
      await page.getByRole('button', { name: 'Start Review' }).click();
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
      const image = await page.locator('.board').screenshot();
      if (board === BOARDS[0] && pieces === SETS[0]) {
        await page.waitForTimeout(500);
        check(image.equals(await page.locator('.board').screenshot()), 'with animation off, the board is at rest at once');
      }
      writeFileSync(`${SHOTS}/look-${board}-${pieces}.png`, image);
      seen.set(createHash('sha256').update(image).digest('hex'), `${board}/${pieces}`);
    }
    check(seen.size === PAIRS.length, `${BOARDS.length} boards and ${SETS.length} piece sets, all different`);
    check(!errors.length, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

async function phone() {
  const { browser, context, page, errors } = await launch({ width: 390, height: 844, mobile: true, reducedMotion: 'reduce', settings: { animation: 'slow' } });
  try {
    const id = await seed(page, 'trap');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } });
    await page.goto(`${BASE}#games`);
    const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
    const main = await page.locator('main').boundingBox();
    check(Math.round(nav.y + nav.height) === 844 - 34 && Math.round(main.y) === 47, 'the app stays clear of the notch and the home bar');
    await page.goto(`${BASE}#review-${id}`);
    const walk = await page.getByRole('button', { name: 'Start Review' }).boundingBox();
    check(walk.y + walk.height <= 844 - 34, 'the buttons of a review do as well');
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
    const slow = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => {
      const s = getComputedStyle(e);
      const longest = (v) => Math.max(...v.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 1 : 1000)));
      return longest(s.transitionDuration) > 1 || longest(s.animationDuration) > 1;
    }).map((e) => e.className.toString().slice(0, 60)));
    check(!slow.length, `nothing moves when the device asks for less motion ${[...new Set(slow)].slice(0, 5).join(' | ')}`);
    check(!errors.length, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** On every window size, the board, both clocks and the buttons below the panel are in view at once, and nothing overlaps. */
async function sizes() {
  const { browser, page, errors } = await launch({ settings: { animation: 'off', evalBar: true } });
  try {
    const id = await seed(page, 'trap');
    const bad = [];
    for (const [width, height] of [[844, 390], [667, 331], [740, 360], [1280, 560], [1280, 720], [1366, 768], [1920, 1080], [2560, 1300]]) {
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      await page.goto(`${BASE}#review-${id}`);
      await page.getByRole('tab', { name: 'Moves' }).click();
      const seen = await page.evaluate(() => {
        const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
        const main = document.querySelector('main');
        const nav = document.querySelector('nav');
        return { board: box(document.querySelector('.board')), panel: box(document.querySelector('main section')), controls: box(document.querySelector('[aria-label="Move through the game"]')), scroll: main.scrollHeight - main.clientHeight, menu: nav.scrollHeight - nav.clientHeight };
      });
      const { board, panel, controls } = seen;
      const why = [
        board.y < 0 || board.b + 44 > height ? 'the board does not fit' : '',
        board.r > panel.x || panel.r > width ? 'the panel is not beside the board' : '',
        controls.b > height || controls.y < 0 ? 'the buttons are out of view' : '',
        seen.scroll > 0 ? `the page scrolls by ${seen.scroll}` : '',
        seen.menu > 0 ? `the menu scrolls by ${seen.menu}` : '',
        (board.b - board.y) / height < 0.64 ? `the board takes only ${Math.round((100 * (board.b - board.y)) / height)}% of the height` : '',
      ].filter(Boolean);
      if (why.length) bad.push(`${width}x${height}: ${why.join(', ')}`);
    }
    check(!bad.length, `the board and the panel share every window from a sideways phone up ${bad.join('; ')}`);
    check(!errors.length, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** On phones and tablets held upright, with what their browsers leave for the page, the coach's words are in view together with the board and the buttons. */
async function upright() {
  const { browser, page, errors } = await launch({ width: 390, height: 664, mobile: true, settings: { animation: 'off', evalBar: true } });
  try {
    const id = await seed(page, 'trap');
    const bad = [];
    for (const [width, height] of [[390, 664], [375, 553], [360, 640], [412, 740], [430, 932], [768, 954], [820, 1106]]) {
      const wrong = (why) => bad.push(`${width}x${height}: ${why}`);
      /** Whether the bubble with the coach's words, and a button, are where they can be read and tapped. */
      const look = (name) => page.evaluate((button) => {
        const box = (e) => e?.getBoundingClientRect();
        const main = box(document.querySelector('main'));
        const [words, foot, board] = [box(document.querySelector('.bubble')), box([...document.querySelectorAll('button')].find((b) => (b.ariaLabel ?? b.textContent) === button)), box(document.querySelector('.board'))];
        const dock = box(document.querySelector('.dock'));
        return { readable: Boolean(words && foot) && words.top >= main.top && words.bottom <= foot.top && foot.bottom <= main.bottom, board: board && board.top >= main.top, covered: board && dock ? Math.max(0, board.bottom - dock.top) / (board.height / 8) : 0 };
      }, name);
      await page.setViewportSize({ width, height });
      await page.goto('about:blank');
      await page.goto(`${BASE}#review-${id}`);
      await page.getByRole('button', { name: 'Start Review' }).waitFor();
      let seen = await look('Start Review');
      if (!seen.readable || seen.board !== undefined) wrong('the report doesn\'t begin with the coach');
      await page.getByRole('button', { name: 'Start Review' }).tap();
      const moves = await page.evaluate(() => document.querySelectorAll('ol[aria-label="Moves"] button').length);
      let [unread, hidden, most] = [0, 0, 0];
      for (let i = 1; i <= moves; i++) {
        seen = await look('Next move');
        if (!seen.readable) unread++;
        if (!seen.board) hidden++;
        most = Math.max(most, seen.covered);
        if (i < moves) await page.keyboard.press('ArrowRight');
      }
      if (unread || hidden) wrong(`of ${moves} comments ${unread} can't be read, and the board begins out of view at ${hidden}`);
      if (most > 2.5) wrong(`the words cover ${most.toFixed(1)} rows of the board`);
      // Moves are chosen below the board as well. Then it comes back into view.
      const atBoard = () => page.waitForFunction(() => document.querySelector('.board').getBoundingClientRect().top >= document.querySelector('main').getBoundingClientRect().top, null, { timeout: 2000 }).then(() => true, () => false);
      await page.evaluate(() => document.querySelector('main').scrollTo(0, 9999));
      await page.locator('ol[aria-label="Moves"] button').nth(21).tap();
      if (!(await atBoard())) wrong('a move picked in the list is out of view');
      const best = page.getByRole('button', { name: 'Show best line' });
      for (let i = 0; i < 30 && !(await best.count()); i++) await page.keyboard.press('ArrowRight');
      await best.tap();
      if (!(await atBoard())) wrong('the best line plays out of view');
      await page.getByRole('button', { name: 'Return to game' }).tap();
      await page.getByRole('button', { name: 'Back to the report' }).tap();
      if (!(await look('Start Review')).readable) wrong('the way back to the report doesn\'t show its beginning');
      for (const tab of ['Moments', 'Story']) {
        await page.getByRole('tab', { name: tab, exact: true }).tap();
        if (!(await look('Next move')).readable) wrong(`${tab}: the words are out of view`);
      }
      await page.getByRole('tab', { name: 'Report', exact: true }).tap();
      await page.getByRole('img', { name: /Evaluation graph/ }).tap();
      if (!(await look('Next move')).readable || !(await page.getByRole('tab', { name: 'Moves', exact: true }).getAttribute('aria-selected')).includes('true')) wrong('a tap on the graph doesn\'t show the move');
    }
    check(!bad.length, `on seven phones and tablets held upright, every comment is in view with the board and the buttons ${bad.join('; ')}`);
    // With so little height that words at the bottom would hide everything else, they stay in the panel.
    await page.setViewportSize({ width: 390, height: 420 });
    check((await page.locator('.dock').count()) === 0 && (await page.locator('section .bubble').count()) === 1, 'in a very low window nothing sticks to the bottom but the buttons');
    check(!errors.length, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

export default async function () {
  await Promise.all([themes(), boards(), phone(), sizes(), upright()]);
}
