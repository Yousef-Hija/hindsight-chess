// The whole review flow on real, already reviewed games.
import { BASE, check, drag, fixture, launch, seed } from './lib.mjs';

const { game, review } = fixture('trap');
const count = (label, color) => review.moves.filter((m) => m.label === label && m.color === color).length;
/** The one Tricky move of the game, which the opponent fell for. */
const trick = review.moves.find((m) => m.label === 'tricky');

export default async function () {
  const { browser, page, errors } = await launch({ settings: { debug: false, voicePack: 'device' } });
  try {
    // A stand-in for the browser's voices that writes down what it is asked to say.
    await page.addInitScript(() => {
      window.__said = [];
      const fake = { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {}, speak(u) { window.__said.push(u.text); setTimeout(() => u.onend?.(), 60); } };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    });
    const id = await seed(page, 'trap');
    await page.goto(`${BASE}#review-${id}`);
    const tab = (n) => page.getByRole('tab', { name: n, exact: true });
    const current = () => page.locator('ol[aria-label=Moves] [aria-current=step] .sr-only').textContent();
    const badge = () => page.locator('.board-badge').getAttribute('data-label');

    // ---- report ----
    await page.getByText(review.sides.w.accuracy.toFixed(1), { exact: true }).first().waitFor();
    const rating = page.getByRole('table', { name: 'Game rating and grades' }).getByRole('row').filter({ hasText: '(estimate)' });
    check((await rating.getByRole('cell').allInnerTexts()).join() === ['w', 'b'].map((c) => review.sides[c].estimatedRating).join(), 'the report shows two accuracies and two estimated ratings');
    const rows = () => page.getByRole('table', { name: 'Labels' }).getByRole('rowheader').count();
    check(await rows() === 12, 'every label has a row');
    await page.getByRole('button', { name: 'Show fewer labels' }).click();
    check(await rows() === 6, 'the table can be folded to the labels that say most');
    await page.getByRole('button', { name: 'Show every label' }).click();
    const mistakes = page.getByRole('button', { name: `${count('mistake', 'w')} Mistake by White, show them` });
    await mistakes.click();
    check(await page.getByText(`Mistake, White`).isVisible(), 'a label count opens a tour of those moves');
    const stops = review.moves.filter((m) => m.label === 'mistake' && m.color === 'w').map((m) => m.san);
    const seen = [await current()];
    for (let i = 1; i < stops.length; i++) { await page.getByRole('button', { name: 'Next stop' }).click(); seen.push(await current()); }
    check(seen.join() === stops.join(), `the tour visits ${stops.join(', ')}`);
    check(await badge() === 'mistake', 'the badge on the board matches');
    await page.getByRole('button', { name: 'End this tour' }).click();

    // ---- moves and coach ----
    await tab('Report').click();
    await page.getByRole('button', { name: 'Start Review' }).click();
    check(await current() === game.moves[0].san, 'the walk starts at the first move');
    await page.keyboard.press('ArrowRight');
    check(await current() === game.moves[1].san, 'the arrow keys step through the game');
    const card = page.locator('[aria-live=polite]:not(.sr-only)').first();
    check((await card.innerText()).length > 20, 'the coach says something about the move');
    await page.getByRole('button', { name: 'Read comments aloud' }).click();
    await page.waitForFunction(() => window.__said.length > 0);
    // 5... Nc6 threatens Nxd4.
    for (let ply = 2; ply < 10; ply++) await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => window.__said.some((t) => t.includes('knight takes d4')));
    check(!(await page.evaluate(() => window.__said.join(' '))).match(/\[\[|\b[KQRBN]x?[a-h][1-8]/), 'the coach reads moves as words');
    await page.getByRole('button', { name: 'Stop reading comments aloud' }).click();

    // ---- why this label ----
    await tab('Report').click();
    await mistakes.click();
    check(await current() === stops[0], 'a tour can start again');
    await page.getByRole('button', { name: 'Why this label?' }).click();
    const why = page.getByRole('region', { name: 'Why this label' });
    const rules = (await why.locator('ol > li > p').allInnerTexts()).map((t) => t.split('\n')[0].trim());
    check(rules.join() === 'Book,Forced,Brilliant,Great,Miss,Tricky,Best,Excellent,Good,Inaccuracy,Mistake,Blunder', 'the debug panel lists every rule in priority order');
    check(/given/.test(await why.locator('ol > li > p', { hasText: 'Mistake' }).innerText()), 'and marks the one that gave the label');
    await page.getByRole('button', { name: 'Why this label?' }).click();

    // ---- best line, own line, back to the game ----
    await page.getByRole('button', { name: 'Show best line' }).click();
    await page.getByRole('heading', { name: 'Best line' }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('section[aria-label="Best line"] [aria-current=step]').length === 1, null, { timeout: 5000 });
    check(true, 'the best line plays itself out');
    await page.getByRole('button', { name: 'Return to game' }).click();
    check(await current() === stops[0], 'returning goes back to the same move');
    // Black took back on h1. Try something else instead: a pawn move the game does not have here.
    await drag(page, 'a6', 'a5', 'b');
    await page.getByRole('heading', { name: 'Your line' }).waitFor();
    await page.waitForFunction(() => /depth \d+/i.test(document.querySelector('section[aria-label="Your line"]')?.textContent ?? ''), null, { timeout: 20_000 });
    check(true, 'an own move starts a line with live engine analysis');
    await page.keyboard.press('Escape');
    check(await page.getByRole('heading', { name: 'Your line' }).count() === 0, 'Escape returns to the game');

    // ---- moments ----
    await tab('Moments').click();
    check(await page.getByText(new RegExp(`of ${review.moments.length}`)).isVisible(), 'key moments are a tour of their own');

    // ---- the trap ----
    await tab('Report').click();
    await page.getByRole('button', { name: '1 Tricky by Black, show them' }).click();
    check(await badge() === 'tricky', 'the Tricky move has its badge');
    check(/fell|took the bait|worked|sprung|went wrong|bait|swallowed|bit/i.test(await card.innerText()), 'the coach says whether the opponent fell for it');
    await page.getByRole('button', { name: 'Show the trap' }).click();
    await page.getByRole('heading', { name: 'The trap' }).waitFor();
    check(await page.getByText('In the game the opponent went wrong here.').isVisible(), 'the trap viewer says what happened in the game');
    check((await page.locator('section[aria-label="The trap"] .sr-only').first().textContent()) === trick.trap.replies[0].san, 'the trap starts with the tempting reply');
    await page.getByRole('button', { name: 'Return to game' }).click();

    // ---- retry ----
    await tab('Retry').click();
    await page.getByRole('heading', { name: /Mistake 1 of/ }).waitFor();
    check(await page.getByText(/\d+–\d+ Elo \(estimate\)/).isVisible(), 'a mistake to retry says how hard it is');
    const first = review.moves.filter((m) => m.color === 'b' && ['mistake', 'blunder', 'miss'].includes(m.label))[0];
    const [playedFrom, playedTo] = [first.uci.slice(0, 2), first.uci.slice(2, 4)];
    await drag(page, playedFrom, playedTo, 'b');
    await page.getByText('is what was played').waitFor({ timeout: 20_000 });
    check(true, 'the played mistake is turned down');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: 'Hint' }).click();
    check(await page.getByText(new RegExp(`Look at the \\w+ on ${first.bestUci.slice(0, 2)}`)).isVisible(), 'the first hint names the piece');
    await page.getByRole('button', { name: 'Another hint' }).click();
    check(await page.getByText(new RegExp(`belongs on ${first.bestUci.slice(2, 4)}`)).isVisible(), 'the second hint names the square');
    await drag(page, first.bestUci.slice(0, 2), first.bestUci.slice(2, 4), 'b');
    await page.getByText('is the best move').waitFor();
    check(true, 'the best move solves it');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: 'Show the answer' }).click();
    check(await page.getByText('was the move').isVisible(), 'the answer can be shown');

    // ---- story ----
    await tab('Story').click();
    await page.getByRole('heading', { name: 'Three things to work on' }).waitFor();
    check(await page.getByRole('region', { name: 'Three things to work on' }).locator('ol > li').count() === 3, 'the story ends in three things to work on');
    await page.getByRole('button', { name: /^Go (to the move|through all)/ }).first().click();
    check(await tab('Moves').getAttribute('aria-selected') === 'true', 'each one leads to the moves behind it');

    // ---- time ----
    await tab('Report').click();
    check(await page.getByRole('heading', { name: 'Time', exact: true }).isVisible(), 'the report has a time section');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }

  // ---- phone ----
  const phone = await launch({ width: 390, height: 844, mobile: true });
  try {
    const id = await seed(phone.page, 'trap');
    await phone.page.goto(`${BASE}#review-${id}`);
    for (const t of ['Report', 'Moves', 'Moments', 'Retry', 'Story']) {
      await phone.page.getByRole('tab', { name: t, exact: true }).click();
      await phone.page.waitForTimeout(120);
      const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(wide <= 0, `${t} fits a phone`);
    }
    check(phone.errors.length === 0, `no page errors on the phone ${phone.errors.join(' | ')}`);
  } finally {
    await phone.browser.close();
  }
}
