// Every screen against the axe rules, dark and light, wide and narrow. Also checks that nothing is wider than the page.
import { audit, BASE, check, launch, seed } from './lib.mjs';

/** What a first visit shows, before there are any games. */
const EMPTY = [['welcome', '#games'], ['train, empty', '#train'], ['insights, empty', '#insights'], ['openings, empty', '#openings'], ['game not found', '#review-none']];

const SCREENS = (id) => [
  ['games', '#games'], ['import', '#import'], ['play', '#play'], ['train', '#train'], ['insights', '#insights'], ['openings', '#openings'], ['options', '#preferences'],
  ['analysis', '#analysis', (page) => page.getByText(/^Depth \d/).waitFor({ timeout: 15_000 })],
  ['report', `#review-${id}`, (page) => page.getByRole('tab', { name: 'Report' }).waitFor()],
  ...['Moves', 'Moments', 'Retry', 'Story'].map((t) => [t.toLowerCase(), `#review-${id}`, (page) => page.getByRole('tab', { name: t }).click()]),
  ['share', `#review-${id}`, async (page) => { await page.getByRole('button', { name: 'Share' }).click(); await page.locator('dialog img').waitFor(); }],
  ['shortcuts', '#games', (page) => page.keyboard.press('?')],
  ...['Themes', 'Board', 'Pieces', 'Labels', 'Page'].map((t) => [`look, ${t.toLowerCase()}`, `#review-${id}`, async (page) => {
    await page.getByRole('button', { name: 'Change the look' }).filter({ visible: true }).click();
    await page.getByRole('dialog').getByRole('tab', { name: t, exact: true }).click();
  }]),
];

export default async function () {
  const problems = [];
  let screens = 0;
  await Promise.all([[true, false], [false, false], [true, true]].map(async ([dark, mobile]) => {
    const { browser, page } = await launch({ dark, mobile, bypassCSP: true, ...(mobile ? { width: 390, height: 844 } : {}), settings: { animation: 'off', usernames: ['Black'] } });
    const visit = async (list) => {
      for (const [name, hash, act] of list) {
        await page.goto('about:blank');
        await page.goto(BASE + hash);
        await page.locator('main h1, main .board').first().waitFor();
        await act?.(page);
        for (const found of await audit(page)) problems.push(`${name} (${dark ? 'dark' : 'light'}${mobile ? ', phone' : ''}): ${found}`);
        screens++;
      }
    };
    try {
      await visit(EMPTY);
      await visit(SCREENS(await seed(page, 'trap', 'club')));
    } finally {
      await browser.close();
    }
  }));
  if (problems.length) console.log(problems.join('\n'));
  check(problems.length === 0, `${screens} screens pass the axe rules and fit the page (${problems.length} problems)`);
}
