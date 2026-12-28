// Puzzles: the hub, one theme with hints, rated ones, the puzzle of the day, a mix, a race against a friend, and the results.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tsImport } from 'tsx/esm/api';
import { BASE, check, drag, launch } from './lib.mjs';

const source = (path) => tsImport(`../src/core/puzzles/${path}.ts`, import.meta.url);
const file = (name) => readFileSync(new URL(`../public/puzzles/${name}`, import.meta.url));

export default async function () {
  const [{ unpackPuzzles }, { climb, ladderFor, writeChallenge }, { dailyId, dayNumber }] = await Promise.all([source('pack'), source('drill'), source('daily')]);
  const index = JSON.parse(file('index.json').toString());
  const read = (name) => unpackPuzzles(new Uint8Array(gunzipSync(file(`${name}.bin`))), index.openings);

  const { browser, page, errors } = await launch({ settings: { animation: 'off' } });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const sideOf = (p) => (p.fen.split(' ')[1] === 'w' ? 'b' : 'w');
  const play = (uci, side) => drag(page, uci.slice(0, 2), uci.slice(2, 4), side);
  const done = () => button('Next puzzle').or(button('Finish'));
  /** Plays the whole solution. Promotions are answered with a queen, which is what these puzzles want. */
  const solve = async (p) => {
    for (let i = 1; i < p.moves.length; i += 2) {
      await play(p.moves[i], sideOf(p));
      if (p.moves[i].length > 4) await page.locator('[role=menu], [role=dialog]').getByRole('button').first().click().catch(() => {});
      if (i + 2 < p.moves.length) await page.waitForTimeout(600);
    }
  };
  try {
    // ---- the hub ----
    await page.goto(`${BASE}#puzzles`);
    await page.getByText(/^1,0\d\d,\d{3} puzzles, each with its difficulty$/).waitFor();
    await page.getByRole('button', { name: /^Medium 1200–1599 Elo/ }).click();
    check(await page.getByText(/^1400\?$/).first().isVisible(), 'a first visit asks for a level and takes it as the rating');
    const search = page.getByRole('searchbox', { name: 'Search puzzles' });
    await search.fill('smoth');
    await page.getByRole('region', { name: 'Themes' }).getByRole('button', { name: /^Smothered mate/ }).waitFor();
    check(!(await page.getByRole('button', { name: /^Skewer/ }).isVisible()) && !(await page.getByRole('button', { name: /^Sprint/ }).isVisible()), 'the search leaves only what fits');
    for (const [words, where, what] of [
      ['removal of defender', 'Themes', /^Remove the defender/], ['rook endings', 'Endings to play out', /^Build a bridge/], ['selfmate', 'Chess problems', /^Selfmates/],
      ['streak', 'Ways to train', /^Survival/], ['grunfeld defence', 'Openings', /^Grünfeld Defense/],
    ]) {
      await search.fill(words);
      await page.getByRole('region', { name: where }).getByRole('button', { name: what }).first().waitFor();
    }
    check(true, 'it finds themes, endings, problems, drills and openings by their usual names');
    await search.fill('helpmate');
    await page.getByRole('button', { name: /^Helpmates/ }).click();
    await page.getByRole('heading', { name: 'Helpmates', level: 1 }).waitFor();
    await page.goBack();
    await search.fill('qqqq');
    check(await page.getByText('Nothing here is called “qqqq”. Try a shorter word.').isVisible(), 'and says when there is nothing');
    await search.fill('');
    await page.getByRole('button', { name: /^Sprint/ }).waitFor();

    // ---- one theme ----
    await page.goto(`${BASE}#puzzles-theme-fork`);
    await page.getByRole('radio', { name: /^Easy/ }).click();
    await page.getByText(/^Easy$/).nth(8).waitFor();
    check((await page.getByText(/^\d+–\d+ Elo$/).count()) >= 15, 'every puzzle has its difficulty and Elo range beside it');
    await button('Start').click();
    await button('Hint').waitFor();
    await page.getByText(/^(White|Black) to move$/).waitFor();
    check(await page.getByText(/^Fork and double attack\./).isVisible(), 'a themed set says what to look for');
    const side = (await page.getByText(/^(White|Black) to move$/).innerText()) === 'White to move' ? 'w' : 'b';
    for (let guard = 0; guard < 12 && !(await done().isVisible()); guard++) {
      if (!(await button('Hint').isEnabled().catch(() => false))) { await page.waitForTimeout(100); continue; }
      await button('Hint').click();
      const from = (await page.getByText(/^Look at the \w+ on [a-h][1-8]\.$/).innerText()).slice(-3, -1);
      await button('Another hint').click();
      const to = (await page.getByText(/^The \w+ belongs on [a-h][1-8]\.$/).innerText()).slice(-3, -1);
      await play(from + to, side);
      await page.waitForTimeout(700);
    }
    await page.getByText('Solved with help').waitFor();
    check(true, 'a puzzle solved with hints says so');
    await page.keyboard.press('n');
    await button('Hint').waitFor();
    check(await page.getByText('Puzzle 2', { exact: true }).isVisible(), 'the next one follows at once');

    // ---- rated ----
    await page.goto(`${BASE}#puzzles`);
    await button('Solve puzzles').click();
    await button('Show the answer').click();
    await button('Next puzzle').waitFor({ timeout: 15_000 });
    check(await page.getByText(/^−\d+$/).isVisible(), 'giving up costs rating points');
    // By place: a capture and its recapture read the same.
    const step = () => page.getByRole('region', { name: 'Solution' }).getByRole('listitem').evaluateAll((all) => all.findIndex((x) => x.querySelector('[aria-current=step]')));
    const last = await step();
    await page.keyboard.press('ArrowLeft');
    check(last > 0 && (await step()) === last - 1, 'the solution can be stepped through');
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Puzzles', exact: true }).waitFor();
    check(await page.getByText(/^1 puzzle to solve again$/).isVisible(), 'closing leads back, and the missed one waits for a second try');

    // ---- the puzzle of the day ----
    await page.goto(`${BASE}#puzzles-daily`);
    const day = await page.evaluate(() => Date.now()).then(dayNumber);
    const daily = read('daily').find((p) => p.id === dailyId(index.days, day));
    await button('Solve').click();
    await page.waitForTimeout(900);
    await solve(daily);
    await page.getByText(/^(At a glance!|Solved!)/).waitFor();
    await button('Finish').click();
    check((await page.locator('button[aria-pressed=true]').getByRole('img', { name: 'Solved' }).count()) === 1, 'the calendar marks the day as solved');

    // ---- a mix ----
    await page.goto(`${BASE}#puzzles-mixes`);
    await button('New mix').click();
    await page.getByLabel('Name', { exact: true }).fill('Evening');
    await button('Pin').click();
    await button('Skewer').click();
    await button('10').click();
    await button('30 s').click();
    await button('Save and start').click();
    await page.getByRole('heading', { name: 'Evening' }).waitFor();
    await page.getByRole('timer', { name: /^(30|29) seconds left$/ }).waitFor();
    check(true, 'a mix keeps its time for each puzzle');
    await page.keyboard.press('Escape');
    await page.getByText('Pin, Skewer · 10 puzzles · 30 s each').waitFor();
    check(await page.getByRole('heading', { name: 'Evening' }).isVisible(), 'and stays in the list');

    // ---- a friend's challenge ----
    const seed = 123_456_789;
    const ladder = climb(read(ladderFor(seed, index.ladders)), seed);
    const beats = [1000, 2500, 4000].map((at) => ({ at, ok: true }));
    await page.goto(`${BASE}#puzzles-battle-${writeChallenge({ seed, seconds: 180, name: 'Sam', beats })}`);
    await page.getByRole('heading', { name: 'Sam challenges you' }).waitFor();
    await button('Start').click();
    await page.getByRole('timer', { name: 'Time left' }).waitFor();
    await page.waitForTimeout(3000);
    let solved = 0;
    for (const p of ladder.slice(0, 4)) {
      await solve(p);
      solved++;
      await page.getByLabel(`You solved ${solved}`).waitFor();
      await page.waitForTimeout(650);
    }
    await page.getByLabel('Sam solved 3').waitFor();
    check(true, 'the friend\'s score climbs beside the reader\'s own');
    await button('Stop here').click();
    await page.getByRole('heading', { name: 'You win!' }).waitFor();
    check(true, 'four solved beat three');
    await button('Challenge a friend').click();
    const link = await page.getByLabel('Link').inputValue();
    check(link.startsWith(`${BASE}#puzzles-battle-`) && link.length < BASE.length + 140, 'the run becomes a link for the next friend');
    await page.keyboard.press('Escape');

    // ---- results ----
    await page.goto(`${BASE}#puzzles-history`);
    await page.getByRole('heading', { name: 'My results' }).waitFor();
    check(await page.getByText(/^\d+ of 7$/).first().isVisible(), 'the results count every attempt');
    await page.goto(`${BASE}#solve`);
    await page.reload();
    await page.getByRole('heading', { name: 'Puzzles', exact: true }).waitFor();
    check(true, 'a reload in the middle of nothing leads to the hub');
    check(errors.length === 0, `no errors on the page${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  } finally {
    await browser.close();
  }
}
