import { BASE, check, launch, tap } from './lib.mjs';

export default async function () {
  const { browser, page, errors } = await launch();
  try {
    await page.goto(BASE + '#analysis');
    await page.getByText(/Depth \d+/).waitFor({ timeout: 15_000 });
    const lines = page.getByRole('list', { name: 'Engine lines' }).getByRole('listitem');
    check((await lines.count()) === 3, 'three engine lines');
    await lines.first().getByRole('button').nth(1).click();
    check((await page.locator('[aria-current=step]').count()) === 1, 'clicking a line plays it on the board');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await tap(page, 'b1');
    await tap(page, 'a3');
    await page.getByText('Na3').first().waitFor();
    check(true, 'a different move becomes a variation');
    const played = () => page.locator('[aria-current=step]').innerText();
    await page.getByRole('button', { name: 'Make main line' }).click();
    check(!(await page.getByRole('button', { name: 'Make main line' }).isVisible()) && /a3/.test(await played()), 'a variation can become the main line');
    await page.getByRole('button', { name: 'Delete from here' }).click();
    check(!(await page.getByRole('button', { name: /Na3/ }).isVisible()), 'and moves can be deleted');
    await tap(page, 'g1');
    await tap(page, 'f3');
    await page.getByRole('button', { name: 'Play from here' }).click();
    await page.getByRole('heading', { name: 'Play the computer' }).waitFor();
    check(await page.getByText('Starting from your position').isVisible(), 'the computer takes over any position');
    await page.goBack();
    await page.locator('#fen').fill('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    await page.keyboard.press('Enter');
    await page.getByText(/game is over here/).waitFor();
    check(true, 'stalemate is recognised without the engine');
    await page.locator('#fen').fill('7k/8/8/8/8/8/8/7 w - -');
    await page.keyboard.press('Enter');
    check((await page.getByRole('alert').innerText()).includes("can't be used"), 'a bad FEN is explained');
    await page.locator('#fen').fill('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
    await page.keyboard.press('Enter');
    await page.getByRole('list', { name: 'Engine lines' }).getByText('M1', { exact: true }).waitFor({ timeout: 10_000 });
    check(true, 'mate scores are shown as mates');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
