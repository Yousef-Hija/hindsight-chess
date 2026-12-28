import { BASE, check, launch, tap } from './lib.mjs';

export default async function () {
  const { browser, page, errors } = await launch();
  try {
    await page.goto(BASE + '#play');
    await page.getByRole('button', { name: 'Just the computer' }).click();
    await page.locator('#strength').fill('800');
    await page.getByRole('button', { name: 'No clock' }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    const reply = async (n) => page.waitForFunction((k) => document.querySelectorAll('ol[aria-label=Moves] .sr-only').length >= k, n, { timeout: 20_000 });
    await tap(page, 'e2');
    await tap(page, 'e4');
    await reply(2);
    check(true, 'the computer answers');
    await page.reload();
    await reply(2);
    check(true, 'the game survives a reload');
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForFunction(() => !document.querySelector('ol[aria-label=Moves] li'));
    check(true, 'undo takes back both moves');
    await tap(page, 'd2');
    await tap(page, 'd4');
    await reply(2);
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Review this game' }).click();
    await page.getByRole('heading', { name: /Review this game|Reviewing this game/ }).waitFor();
    check(page.url().includes('#review-'), 'the finished game opens in review');

    // The other side, with a clock.
    await page.goto(`${BASE}#play`);
    await page.getByRole('button', { name: 'New game' }).last().click();
    await page.getByRole('button', { name: 'Black' }).click();
    await page.getByRole('button', { name: '3+2' }).click();
    await page.getByRole('button', { name: 'Start game' }).click();
    await reply(1);
    await page.getByText(/2:59$/).first().waitFor();
    check(true, 'with Black the computer starts, and the clocks run');
    // Seen from the other side of the board.
    await tap(page, 'e7', 'b');
    await tap(page, 'e6', 'b');
    await reply(3);
    check(true, 'and the board is turned around');
    await page.getByRole('button', { name: 'Draw' }).click();
    await page.getByRole('status').getByText(/draw/i).waitFor();
    check(true, 'a draw offer gets an answer');
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('button', { name: 'Keep playing' }).click();
    check(await page.getByRole('button', { name: 'Undo' }).isVisible(), 'resigning can be taken back');
    check((await page.locator('.bubble').count()) === 0, 'and the plain computer keeps quiet');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
