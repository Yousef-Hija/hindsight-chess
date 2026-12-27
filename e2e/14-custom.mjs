// Everything about the look can be changed beside the board, shows at once, is kept, and can be put back.
import { BASE, check, drag, fixture, launch, seed, square } from './lib.mjs';

const { game, review } = fixture('trap');

export default async function () {
  await Promise.all([options(), migration()]);
}

async function options() {
  const { browser, page, errors } = await launch({ settings: { animation: 'off', sound: false } });
  try {
    const id = await seed(page, 'trap');
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    // A knight move in the opening, so the badge is a book.
    const ply = game.moves.findIndex((m) => m.san.startsWith('N')) + 1;
    for (let i = 1; i < ply; i++) await page.keyboard.press('ArrowRight');
    const dialog = page.getByRole('dialog', { name: 'Board, pieces and labels' });
    /** Styles arrive with the next frame, even without animation. */
    const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const open = async (tab) => {
      if (!(await dialog.isVisible())) await page.getByRole('button', { name: 'Change the look' }).filter({ visible: true }).click();
      await dialog.getByRole('tab', { name: tab, exact: true }).click();
    };
    const pick = async (name) => { await dialog.getByRole('button', { name, exact: true }).click(); await drawn(); };
    // The board of the review, behind the dialog.
    const board = page.locator('main .board:not(dialog *)');
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hindsight-settings')).state);
    const look = async () => { await drawn(); return board.evaluate((b) => { const s = getComputedStyle(b); return decodeURIComponent(s.backgroundImage) + s.backgroundBlendMode; }); };
    const root = async (name) => { await drawn(); return page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name); };

    // ---- themes ----
    await open('Themes');
    const before = await look();
    check(/#c8ab77/.test(before) && /boards\/wood\.webp/.test(before) && /overlay/.test(before), 'the app starts with a wooden board');
    check((await dialog.getByRole('button', { name: 'Dark wood' }).getAttribute('aria-pressed')) === 'true', 'and says so');
    await pick('Green');
    check(/#ebecd0/.test(await look()) && !/webp/.test(await look()), 'a theme changes the board behind the dialog at once');
    check((await board.locator('.piece use').first().getAttribute('href')).startsWith('#modern-'), 'and the pieces');

    // ---- board ----
    await open('Board');
    await dialog.getByLabel('Light squares').fill('#ffeedd');
    await dialog.getByLabel('Dark squares').fill('#336699');
    await dialog.getByLabel('Surface').selectOption('marble');
    const own = await look();
    check(/#ffeedd/.test(own) && /#336699/.test(own) && /marble\.webp/.test(own), 'a board can have any two colours and any surface');
    check((await dialog.getByRole('button', { name: 'Your own' }).getAttribute('aria-pressed')) === 'true', 'and becomes the chosen one');
    await pick('Beside it');
    const outside = await page.evaluate(() => { const b = document.querySelector('main .board:not(dialog *)'); return [b.querySelector('.board-coords span[data-axis=rank]').getBoundingClientRect().right, b.getBoundingClientRect().left]; });
    check(outside[0] <= outside[1] + 1, `coordinates can stand beside the board (${outside.map(Math.round).join(' and ')})`);
    await pick('Off');
    check(await board.locator('.board-coords').count() === 0, 'or go away');

    // ---- pieces ----
    await open('Pieces');
    await pick('Neon');
    check((await board.locator('.piece use').first().getAttribute('href')).startsWith('#neon-'), 'every set of pieces can be chosen');
    const view = await board.locator('.piece').first().getAttribute('viewBox');
    await pick('Large');
    check((await board.locator('.piece').first().getAttribute('viewBox')) !== view, 'and their size');
    const move = page.locator('ol[aria-label=Moves] [aria-current=step]');
    check(await move.locator('svg').count() > 0 && !/N/.test(await move.locator('[aria-hidden=true]').first().innerText()), 'moves are written with pictures of the pieces');
    await pick('Letters');
    check(/N/.test(await move.locator('[aria-hidden=true]').first().innerText()), 'or with letters');

    // ---- labels ----
    await open('Labels');
    const badge = board.locator('.board-badge');
    const shape = await badge.innerHTML();
    await pick('Square');
    check((await badge.innerHTML()) !== shape, 'badges can have another shape');
    const color = await root('--label-book');
    await pick('Colour-blind friendly');
    check((await root('--label-book')) !== color, 'and other colours');
    await dialog.getByLabel('Colour of Book').fill('#ff00aa');
    check((await root('--label-book')) === '#ff00aa', 'down to a colour of your own for each label');
    await pick('Special moves and errors');
    check(review.moves[ply - 1].label === 'book' && await badge.count() === 0, 'badges can be kept to the moves that stand out');
    await pick('Every move');
    check(await badge.count() === 1, 'or shown on every move');

    // ---- page ----
    await open('Page');
    const [accent, ground] = [await root('--accent'), await root('--ground')];
    await pick('Light');
    check((await root('--ground')) !== ground, 'the page can be light');
    await dialog.getByRole('button', { name: 'Purple', exact: true }).click();
    check((await root('--accent')) !== accent, 'buttons can have another colour');
    await pick('Wood');
    check((await page.evaluate(() => document.documentElement.dataset.backdrop)) === 'wood' && /wood/.test(await page.evaluate(() => getComputedStyle(document.querySelector('.backdrop')).backgroundImage)), 'and the page another background');

    // ---- the last move, and arrows ----
    await open('Board');
    await dialog.getByRole('group', { name: 'Arrows you draw' }).getByRole('button', { name: 'Red' }).click();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    const [a, b] = [await square(page, 'c3'), await square(page, 'e5')];
    const count = await board.locator('.board-arrows path').count();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up({ button: 'right' });
    check(await board.locator('.board-arrows path').count() === count + 1 && (await board.locator('.board-arrows path').last().getAttribute('fill')) === '#eb6150', 'arrows are drawn in the chosen colour');

    // ---- kept, and put back ----
    const chosen = await saved();
    await page.reload();
    await board.waitFor();
    check(JSON.stringify(await saved()) === JSON.stringify(chosen) && /#ffeedd/.test(await look()), 'the look is kept');
    await open('Themes');
    await pick('Reset the look');
    check((await look()) === before && (await root('--ground')) === ground && (await root('--label-book')) === color, 'one button puts it back');
    await pick('Undo the reset');
    check(/#ffeedd/.test(await look()) && (await root('--label-book')) === '#ff00aa', 'and another undoes that');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // ---- the same choices, everywhere ----
    await page.goto(`${BASE}#analysis`);
    await board.waitFor();
    check(/#ffeedd/.test(await look()), 'every board of the app follows');
    await drag(page, 'e2', 'e4');
    check((await board.locator('.piece use').first().getAttribute('href')).startsWith('#neon-'), 'with its pieces');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** Someone who used the first version keeps what they chose, and sees the new look where they chose nothing. */
async function migration() {
  const { browser, context, page, errors } = await launch({ dark: false });
  const start = async (state) => {
    await page.goto(BASE);
    await page.evaluate((s) => localStorage.setItem('hindsight-settings', JSON.stringify({ state: s, version: 1 })), state);
    await page.reload();
    await page.getByRole('navigation', { name: 'Main' }).waitFor();
    return page.evaluate(() => ({ mode: getComputedStyle(document.documentElement).colorScheme, state: JSON.parse(localStorage.getItem('hindsight-settings')).state }));
  };
  try {
    const usual = await start({ theme: 'system', board: 'slate', pieces: 'club', coordinates: true, coach: 'sable', usernames: ['Ann'] });
    check(usual.mode === 'dark', 'the first version ends up dark, even on a light device');
    await page.goto(`${BASE}#analysis`);
    await page.locator('main .board .piece').first().waitFor();
    check((await page.locator('main .board .piece use').first().getAttribute('href')).startsWith('#classic-'), 'with the new board and pieces');
    const picked = await start({ theme: 'light', board: 'harbor', pieces: 'print', coordinates: false });
    check(picked.mode === 'light', 'a chosen theme stays');
    await page.goto(`${BASE}#analysis`);
    await page.locator('main .board .piece').first().waitFor();
    check((await page.locator('main .board .piece use').first().getAttribute('href')).startsWith('#print-') && await page.locator('main .board-coords').count() === 0, 'and so do chosen pieces and hidden coordinates');
    // The page is painted in the right mode before the app has loaded.
    await page.evaluate(() => localStorage.setItem('hindsight-settings', JSON.stringify({ state: { theme: 'system' }, version: 1 })));
    await context.route(/main\.tsx|assets\/index-.*\.js/, (r) => r.abort());
    await page.reload();
    check((await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)) === 'dark', 'without a flash of the old one');
    const mine = errors.filter((e) => !/ERR_FAILED/.test(e));
    check(!mine.length, `no page errors ${mine.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
