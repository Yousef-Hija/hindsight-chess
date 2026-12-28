// The coaches: choosing one, hearing them, and playing against them.
import { BASE, check, fixture, launch, seed, tap } from './lib.mjs';

const NAMES = ['Marlow', 'Velvet', 'Rufus', 'Dash', 'Bravo', 'Ember', 'Nickel', 'Sable', 'Pip', 'Ledger'];

/** A stand-in for the browser's voices that writes down what it is asked to say. */
const listen = (page) => page.addInitScript(() => {
  window.__said = [];
  const fake = { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {}, speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 40); } };
  Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
});

export default async function () {
  await Promise.all([choosing(), playing()]);
}

async function choosing() {
  const { browser, page, errors } = await launch({ settings: { speech: true, voicePack: 'device' } });
  const said = () => page.evaluate(() => window.__said.splice(0).join(' '));
  const heard = (what) => page.waitForFunction((w) => window.__said.join(' ').includes(w), what);
  try {
    await listen(page);
    const id = await seed(page, 'trap');

    // ---- from the review ----
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('button', { name: 'Marlow, your coach. Choose another' }).click();
    const dialog = page.getByRole('dialog', { name: 'Your coach' });
    const coach = (name) => dialog.getByRole('radio', { name: new RegExp(`^${name}`) });
    await coach('Marlow').waitFor();
    check((await dialog.getByRole('radio').count()) === NAMES.length, 'the portrait in a review leads to all ten coaches');
    await said();
    for (const name of NAMES.slice(1)) {
      await coach(name).click();
      await heard(name);
    }
    check(true, 'each of them says hello with their name');
    await coach('Ledger').press('ArrowRight');
    check((await coach('Marlow').getAttribute('aria-checked')) === 'true', 'the arrow keys go around');
    await coach('Marlow').press('ArrowLeft');
    await coach('Ledger').press('ArrowUp');
    check((await coach('Ember').getAttribute('aria-checked')) === 'true' || (await coach('Bravo').getAttribute('aria-checked')) === 'true', 'and up and down');
    await coach('Velvet').click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Velvet, your coach. Choose another' }).waitFor();
    await page.waitForTimeout(1200);
    await said();
    await page.getByRole('button', { name: 'Start Review' }).click();
    await page.waitForFunction(() => window.__said.length > 0);
    check(true, 'the new coach goes on with the review');

    // ---- the story tells itself ----
    await page.getByRole('tab', { name: 'Story', exact: true }).click();
    const moves = await page.evaluate(async () => {
      const seen = new Set();
      for (let i = 0; i < 40; i++) { seen.add(document.querySelector('[data-now]')?.getAttribute('data-place')); await new Promise((r) => setTimeout(r, 100)); }
      return [...seen].filter(Boolean);
    });
    check(moves.length > 1, `the story is told part by part (${moves.join(', ')})`);
    await page.getByRole('button', { name: /^(Stop reading|Read the story aloud)$/ }).waitFor();

    // ---- options ----
    await page.goto(`${BASE}#preferences`);
    const options = page.getByRole('region', { name: 'Coach and voice' }).or(page.locator('section', { has: page.getByRole('heading', { name: 'Coach and voice' }) })).first();
    for (const place of ['Read comments aloud', 'Talk during a game', 'Talk in puzzles']) await options.getByRole('switch', { name: place }).waitFor();
    check(true, 'the coach has a switch for every place');
    await options.getByRole('switch', { name: 'Read comments aloud' }).uncheck();
    await said();
    await page.goto(`${BASE}#review-${id}`);
    await page.getByRole('button', { name: 'Start Review' }).click();
    await page.waitForTimeout(900);
    check((await said()) === '', 'and is quiet where it is switched off');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

async function playing() {
  const { browser, page, errors } = await launch({ settings: { speechPlay: true, voicePack: 'device', animation: 'off' } });
  const moves = (n) => page.waitForFunction((k) => document.querySelectorAll('ol[aria-label=Moves] [data-san]').length >= k, n, { timeout: 20_000 });
  const move = async (from, to, turned) => { await tap(page, from, turned); await tap(page, to, turned); };
  const bubble = page.locator('main .bubble').first();
  const button = (name) => page.getByRole('button', { name, exact: true });
  try {
    await listen(page);
    // ---- a challenge from the options ----
    await page.goto(`${BASE}#preferences`);
    await page.getByRole('radio', { name: /^Velvet/ }).click();
    await button('Play against Velvet').click();
    await page.getByRole('heading', { name: 'Play the computer' }).waitFor();
    check((await page.getByRole('radio', { name: /^Velvet/ }).getAttribute('aria-checked')) === 'true' && (await page.locator('output').innerText()) === 'Full strength', 'a coach can be challenged, and the kitten plays at full strength');
    await page.getByRole('radio', { name: /^Pip/ }).click();
    check((await page.locator('output').innerText()) === '500', 'every coach has a strength of their own');
    await page.locator('#strength').fill('700');
    check(await page.getByText('Pip usually plays at 500').isVisible(), 'which can be changed');
    await button('No clock').click();
    await button('Play Pip').click();
    const hello = await bubble.innerText();
    await page.waitForFunction((t) => window.__said.join(' ').includes(t.split(/[.!?]/)[0]), hello);
    check(hello.length > 5, `the opponent opens with a word: ${hello}`);

    // ---- the game ----
    await move('e2', 'e4');
    await moves(2);
    await page.reload();
    await moves(2);
    check(await page.getByRole('img', { name: 'Pip' }).first().isVisible(), 'the opponent is still there after a reload');
    const before = await bubble.innerText();
    await button('Undo').click();
    await page.waitForFunction(() => !document.querySelector('ol[aria-label=Moves] li'));
    check((await bubble.innerText()) !== before, 'taking a move back gets a remark');
    await move('g1', 'f3');
    await moves(2);
    // A queen for nothing, sooner or later.
    await move('e2', 'e4');
    await moves(4);
    await button('Draw').click();
    await page.getByText('Too early for a draw').waitFor();
    check(true, 'a draw offer in the opening is turned down');
    await button('Mute the coach').click();
    await page.evaluate(() => { window.__said.length = 0; });
    await button('Resign').click();
    await button('Resign').click();
    const dialog = page.getByRole('dialog', { name: 'You resigned' });
    await dialog.getByText('2 moves, saved to your games.').waitFor();
    check((await dialog.locator('.bubble').innerText()).length > 5 && (await dialog.getByRole('img', { name: 'Pip' }).isVisible()), 'the opponent has the last word');
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.__said.length)) === 0, 'and is silent once muted');

    // ---- rematch and review ----
    await dialog.getByRole('button', { name: 'Rematch' }).click();
    await moves(1);
    check(true, 'a rematch swaps the colours, so the coach begins');
    await button('Resign').click();
    await button('Resign').click();
    await page.getByRole('dialog').getByRole('button', { name: 'New game' }).click();
    await page.goto(`${BASE}#games`);
    await page.locator('main').getByText('Pip').first().waitFor();
    check(true, 'the game is in the list under the name of the coach');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }

  // ---- a finished game shows who it was against ----
  const { game, review } = fixture('trap');
  const own = { ...game, source: 'played', userColor: 'w', black: { ...game.black, name: 'Sable' } };
  const later = await launch();
  try {
    const id = await seed(later.page, { game: own, review });
    await later.page.goto(`${BASE}#review-${id}`);
    // Beside the board and in the report. The picture stands for the side, as the pawn does elsewhere.
    await later.page.locator('svg.coach-face[aria-label=Black]').nth(1).waitFor();
    check(true, 'a review of a game against a coach shows their portrait');
  } finally {
    await later.browser.close();
  }
}
