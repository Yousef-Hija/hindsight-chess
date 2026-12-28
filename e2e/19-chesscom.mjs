// The link to Chess.com, the statistics that come from it, and the plan. The site is imitated, see site.mjs.
import { BASE, check, launch, SHOTS } from './lib.mjs';
import { chesscom, counts, linkAda } from './site.mjs';

const LIBRARY = 30;
const percent = (x) => `${Math.round(100 * x)}%`;
const share = (t) => (t.win + t.draw / 2) / (t.win + t.draw + t.loss);

export default async function () {
  await Promise.all([desktop(), phone()]);
}

async function desktop() {
  const { browser, context, page, errors } = await launch({ bypassCSP: true, serviceWorkers: 'block', settings: { animation: 'off' } });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const region = (name) => page.getByRole('region', { name, exact: true });
  const tile = async (name, part = 1) => (await page.locator('dt', { hasText: new RegExp(`^${name}$`) }).locator(`xpath=following-sibling::dd[${part}]`).innerText()).trim();
  const insights = async (id) => { await page.goto(`${BASE}#insights${id ? `-${id}` : ''}`); await page.getByRole('navigation', { name: 'Statistics' }).locator('[aria-current=page]').waitFor(); };
  /** The rows of a chart's table, without its head. */
  const table = async (name) => {
    const card = region(name);
    await card.getByRole('button', { name: 'Table' }).click();
    const rows = (await card.getByRole('row').evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent.trim())))).slice(1);
    await card.getByRole('button', { name: 'Chart' }).click();
    return rows;
  };
  try {
    const site = await chesscom(context);
    const { games } = site;
    const blitz = games.filter((g) => g.speed === 'blitz');

    // ---- linking ----
    await page.goto(`${BASE}#account`);
    const field = page.getByLabel('Your username on Chess.com');
    await field.fill('nobody');
    await button('Find me').click();
    check((await page.getByRole('alert').innerText()) === 'Chess.com has no player called "nobody".', 'an unknown name is turned down');
    await field.fill('https://www.chess.com/member/Ada');
    await button('Find me').click();
    const found = page.getByRole('group', { name: 'Is this you?' });
    await found.waitFor();
    const card = await found.innerText();
    check(/^Ada$/m.test(card) && card.includes('Sweden, since 2021, 60 games') && card.includes(`Blitz ${blitz.at(-1).mine}`) && !card.includes('Not shown'), 'the address of a profile works too, and shows who it is, without the real name');
    await page.getByRole('switch', { name: /^Review the last/ }).uncheck();
    await button("Yes, that's me").click();
    await page.getByText('60 of 60 games are in your statistics').waitFor({ timeout: 30_000 });
    check(site.asked.filter((u) => /\/\d{4}\/\d{2}$/.test(u)).length === new Set(games.map((g) => new Date(g.at).toISOString().slice(0, 7))).size, 'every month is read once');
    check((await region('Chess.com').innerText()).includes('Best puzzle rating 1731, best score against the clock 21.'), 'with everything else the site tells');

    await page.goto(`${BASE}#games`);
    await page.getByText(`${LIBRARY} games`, { exact: true }).waitFor();
    check(!(await page.getByText('Which player are you?').isVisible()) && await page.locator('main ul.grid > li').first().getByText(games.at(-1).rival).isVisible(), `the newest ${LIBRARY} are in the library, from the reader's side`);

    // ---- statistics ----
    const all = counts(games);
    await insights('');
    check(await tile('Games') === '60' && await tile('Games', 2) === `${all.win} won, ${all.draw} drew, ${all.loss} lost`, 'the overview counts every game, not only those in the library');
    check(await tile('Score') === percent(share(all)) && await tile('Blitz rating') === String(blitz.at(-1).mine), 'with score and rating');
    check(await region('What stands out').locator('li').count() >= 3, 'and says what stands out');
    const scored = games.filter((g) => g.raw.accuracies);
    const accuracy = scored.reduce((n, g) => n + g.raw.accuracies[g.side === 'w' ? 'white' : 'black'], 0) / scored.length;
    check(Number(await tile('Accuracy')) === Number(accuracy.toFixed(1)), 'accuracies from the site count too');

    await page.getByLabel('Time control', { exact: true }).selectOption('rapid');
    const rapid = games.filter((g) => g.speed === 'rapid');
    check(await tile('Games') === String(rapid.length) && await tile('Rapid rating') === String(rapid.at(-1).mine), 'a filter for the speed changes every number');
    await page.getByLabel('Colour', { exact: true }).selectOption('b');
    check(await tile('Games') === String(rapid.filter((g) => g.side === 'b').length), 'together with one for the colour');
    await insights('results');
    check((await table('White and Black')).length === 1, 'filters stay from page to page');
    await page.getByLabel('Time control', { exact: true }).selectOption('any');
    await page.getByLabel('Colour', { exact: true }).selectOption('any');
    const [white, black] = ['w', 'b'].map((s) => counts(games.filter((g) => g.side === s)));
    const sides = await table('White and Black');
    check([white, black].every((t, i) => sides[i][1] === String(t.win + t.draw + t.loss) && sides[i].includes(percent(share(t)))), 'results are split by colour');
    const flagged = games.filter((g) => g.outcome === 'win' && / on time"/.test(g.raw.pgn)).length;
    check((await table('How you win')).some(([how, n]) => how === 'Out of time' && n === String(flagged)), 'and by the way they end');

    await insights('rating');
    check(await tile('Blitz now') === String(blitz.at(-1).mine) && await tile('Best') === String(Math.max(...blitz.map((g) => g.mine))), 'the rating page knows the best and the latest rating');
    check((await table('Month by month')).reduce((n, r) => n + Number(r[1]), 0) === games.length, 'and lists every month');

    await insights('openings');
    const mine = games.filter((g) => g.side === 'w');
    check((await table('Openings with White')).reduce((n, r) => n + Number(r[1]), 0) === mine.length, 'every game has its opening');
    await page.getByRole('button', { name: /^Philidor Defense/ }).click();
    await page.getByRole('heading', { name: 'Variations' }).waitFor();
    await button('Puzzles from it').click();
    await page.waitForURL(/#puzzles-opening-philidor-defense$/);
    await page.getByRole('main').getByRole('button', { name: 'Insights', exact: true }).click();
    await page.waitForURL(/#insights-openings$/);
    check(true, 'an opening leads to puzzles from it, and back');

    await insights('time');
    const lost = blitz.filter((g) => g.outcome === 'loss' && / on time"/.test(g.raw.pgn)).length;
    check(await tile('Lost on time') === percent(lost / blitz.length), 'the clock has a page of its own');
    check((await table('When you play')).reduce((n, r) => n + Number(r[2]), 0) === games.length, 'which knows when the games were');
    await insights('style');
    check(Number(await tile('Moves in a game')) === Math.round(games.reduce((n, g) => n + Math.ceil((g.plies - (g.side === 'b' ? 1 : 0)) / 2), 0) / games.length), 'and so has the play style');
    await insights('moves');
    check(await button('Review the last 20 games').isVisible(), 'the moves wait for reviews');

    // ---- a game that is not in the library ----
    await insights('rating');
    const rows = region('Best wins').getByRole('listitem');
    /** Where a game stands in Ada's list, going by the name and the rating of the opponent. */
    const placeOf = (text) => { const [, rival, rating] = /^(\S+) (\d+)/.exec(text.trim()); return games.findIndex((g) => g.outcome === 'win' && g.rival === rival && g.raw.pgn.includes(`Elo "${rating}"`)); };
    const old = (await rows.allInnerTexts()).findIndex((text) => placeOf(text) < games.length - LIBRARY);
    check(old >= 0, 'the best wins go further back than the library');
    await rows.nth(old).getByRole('button').click();
    await page.waitForURL(/#review-/);
    await page.locator('.board .piece').first().waitFor();
    check(await page.getByText('Ada').first().isVisible(), 'such a game is fetched when it is opened');
    await button('Back to: Insights').click();
    await page.waitForURL(/#insights-rating$/);
    check(true, 'and the way back leads to the statistics');

    // ---- the plan ----
    await page.goto(`${BASE}#plan`);
    await button('30 minutes').click();
    check(await region('What it would work on').locator('li').count() === 3, 'the plan has three things to work on');
    await button('Make my plan').click();
    await page.getByRole('heading', { name: 'Today' }).waitFor();
    check(await page.getByText(/^Day 1 of 7, until .* 30 minutes a day\.$/).isVisible(), 'and begins a week with the chosen time');
    const goal = region('Rating goal');
    const aim = Number(await goal.getByLabel(/, now \d+$/).inputValue());
    check(aim > blitz.at(-1).mine && aim % 50 === 0, `it suggests a goal (${aim})`);
    await goal.getByRole('button', { name: 'Set goal' }).click();
    await page.getByRole('region', { name: `Rating goal: ${aim}` }).waitFor();

    const puzzles = page.getByRole('region', { name: 'Today' }).getByRole('listitem').filter({ hasText: / of \d+ puzzles/ }).first();
    const [, name, want] = /^(.+?)\s+0 of (\d+) puzzles/s.exec((await puzzles.innerText()).trim());
    await puzzles.getByRole('button', { name: `Start: ${name}` }).click();
    await button('Show the answer').click();
    await button('Next puzzle').or(button('Finish')).first().waitFor({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await page.waitForURL(/#plan$/);
    const row = page.getByRole('region', { name: 'Today' }).getByRole('listitem').filter({ hasText: name });
    await row.getByText(`1 of ${want} puzzles`).waitFor();
    check(true, `one puzzle later the plan has counted it (${name})`);
    check(await page.getByRole('list', { name: 'Days with training' }).getByText('trained').count() === 1, 'and today is marked');
    await page.reload();
    await row.getByText(`1 of ${want} puzzles`).waitFor();
    check(await page.getByRole('region', { name: `Rating goal: ${aim}` }).isVisible(), 'all of it survives a reload');

    await page.getByRole('button', { name: /^Start: (Look at|Your own|Puzzle of the day)/ }).first().waitFor();
    const swap = page.getByRole('button', { name: /^Another task instead of/ }).first();
    const before = (await swap.getAttribute('aria-label')).slice(24);
    await swap.click();
    await page.getByRole('button', { name: `Another task instead of ${before}`, exact: true }).waitFor({ state: 'detached' });
    check(true, 'a task can be swapped for another');
    await page.screenshot({ path: `${SHOTS}/19-plan.png`, fullPage: true });

    // ---- a new game ----
    const fresh = site.play();
    await page.goto(`${BASE}#account`);
    await button('Look for new games').click();
    await page.getByText('61 of 61 games are in your statistics').waitFor({ timeout: 20_000 });
    await page.goto(`${BASE}#games`);
    // One more was opened from the statistics.
    await page.getByText(`${LIBRARY + 2} games`, { exact: true }).waitFor();
    check(await page.locator('main ul.grid > li').first().getByText(fresh.rival).isVisible(), 'a new game is found and joins the others');

    // ---- unlinking ----
    await page.goto(`${BASE}#account`);
    await button('Unlink').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Unlink' }).click();
    await field.waitFor();
    await insights('');
    check(await tile('Games') === String(LIBRARY + 2), 'without the link the statistics rest on the library');
    // The browser reports the name that nobody has by itself.
    const strange = errors.filter((e) => !/404/.test(e));
    check(strange.length === 0, `no errors in the console ${strange.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** On a phone: linked from the statistics, stopped halfway and read to the end later, and found again after a while. */
async function phone() {
  const { browser, context, page, errors } = await launch({ width: 390, height: 844, mobile: true, bypassCSP: true, serviceWorkers: 'block', settings: { animation: 'off' } });
  try {
    const site = await chesscom(context, { delay: 250 });
    await page.goto(`${BASE}#insights`);
    await page.getByLabel('Your username on Chess.com').fill('ada');
    await page.getByRole('button', { name: 'Find me' }).click();
    await page.getByRole('switch', { name: /^Review the last/ }).uncheck();
    await page.getByRole('button', { name: "Yes, that's me" }).click();
    await page.getByText(/^Reading November/).or(page.getByText(/^Reading October/)).first().waitFor();
    await page.getByRole('button', { name: 'Stop here' }).click();
    await page.getByRole('button', { name: 'Stop here' }).waitFor({ state: 'detached' });
    await page.locator('dt', { hasText: /^Games$/ }).waitFor();
    const some = Number(await page.locator('dt', { hasText: /^Games$/ }).locator('xpath=following-sibling::dd[1]').innerText());
    check(some > 0 && some < 60, `on a phone: reading can be stopped, and what is there counts (${some} games)`);
    await page.goto(`${BASE}#account`);
    await page.getByRole('button', { name: /^Read the first \d months?$/ }).click();
    await page.getByText('60 of 60 games are in your statistics').waitFor({ timeout: 20_000 });
    check(true, 'the rest is read later');

    // The site is asked again when the last look was a while ago.
    site.play();
    const asked = site.asked.length;
    await page.reload();
    await page.getByText('60 of 60 games are in your statistics').waitFor();
    check(site.asked.length === asked, 'a visit soon after leaves the site alone');
    await page.evaluate(async (hours) => {
      const db = await new Promise((res) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); });
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const link = await new Promise((res) => { const r = store.get('chesscom'); r.onsuccess = () => res(r.result); });
      store.put({ ...link, at: link.at - hours * 3_600_000 }, 'chesscom');
      await new Promise((res) => { tx.oncomplete = res; });
      db.close();
    }, 3);
    await page.reload();
    await page.getByText('61 of 61 games are in your statistics').waitFor({ timeout: 20_000 });
    check(true, 'hours later new games come by themselves');
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'My plan' }).click();
    await page.getByRole('button', { name: 'Make my plan' }).waitFor();
    check(true, 'the plan is in the menu');
    check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
