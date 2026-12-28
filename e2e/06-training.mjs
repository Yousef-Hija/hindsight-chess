// Training, insights, the opening explorer and reviewing several games in a row.
import { BASE, check, drag, launch, seed } from './lib.mjs';

/** Reads the app's own storage. */
const stored = (page, store) => page.evaluate(async (name) => {
  const db = await new Promise((res) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); });
  const all = await new Promise((res) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => res(r.result); });
  db.close();
  return all;
}, store);

export default async function () {
  const { browser, page, errors } = await launch({ settings: { animation: 'off', preset: 'fast' } });
  try {
    await seed(page, 'trap', 'club');
    const button = (name, exact = true) => page.getByRole('button', { name, exact });

    // ---- the reader says who they are ----
    await page.goto(`${BASE}#insights-moves`);
    const games = await stored(page, 'games');
    if (games.some((g) => !g.userColor)) {
      await page.getByRole('heading', { name: 'Which player are you?' }).waitFor();
      const me = games.find((g) => !g.userColor).black.name;
      await page.getByRole('button', { name: new RegExp(`^${me} \\d`) }).click();
    }
    await page.getByText('Accuracy over time').waitFor();
    check(true, 'games with a known side fill the dashboard');

    // ---- training ----
    await page.goto(`${BASE}#train`);
    await page.getByRole('heading', { name: 'Your mistakes' }).waitFor();
    const puzzles = await stored(page, 'puzzles');
    const mistakes = puzzles.filter((p) => p.kind === 'mistake');
    check(mistakes.length >= 2 && puzzles.some((p) => p.kind === 'trap'), `reviews became ${mistakes.length} mistakes and ${puzzles.length - mistakes.length} trap puzzles`);
    await page.getByRole('button', { name: /^Start \d+ puzzles?$/ }).first().click();
    const current = async () => {
      const move = await page.getByText(/^You played/).locator('strong .sr-only').textContent();
      return mistakes.find((p) => p.move === move);
    };
    const play = async (p, uci) => { await drag(page, uci.slice(0, 2), uci.slice(2, 4), p.exercise.side); };
    let p = await current();
    const LEVEL = /(Beginner|Easy|Medium|Hard|Very hard|Expert)\s*\d+–\d+ Elo \(estimate\)/;
    check(LEVEL.test(await page.locator('main').innerText()), 'the puzzle says how hard it is');
    // The move from the game is wrong by definition.
    await play(p, p.exercise.avoid);
    await page.getByText('is what was played').waitFor();
    check(true, 'the move from the game is turned down');
    await button('Try again').click();
    await button('Hint').click();
    check(await page.getByText(new RegExp(`Look at the \\w+ on ${p.exercise.lines[0].pv[0].slice(0, 2)}`)).isVisible(), 'the first hint names the piece');
    await play(p, p.exercise.lines[0].pv[0]);
    await page.getByText('is the best move').waitFor();
    check(await page.getByText('Comes back tomorrow.').isVisible(), 'a puzzle solved with help comes back tomorrow');
    check((await page.getByText('In the game:').innerText()).length > 25, 'and explains what went wrong in the game');
    await page.keyboard.press('n');
    p = await current();
    await page.keyboard.press('s');
    await page.getByText('was the move').waitFor();
    check(await page.getByText('Comes back later today.').isVisible(), 'a puzzle that needed the answer comes back the same day');
    const total = Number((await page.getByText(/^\d+ of \d+$/).innerText()).split(' ')[2]);
    // Solve the rest, including the one that comes round again.
    for (let i = 0; i < total; i++) {
      if (!(await button('Next puzzle').count())) break;
      await button('Next puzzle').click();
      p = await current();
      await play(p, p.exercise.lines[0].pv[0]);
      await page.getByText('is the best move').waitFor();
    }
    await button('Finish').click();
    const line = await page.getByText(/solved at the first try/).innerText();
    check(/^\d+ of \d+ solved/.test(line), `the session ends with a summary (${line})`);
    const levels = await page.locator('main ul.panel > li').allInnerTexts();
    check(levels.length >= 2 && levels.every((t) => LEVEL.test(t)), 'with the difficulty of every puzzle');
    const log = await stored(page, 'attempts');
    check(log.length === total, `every answer is on record (${log.length})`);
    await button('Done').click();
    check(await page.getByText('Coming back').isVisible(), 'the week ahead shows what comes back');
    await page.reload();
    await page.getByRole('heading', { name: 'Your week' }).waitFor();
    check(Number(await page.locator('dt', { hasText: 'Answered' }).locator('xpath=../dd/span[1]').innerText()) === log.length, 'and it survives a reload');

    // ---- traps ----
    await page.getByRole('button', { name: /^Start \d+ puzzles?$/ }).last().click();
    const trap = puzzles.find((x) => x.kind === 'trap');
    await play(trap, trap.bait[0].uci);
    await page.getByText('falls into the trap').waitFor();
    check(true, 'the natural reply falls into the trap');
    await button('Try again').click();
    await play(trap, trap.exercise.lines[0].pv[0]);
    await page.getByText('is the best move').waitFor();
    await button('See the game').click();
    await page.waitForURL(/#review-/);
    check((await page.locator('ol[aria-label=Moves] [aria-current=step] .sr-only').textContent()) === trap.move.split(' ')[1], 'the puzzle leads back to its place in the game');

    // ---- insights ----
    await page.goto(`${BASE}#insights-moves`);
    await page.getByText('Traps set and sprung').waitFor();
    const tile = async (name) => (await page.locator('dt', { hasText: new RegExp(`^${name}$`) }).locator('xpath=following-sibling::dd[1]').innerText()).trim();
    const mine = (await stored(page, 'games')).map((g) => g.review.digest.sides[g.userColor]);
    const mean = mine.reduce((s, d) => s + d.accuracy, 0) / mine.length;
    check(Math.abs(Number(await tile('Accuracy')) - mean) < 0.06, `accuracy is the average of the games (${mean.toFixed(1)})`);
    const per100 = (100 * mine.reduce((s, d) => s + (d.counts.blunder ?? 0), 0)) / mine.reduce((s, d) => s + d.moves, 0);
    check(Math.abs(Number(await tile('Blunders')) - per100) < 0.06, `blunders per 100 moves add up (${per100.toFixed(1)})`);
    const phases = page.getByRole('region', { name: 'Your weakest phase' });
    await phases.getByRole('button', { name: 'Table' }).click();
    check(await phases.getByRole('row').count() >= 3, 'each chart has a table with the same numbers');
    await page.getByLabel('Period').selectOption('30');
    // These games have no date.
    await page.getByText('No games in your library match these filters.').waitFor();
    check(!(await page.getByText('Accuracy over time').isVisible()), 'the period filter applies to the whole page');
    await page.getByLabel('Period').selectOption('');
    const tactics = page.getByRole('region', { name: 'Tactics you miss' });
    if (await tactics.getByRole('button', { name: /overlooked/ }).count()) {
      await tactics.getByRole('button', { name: /overlooked/ }).first().click();
      await page.getByText('Find a better move').waitFor();
      check(true, 'a missed tactic leads to puzzles about it');
      await page.keyboard.press('Escape');
    }

    // ---- openings ----
    await page.goto(`${BASE}#openings`);
    const first = (await stored(page, 'games')).map((g) => g.moves[0].san);
    await page.getByRole('row').nth(1).waitFor();
    check(await page.getByRole('row').count() === new Set(first).size + 1, 'the explorer lists every first move played');
    await page.getByRole('row').nth(1).getByRole('button').click();
    check(await page.locator('ol[aria-label=Line] li').count() === 1, 'a move can be followed');
    await drag(page, 'h7', 'h5');
    check(await page.getByText('None of these games reached this position.').isVisible(), 'and moves nobody played can be tried on the board');
    await page.keyboard.press('ArrowLeft');
    await page.getByRole('heading', { name: /The game|\d+ games/ }).waitFor();
    await button('Engine').click();
    await page.getByText(/Depth \d+/).waitFor({ timeout: 15000 });
    check(true, 'the engine can look on');
    await button('Engine').click();
    await page.locator('section ul li button').first().click();
    await page.waitForURL(/#review-/);
    const shown = await page.locator('ol[aria-label=Moves] [aria-current=step] .sr-only').textContent();
    check(first.includes(shown), `a game opens at the position on the board (after ${shown})`);

    // ---- several reviews in a row ----
    await page.goto(`${BASE}#import`);
    await page.getByRole('tab', { name: 'Paste PGN or FEN' }).click();
    await page.locator('#paste').fill('[White "Q1"]\n[Black "R"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0\n\n[White "Q2"]\n[Black "R"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n');
    await page.getByRole('button', { name: /Add 2 games/ }).click();
    await page.waitForURL(/#(games)?$/);
    await page.getByRole('button', { name: 'Review all 2 that wait' }).click();
    await page.getByText(/Reviewing \d of 2/).waitFor();
    check(true, 'waiting games can be reviewed in one go');
    await page.getByText(/Reviewing \d of 2/).waitFor({ state: 'hidden', timeout: 60000 });
    check((await stored(page, 'games')).filter((g) => /^Q\d$/.test(g.white.name)).every((g) => g.review.state === 'done'), 'and all of them get done');

    // ---- phone ----
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Openings' }).click();
    await page.getByRole('group', { name: 'Your colour' }).waitFor();
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the phone menu reaches every screen, without sideways scrolling');
    check(!errors.length, `no errors in the console ${errors.slice(0, 3).join(' | ')}`);
  } finally {
    await browser.close();
  }
}
