// The start page: a first visit, linking an account from there, what it offers afterwards, and the menu on phones.
import { BASE, check, launch, seed, SHOTS } from './lib.mjs';
import { chesscom, counts, later } from './site.mjs';

const HELLO = /^(Hello|Good morning|Good afternoon|Good evening)/;
const DAY = 86_400_000;

export default async function () {
  await Promise.all([desktop(), phone()]);
}

const tools = (page) => ({
  button: (name, exact = true) => page.getByRole('button', { name, exact }),
  region: (name) => page.getByRole('region', { name, exact: true }),
  title: () => page.getByRole('heading', { level: 1 }).innerText(),
  home: async () => { await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Home', exact: true }).click(); await page.getByRole('heading', { level: 1, name: HELLO }).waitFor(); },
});

async function desktop() {
  const { browser, context, page, errors } = await launch({ width: 1366, height: 768, bypassCSP: true, serviceWorkers: 'block', settings: { animation: 'off' } });
  const { button, region, title, home } = tools(page);
  const today = region('Today');
  try {
    const site = await chesscom(context);
    const { games } = site;

    // ---- the first visit ----
    await page.goto(BASE);
    check((await title()) === 'Look at your chess games again', 'a first visit says what this is');
    for (const [name, hash] of [['Solve puzzles', 'puzzles'], ['Add games', 'import'], ['Play the computer', 'play']]) {
      await button(name).click();
      await page.waitForURL(new RegExp(`#${hash}$`));
      await page.getByRole('button', { name: 'Hindsight, start page' }).click();
      await page.getByRole('heading', { name: 'What is inside' }).waitFor();
    }
    check(true, 'puzzles, games and the computer are one click away, and the logo leads back');
    await page.screenshot({ path: `${SHOTS}/20-first.png`, fullPage: true });
    await page.getByLabel('Your username on Chess.com').fill('ada');
    await button('Find me').click();
    await page.getByRole('group', { name: 'Is this you?' }).waitFor();
    await page.getByRole('switch', { name: /^Review the last/ }).uncheck();
    await button("Yes, that's me").click();
    await page.getByRole('heading', { level: 1, name: HELLO }).waitFor();
    check(/, Ada$/.test(await title()), 'after linking an account the page greets the reader by name');

    // ---- games and ratings ----
    const latest = region('Latest games');
    await latest.getByText(games.at(-1).rival, { exact: false }).first().waitFor({ timeout: 20_000 });
    const rows = latest.getByRole('listitem');
    check(await rows.count() === 5 && (await Promise.all([0, 1, 2, 3, 4].map((i) => rows.nth(i).innerText()))).every((text, i) => text.includes(games.at(-1 - i).rival)), 'the latest games stand there, newest first');
    check(!(await rows.first().innerText()).includes('New') && !(await page.locator('header').innerText()).includes('new game'), 'after the first look nothing counts as new');
    const now = Date.now();
    for (const speed of ['blitz', 'rapid']) {
      const all = games.filter((g) => g.speed === speed);
      const change = all.at(-1).mine - (all.findLast((g) => g.at <= now - 30 * DAY) ?? all[0]).mine;
      const words = change > 0 ? `+${change} in 30 days` : change < 0 ? `−${-change} in 30 days` : 'same for 30 days';
      // The months are read one after the other, so the change takes a moment.
      await region('Your ratings').getByRole('button', { name: new RegExp(speed, 'i') }).filter({ hasText: String(all.at(-1).mine) }).filter({ hasText: words }).waitFor();
      check(true, `the ${speed} rating is right, and so is its change in a month (${words})`);
    }
    await region('Your ratings').getByRole('button', { name: /Rapid/ }).click();
    await page.waitForURL(/#insights-rating$/);
    check(await page.getByLabel('Time control', { exact: true }).inputValue() === 'rapid', 'a rating leads to its history');
    await home();
    const tip = region('Insight of the day');
    const about = await tip.getByRole('heading').innerText();
    await tip.getByRole('button', { name: 'More insights' }).click();
    await page.waitForURL(/#insights-(rating|results|openings|time|style)$/);
    check(about.length > 3, `one insight a day, with the page it comes from (${about})`);
    await home();
    await rows.nth(1).getByRole('button').click();
    await page.waitForURL(/#review-/);
    await button('Back to: Home').click();
    await today.or(region('A plan for your week')).waitFor();
    check(/#home$/.test(page.url()), 'a game opened from here leads back here');

    // ---- the plan ----
    const invitation = region('A plan for your week');
    check(await invitation.getByRole('listitem').count() === 3, 'without a plan, the page names the three things it would begin with');
    await invitation.getByRole('button', { name: 'Make my plan' }).click();
    await page.getByRole('main').getByRole('button', { name: 'Make my plan' }).click();
    await today.waitFor();
    await home();
    await today.waitFor();
    const tasks = await today.getByRole('listitem').count();
    check(tasks > 1 && (await today.innerText()).includes(`0 of ${tasks} done`), `then the tasks of the day are here (${tasks})`);
    await page.screenshot({ path: `${SHOTS}/20-home.png`, fullPage: true });
    const task = today.getByRole('button', { name: /^(Start|Go on) with / });
    const first = (await task.innerText()).replace(/^(Start|Go on) with /, '');
    await task.click();
    await page.waitForURL((url) => !/#home$/.test(url.hash));
    // Whatever it is, its way out leads here again.
    await page.locator('main').getByRole('button', { name: /^(Close|Home)$/ }).first().click();
    await today.waitFor();
    check(/#home$/.test(page.url()), `a task begins with one click, and leads back here (${first})`);

    // ---- the puzzle of the day ----
    const daily = region('Puzzle of the day');
    await daily.getByRole('button', { name: /to move/ }).click();
    await button('Show the answer').click();
    await button('Finish').click();
    await daily.getByText('Done for today').waitFor();
    check(/#home$/.test(page.url()) && (await page.locator('header').innerText()).includes('1 puzzle tried today.'), 'the puzzle of the day leads back here too, and is ticked off');

    // ---- things to start ----
    const start = region('Start something');
    check(/Rating \d+/.test(await start.innerText()), 'the level of the games gives a puzzle rating to begin with');
    await start.getByRole('button', { name: /^Puzzles/ }).click();
    await page.waitForURL(/#solve$/);
    await button('Close').click();
    await start.waitFor();
    for (const [name, hash] of [['Sprint', 'puzzles-sprint'], ['Play', 'play'], ['Review', 'import']]) {
      await start.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await page.waitForURL(new RegExp(`#${hash}$`));
      await home();
    }
    check(true, 'puzzles, a sprint, a game and a review begin with one click');
    const coaches = region('Coaches');
    check(await coaches.getByRole('listitem').count() === 10, 'all ten coaches stand there');
    await coaches.getByRole('button', { name: 'Play against Velvet Max' }).click();
    await page.waitForURL(/#play$/);
    check(await page.getByRole('radio', { name: /^Velvet/ }).isChecked() && await button('Play Velvet').isVisible(), 'and a click on one leads to a game against them');
    await home();
    await coaches.getByRole('button', { name: 'Choose yours' }).click();
    await page.getByRole('dialog', { name: 'Your coach' }).waitFor();
    await page.keyboard.press('Escape');

    // ---- new games ----
    const fresh = [site.play(), site.play()];
    await later(page, 3);
    await page.reload();
    const t = counts(fresh);
    const words = [t.win && `${t.win} won`, t.draw && `${t.draw} drew`, t.loss && `${t.loss} lost`].filter(Boolean).join(', ');
    await page.getByText(`2 new games since your last visit: ${words}.`).waitFor({ timeout: 20_000 });
    check(await latest.getByText('New', { exact: true }).count() === 2, `new games are announced and marked (${words})`);
    await page.reload();
    await latest.waitFor();
    check(!(await page.getByText('since your last visit').isVisible()), 'on the next visit they are not new any more');
    check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}

/** On a phone, first without any account anywhere: the reader brings one game, makes an account, and comes back. */
async function phone() {
  const { browser, page, errors } = await launch({ width: 390, height: 844, mobile: true, settings: { animation: 'off', usernames: ['Black'] } });
  const { button, region, title } = tools(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  const fits = () => page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth; });
  const shown = async () => (await nav.getByRole('button').filter({ visible: true }).allInnerTexts()).map((x) => x.trim());
  try {
    await page.goto(BASE);
    await page.getByRole('heading', { name: 'What is inside' }).waitFor();
    check((await shown()).join() === 'Home,Puzzles,Games,Insights,More', 'on a phone, the menu has five entries');
    await nav.getByRole('button', { name: 'More' }).click();
    const more = page.getByRole('dialog');
    check((await Promise.all(['Play', 'My plan', 'Openings', 'Analysis', 'Options', 'Account'].map((x) => more.getByRole('button', { name: x, exact: true }).isVisible()))).every(Boolean), 'and the rest behind "More"');
    await page.keyboard.press('Escape');
    check(await fits(), 'the first visit fits the screen');

    await seed(page, 'club');
    await page.goto(`${BASE}#home`);
    await region('Latest games').waitFor();
    check(HELLO.test(await title()) && !(await title()).includes(','), 'with a game, but without a name, it greets all the same');
    await page.setViewportSize({ width: 844, height: 390 });
    check((await shown()).join() === 'Home,Puzzles,Games,Insights,More' && await fits(), 'held sideways, the same five stand at the side');
    await page.setViewportSize({ width: 390, height: 844 });

    // ---- with an account ----
    await nav.getByRole('button', { name: 'More' }).click();
    await more.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByRole('button', { name: /^Only in this browser/ }).click();
    await page.getByLabel('Name', { exact: true }).fill('Sam');
    await button('Create account').click();
    await page.getByRole('heading', { level: 1, name: 'Sam', exact: true }).waitFor();
    await nav.getByRole('button', { name: 'Home' }).click();
    await page.getByRole('heading', { level: 1, name: HELLO }).waitFor();
    check(/, Sam$/.test(await title()) && await fits(), 'the account gives the name');
    await page.screenshot({ path: `${SHOTS}/20-phone.png`, fullPage: true });
    await page.goto(`${BASE}#account`);
    await button('Sign out').click();
    await page.getByRole('heading', { level: 1, name: 'Sign in' }).waitFor();
    await nav.getByRole('button', { name: 'Home' }).click();
    const back = region('Sign in');
    await back.waitFor();
    check(!(await page.getByLabel('Your username on Chess.com').isVisible()), 'signed out, the page asks who is there');
    await back.getByRole('button', { name: /^Sam/ }).click();
    await region('Latest games').waitFor();
    check(/, Sam$/.test(await title()), 'and one click opens the account again');
    check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
