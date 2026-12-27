// Exports, typed moves, the shortcut list, and taking your data along.
import { readFileSync } from 'node:fs';
import { BASE, check, launch, seed } from './lib.mjs';

const saved = async (page, click) => {
  const [file] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: file.suggestedFilename(), path: await file.path(), bytes: readFileSync(await file.path()) };
};

export default async function () {
  const { browser, page, errors } = await launch({ settings: { animation: 'off', preset: 'fast' } });
  try {
    const id = await seed(page, 'trap');
    const button = (name) => page.getByRole('button', { name, exact: true });
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('tab', { name: 'Report' }).waitFor();

    // ---- picture ----
    await page.keyboard.press('s');
    const dialog = page.getByRole('dialog', { name: 'Share' });
    const size = () => dialog.locator('img').evaluate((i) => (i.complete ? [i.naturalWidth, i.naturalHeight] : null));
    await dialog.locator('img').waitFor();
    check(String(await size()) === '1600,900', 'the review picture is drawn');
    await button('Tall').click();
    await page.waitForFunction(() => document.querySelector('dialog img')?.naturalHeight === 1350);
    const png = await saved(page, () => button('Download').click());
    check(png.name.endsWith('.png') && png.bytes.subarray(1, 4).toString() === 'PNG' && png.bytes.length > 60_000, `it saves as ${png.name}`);

    // ---- GIF ----
    await page.getByRole('tab', { name: 'GIF' }).click();
    await button('Top 3').click();
    await button('Make the GIF').click();
    await dialog.locator('figure img').waitFor({ timeout: 20_000 });
    const gif = await saved(page, () => button('Download').click());
    check(gif.bytes.subarray(0, 6).toString() === 'GIF89a' && gif.bytes.length < 1_500_000, `the GIF takes ${Math.round(gif.bytes.length / 1024)} KB`);
    await button('Fast').click();
    check(await button('Make the GIF').isVisible(), 'changing an option offers a new GIF');

    // ---- PGN ----
    await page.getByRole('tab', { name: 'PGN' }).click();
    const text = page.getByLabel('PGN of this game');
    check(/\[%eval [^\]]+\]/.test(await text.inputValue()) && /\$[1-6] /.test(await text.inputValue()), 'the PGN carries symbols and evaluations');
    const pgn = await saved(page, () => button('Download').click());
    await page.getByLabel(/^Evaluations/).uncheck();
    await page.getByLabel(/^Coach comments/).uncheck();
    check(!/%eval|Let us/.test(await text.inputValue()), 'and leaves out what is switched off');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // ---- keyboard ----
    await page.keyboard.press('?');
    const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    check((await list.locator('kbd').count()) > 30 && (await list.getByRole('heading', { level: 3 }).first().textContent()) === 'Review', 'the ? key lists every shortcut, this screen first');
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
    await page.goto(`${BASE}#analysis`);
    await page.locator('.board').waitFor();
    await page.keyboard.press('m');
    await page.keyboard.type('Nf6');
    await page.keyboard.press('Enter');
    check(await page.getByText('Nf6 is not a legal move here').isVisible(), 'a typed move that is not legal is explained');
    await page.keyboard.press('Control+A');
    for (const move of ['e4', 'e5', 'nf3', 'Nc6', 'bb5']) {
      await page.keyboard.type(move);
      await page.keyboard.press('Enter');
    }
    check(await page.getByText('White bishop f1 to b5').count() === 1, 'moves can be typed one after another, and are read out');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await page.getByText('Black knight b8 to c6').waitFor({ state: 'attached' });
    check(true, 'Escape gives the keys back to the board');

    // ---- the annotated file comes back as the same game ----
    await page.goto(`${BASE}#import`);
    await page.getByRole('tab', { name: 'Upload files' }).click();
    await page.locator('#pgn-files').setInputFiles(pgn.path);
    await button('Add 1 game').click();
    await page.waitForFunction(() => location.hash !== '#import');
    await page.goto(`${BASE}#preferences`);
    const facts = page.getByText(/^Everything stays in this browser/);
    await facts.waitFor();
    await page.waitForFunction(() => /You have \d+ games?, 1 review/.test(document.body.textContent));
    check(true, 'an exported game can be imported again');

    // ---- backup ----
    const before = (await facts.textContent()).match(/You have (.*?)(, using|\.)/)[1];
    const backup = await saved(page, () => button('Save a backup').click());
    check(/^hindsight-\d{4}-\d\d-\d\d\.json\.gz$/.test(backup.name), `a backup saves as ${backup.name}`);
    await button('Delete').click();
    await button('Delete everything').click();
    await page.getByText('Everything was deleted.').waitFor();
    await page.waitForFunction(() => /0 games, 0 reviews, 0 puzzles from your games and 0 puzzle results/.test(document.body.textContent));
    check(true, 'everything can be deleted');
    await page.locator('#backup-file').setInputFiles(backup.path);
    await page.getByRole('dialog', { name: 'Restore this backup?' }).waitFor();
    await button('Restore').click();
    await page.getByText(/^Restored \d+ games? and 1 review\.$/).waitFor();
    await page.waitForFunction((want) => document.body.textContent.includes(`You have ${want}`), before);
    check(true, `and restored: ${before}`);
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('tab', { name: 'Report' }).waitFor();
    check(true, 'with its review');

    // ---- options survive, and can be reset ----
    await page.goto(`${BASE}#preferences`);
    const boards = () => page.getByRole('tab', { name: 'Board', exact: true }).click();
    await boards();
    await button('Walnut').click();
    await page.reload();
    await boards();
    check((await button('Walnut').getAttribute('aria-pressed')) === 'true', 'options are kept');
    await button('Reset all options').click();
    check((await button('Dark wood').getAttribute('aria-pressed')) === 'true', 'and can be put back');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
