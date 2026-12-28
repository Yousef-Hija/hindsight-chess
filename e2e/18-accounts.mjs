// Accounts that stay in one browser: making one, locking it, two people, two tabs at once, and a file for another device.
import { BASE, check, importPgn, launch, seed, SHOTS } from './lib.mjs';

const PGN = '[White "Ana"]\n[Black "Bo"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const menu = (page) => page.getByRole('navigation', { name: 'Main' });
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true });
/** Nothing in this suite is for the server. */
const onlyHere = (page) => page.getByRole('button', { name: /^Only in this browser/ }).click();
/** What the start page shows once there are games. Nobody sees it without signing in. */
const latest = (page) => page.getByRole('region', { name: 'Latest games' });
const NONE = 'None here yet';
/** The list of games, with the names of the players. */
const games = async (page) => {
  await go(page, 'games');
  await heading(page, 'Your games').waitFor();
  return page.locator('main').innerText();
};

export default async function () {
  const { browser, context, page, errors } = await launch({ settings: { board: 'blue', theme: 'light', usernames: ['Ana'] } });
  let file;
  try {
    await seed(page, 'club');
    await menu(page).getByRole('button', { name: 'Account' }).click();
    await heading(page, 'Create an account').waitFor();
    await page.getByText('What you have done here so far goes into the account: 1 game.').waitFor();
    await onlyHere(page);
    check(await page.getByRole('button', { name: 'Create account' }).isDisabled(), 'an account needs a name');
    await page.getByLabel('Name', { exact: true }).fill('Sam');
    await page.getByRole('group', { name: 'Piece' }).getByRole('button', { name: 'Rook' }).click();
    await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'Purple' }).click();
    await page.getByRole('switch', { name: 'Password' }).check();
    await page.getByRole('textbox', { name: 'Password' }).fill('knight7');
    await page.getByRole('switch', { name: 'Stay signed in' }).uncheck();
    await page.getByRole('button', { name: 'Create account' }).click();
    await heading(page, 'Sam').waitFor();
    check(await menu(page).getByRole('button', { name: 'Sam, your account' }).isVisible(), 'the first account is there, and the menu shows it');
    await page.screenshot({ path: `${SHOTS}/18-account.png` });
    check(!(await games(page)).includes(NONE), 'it has the games that were here before');

    // ---- a second tab ----
    const tab = await context.newPage();
    tab.setDefaultTimeout(8000);
    await tab.goto(BASE);
    await heading(tab, 'Hello, Sam').waitFor();
    check(!(await tab.getByRole('navigation').isVisible()) && !(await latest(tab).isVisible()), 'a new tab asks for the password and shows nothing else');
    await tab.getByLabel('Password').fill('bishop');
    await tab.getByRole('button', { name: 'Sign in' }).click();
    await tab.getByRole('alert').filter({ hasText: 'That is not the password.' }).waitFor();
    check(await tab.getByLabel('Password').evaluate((x) => x === document.activeElement), 'a wrong password is refused, and the next try can start at once');
    await tab.keyboard.type('knight7');
    await tab.keyboard.press('Enter');
    await latest(tab).waitFor();
    check(/^(Hello|Good (morning|afternoon|evening)), Sam$/.test(await tab.getByRole('heading', { level: 1 }).innerText()), 'the right one opens the account, and the start page says hello');

    await go(page, 'account');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await heading(page, 'Sign in').waitFor();
    await latest(tab).waitFor({ state: 'detached' });
    await tab.getByRole('region', { name: 'Sign in' }).getByRole('button', { name: /^Sam/ }).waitFor();
    check((await games(tab)).includes(NONE), 'signing out closes a locked account in every tab, and the start page offers to sign in');
    await tab.close();
    check(await page.evaluate(() => document.documentElement.dataset.mode) === 'light', 'the look stays as it was');

    // ---- a second person ----
    await page.getByRole('button', { name: 'New account' }).click();
    await onlyHere(page);
    await page.getByLabel('Name', { exact: true }).fill('sam');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('alert').filter({ hasText: 'There is already an account named sam.' }).waitFor();
    check(true, 'no two accounts have the same name');
    await page.getByLabel('Name', { exact: true }).fill('Kim');
    await page.getByRole('button', { name: 'Create account' }).click();
    await heading(page, 'Kim').waitFor();
    await importPgn(page, PGN);
    await page.locator('.board .piece').first().waitFor();
    check(/Bo/.test(await games(page)), 'the second account has games of its own');
    await go(page, 'account');
    await page.getByRole('button', { name: /^Sam/ }).click();
    await page.getByLabel('Password').fill('knight7');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await menu(page).getByRole('button', { name: 'Sam, your account' }).waitFor();
    await latest(page).waitFor();
    check(!/\bBo\b/.test(await games(page)), 'and the first one doesn\'t see them');

    // ---- name, picture, password ----
    await go(page, 'account');
    await page.getByRole('button', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name', { exact: true }).fill('Sam Lee');
    await dialog.locator('input[type=file]').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('no picture') });
    await dialog.getByRole('alert').filter({ hasText: 'not a picture' }).waitFor();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT });
    await dialog.getByRole('button', { name: 'Remove the photo' }).waitFor();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await heading(page, 'Sam Lee').waitFor();
    check((await menu(page).getByRole('button', { name: 'Sam Lee, your account' }).locator('img').getAttribute('src')).startsWith('data:image/jpeg'), 'name and photo can be changed');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await dialog.getByLabel('Your password now').fill('knight7');
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Remove the password' }).click();
    await page.getByRole('button', { name: 'Set a password' }).waitFor();
    check(true, 'the password can be taken away again');

    // ---- a file for another device ----
    const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as a file' }).click()]);
    file = await saved.path();
    check(/^hindsight-.*\.json\.gz$/.test(saved.suggestedFilename()), 'the account can be saved as a file');
    const other = await launch({ width: 390, height: 844, mobile: true });
    try {
      const phone = other.page;
      await phone.goto(`${BASE}#puzzles`);
      await phone.getByRole('button', { name: 'More' }).click();
      await phone.getByRole('dialog').getByRole('button', { name: 'Account' }).click();
      await heading(phone, 'Create an account').waitFor();
      await onlyHere(phone);
      await phone.locator('input[aria-label="Account file"]').setInputFiles(file);
      await phone.getByText('Sam Lee\'s file brings 1 game and 0 puzzle results.').waitFor();
      check(await phone.getByLabel('Name', { exact: true }).inputValue() === 'Sam Lee', 'on a phone, the file fills in name and picture');
      await phone.getByRole('button', { name: 'Create account' }).click();
      await phone.getByRole('status').filter({ hasText: 'Your file is unpacked: 1 game, 1 review.' }).waitFor();
      await phone.screenshot({ path: `${SHOTS}/18-phone.png` });
      check(!(await games(phone)).includes(NONE), 'and brings the games');
      check(await phone.evaluate(() => document.documentElement.dataset.mode) === 'light', 'and the look');
      check(other.errors.length === 0, `no errors on the phone ${other.errors.join(' | ')}`);
    } finally {
      await other.browser.close();
    }

    // ---- gone for good ----
    const left = await context.newPage();
    left.setDefaultTimeout(8000);
    await left.goto(BASE);
    await latest(left).waitFor();
    await page.getByRole('button', { name: 'Delete this account' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete the account' }).click();
    await heading(page, 'Sign in').waitFor();
    const list = await page.locator('main').innerText();
    check(!list.includes('Sam') && list.includes('Kim'), 'a deleted account is gone, the other one is still there');
    const notice = left.getByRole('alert').filter({ hasText: 'This account was deleted in another tab.' });
    await notice.waitFor();
    check(!(await left.getByText('no space left').isVisible()), 'another tab that had it open says so');
    await notice.getByRole('button', { name: 'Reload' }).click();
    check((await games(left)).includes(NONE), 'and has nothing of it after loading again');
    check(!(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))).includes('hindsight'), 'its storage is empty');
    check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
