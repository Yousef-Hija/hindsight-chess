import { BASE, check, drag, importPgn, launch, SHOTS, square, tap } from './lib.mjs';

const PGN = `[Event "Club blitz"]
[White "Ana"]
[Black "Bo"]
[Result "1-0"]
[WhiteElo "1410"]
[BlackElo "1388"]
[TimeControl "180+2"]
[Date "2025.02.11"]

1. e4 {[%clk 0:03:01]} e5 {[%clk 0:03:00]} 2. Nf3 {[%clk 0:02:59]} Nc6 {[%clk 0:02:55]} 3. Bc4 {[%clk 0:02:58]} Nd4 {[%clk 0:02:41]} 4. Nxe5 {[%clk 0:02:31]} Qg5 {[%clk 0:02:40]} 5. Bxf7+ {[%clk 0:02:20]} Ke7 {[%clk 0:02:33]} 6. O-O {[%clk 0:02:11]} Qxe5 {[%clk 0:02:30]} 1-0`;

export default async function () {
  const { browser, page, errors } = await launch();
  await page.goto(BASE);
  await page.getByRole('heading', { name: 'Look at your chess games again' }).waitFor();
  await importPgn(page, PGN);
  await page.locator('.board .piece').first().waitFor();
  check((await page.locator('.board .piece').count()) === 32, 'opens the game at the start position');
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  check((await page.locator('.board .piece').count()) === 31, 'arrow keys step through the game and captures disappear');
  check((await page.locator('[aria-current=step]').innerText()).includes('xe5'), 'move list follows');
  await page.screenshot({ path: `${SHOTS}/01-viewer.png` });
  // Leave the game with a drag, extend with taps, return.
  await drag(page, 'd8', 'f6');
  check(await page.getByRole('heading', { name: 'Your line' }).isVisible(), 'dragging a different move starts a side line');
  await tap(page, 'e5');
  await page.waitForTimeout(80);
  check((await page.locator('.board-target').count()) > 5, 'tapping a piece shows its legal moves');
  await tap(page, 'd3');
  const line = page.getByRole('region', { name: 'Your line' });
  const moves = async () => (await line.locator('.sr-only').allTextContents()).join(' ');
  check((await moves()).startsWith('Qf6 Nd3'), 'tapping a target plays the move');
  await drag(page, 'a7', 'a2');
  check(await line.locator('[aria-current=step] .sr-only').textContent() === 'Nd3', 'an illegal drop is rejected');
  await page.getByRole('button', { name: 'Return to game' }).click();
  check(!(await page.getByRole('heading', { name: 'Your line' }).isVisible()), 'returns to the game');
  // Playing the game's own move just steps forward.
  await drag(page, 'd8', 'g5');
  check((await page.locator('[aria-current=step]').innerText()).includes('g5'), 'playing the game move follows the game');
  // Right-drag draws an arrow.
  const a = await square(page, 'g1');
  const b = await square(page, 'f3');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(b.x, b.y);
  await page.mouse.up({ button: 'right' });
  check((await page.locator('.board-arrows path').count()) === 1, 'right-drag draws an arrow');
  // Promotion.
  await importPgn(page, '[FEN "8/P6k/8/8/8/8/7K/8 w - - 0 1"]\n\n1. a8=Q Kg6 *');
  await page.locator('.board .piece').first().waitFor();
  await drag(page, 'a7', 'a8');
  await page.getByRole('button', { name: 'Promote to Knight' }).click();
  check((await moves()).startsWith('a8=N'), 'promotion picker offers every piece');
  await page.goto(BASE + '#games');
  await page.locator('li.panel').first().waitFor();
  check((await page.locator('li.panel').count()) === 2, 'both games are in the library');
  await page.reload();
  await page.locator('li.panel').first().waitFor();
  check((await page.locator('li.panel').count()) === 2, 'games survive a reload');
  await page.screenshot({ path: `${SHOTS}/01-library.png` });
  await page.goto(BASE + '#preferences');
  await page.getByText('Your usernames').waitFor();
  await page.screenshot({ path: `${SHOTS}/01-options.png` });
  await page.goto(BASE + '#import');
  await page.getByRole('tab', { name: 'Chess.com' }).click();
  await page.screenshot({ path: `${SHOTS}/01-import.png` });
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
  await browser.close();
}
