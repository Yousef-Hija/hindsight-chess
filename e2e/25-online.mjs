// Accounts that are online: made on one device and used on others, with the real rules of the server behind them.
import { readFileSync } from 'node:fs';
import { BASE, check, importPgn, launch, seed, SHOTS } from './lib.mjs';
import { startServer } from './server.mjs';

const PASSWORD = 'quiet river 12';
const NEXT = 'loud mountain 34';
const PGN = '[White "Ana"]\n[Black "Bo"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';

const heading = (page, name, level = 1) => page.getByRole('heading', { level, name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const alert = (page, text) => page.getByRole('alert').filter({ hasText: text }).waitFor();
const card = (page) => page.getByRole('region', { name: 'On your devices' });
const account = async (page, id = '') => {
  await page.goto('about:blank');
  await page.goto(`${BASE}#account${id}`);
};
/** Waits for everything to be sent and fetched. */
const inStep = (page) => card(page).getByRole('heading', { name: 'Everything is up to date' }).waitFor();
const sync = async (page) => {
  await account(page);
  await inStep(page);
};
const games = async (page) => {
  await page.goto(`${BASE}#games`);
  await heading(page, 'Your games').waitFor();
  return page.locator('main').innerText();
};
const keepCode = async (page) => {
  const code = (await page.getByLabel('Recovery code', { exact: true }).innerText()).split(/\s+/).join('-');
  await page.getByRole('checkbox', { name: /^I have written it down/ }).check();
  await button(page, 'Continue').click();
  return code;
};
async function signIn(page, name, password) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Sign in').click();
}

export default async function () {
  const server = await startServer();
  const devices = [];
  const device = async (options) => {
    const d = await launch(options);
    await server.join(d.context);
    devices.push(d);
    return d;
  };
  try {
    // ---- a new account ----
    const desk = await device({ permissions: ['clipboard-read', 'clipboard-write'], settings: { usernames: ['Ana'] } });
    const a = desk.page;
    await seed(a, 'club');
    check(server.host.log.length === 0, 'without an account, nothing is asked of the server');
    await account(a);
    await heading(a, 'Create an account').waitFor();
    check(await a.getByRole('button', { name: /^On all your devices/ }).getAttribute('aria-pressed') === 'true', 'a new account is for all devices, unless the reader wants something else');
    await a.getByText(/kept on a server in Ireland/).waitFor();
    await a.getByLabel('Name', { exact: true }).fill('Sam');
    await a.getByLabel('Password', { exact: true }).fill('chess');
    await button(a, 'Create account').click();
    await alert(a, 'The password needs at least 8 characters.');
    await a.getByLabel('Password', { exact: true }).fill('password1');
    await button(a, 'Create account').click();
    await alert(a, 'This password is too easy to guess.');
    check(server.host.log.length === 0, 'a poor password is refused before anything is sent');
    await a.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await button(a, 'Create account').click();
    await heading(a, 'Your recovery code').waitFor();
    check(await button(a, 'Continue').isDisabled(), 'the recovery code has to be kept before it goes on');
    await button(a, 'Copy').click();
    await button(a, 'Copied').waitFor();
    const [saved] = await Promise.all([a.waitForEvent('download'), button(a, 'Save as a file').click()]);
    const copied = await a.evaluate(() => navigator.clipboard.readText());
    const code = await keepCode(a);
    const note = readFileSync(await saved.path(), 'utf8');
    check(copied === code && note.includes(code) && note.includes('Sam') && note.includes('#account-forgot'), 'it can be copied, or saved as a file that says what it is for');
    await heading(a, 'Sam').waitFor();
    await inStep(a);
    await a.screenshot({ path: `${SHOTS}/25-account.png` });
    check(/1 game/.test(await a.locator('main').innerText()), 'what was here before is in the account');

    // ---- a phone ----
    const phone = await device({ width: 390, height: 844, mobile: true });
    const b = phone.page;
    await b.goto(BASE);
    await button(b, 'sign in').click();
    await heading(b, 'Sign in').waitFor();
    await signIn(b, 'sam', 'something else');
    await alert(b, 'The name or the password is not right.');
    await signIn(b, 'sam', PASSWORD);
    await heading(b, 'Sam').waitFor();
    await inStep(b);
    await b.screenshot({ path: `${SHOTS}/25-phone.png` });
    check(!(await games(b)).includes('None here yet'), 'on a phone, name and password bring the games');
    await b.locator('main li button, main tbody tr').first().click();
    await b.getByRole('tab', { name: 'Report' }).waitFor();
    check(true, 'and their reviews');

    // ---- there and back ----
    await importPgn(a, PGN);
    await a.locator('.board .piece').first().waitFor();
    await sync(a);
    await sync(b);
    check(/\bBo\b/.test(await games(b)), 'a game that is added on one device is on the other');

    // ---- a device with something on it ----
    const third = await device({ width: 1024, height: 768 });
    const c = third.page;
    await seed(c, 'trap');
    await account(c, '-signin');
    await signIn(c, 'Sam', PASSWORD);
    await heading(c, 'Take along what is here?', 2).waitFor();
    await c.getByText('This browser already has 1 game from before you signed in.').waitFor();
    await button(c, 'Yes, add it').click();
    await heading(c, 'Sam').waitFor();
    await inStep(c);
    await sync(a);
    check(/3 games/.test(await a.locator('main').innerText()), 'what a device had before can go into the account');

    // ---- without a connection ----
    server.leave(desk.context);
    await account(a);
    await card(a).getByRole('heading', { name: 'The server doesn\'t answer' }).waitFor();
    check(!(await games(a)).includes('None here yet'), 'without the server, everything goes on');
    server.back(desk.context);
    await account(a);
    await inStep(a);

    // ---- a new password ----
    await button(a, 'Change').click();
    const dialog = a.getByRole('dialog');
    await dialog.getByLabel('Your password now').fill(PASSWORD);
    await button(dialog, 'Next').click();
    await dialog.getByLabel('New password').fill(NEXT);
    await button(dialog, 'Save').click();
    await dialog.waitFor({ state: 'detached' });
    await inStep(a);
    await b.goto('about:blank');
    await b.goto(`${BASE}#puzzles`);
    await alert(b, 'Type your password again.');
    await button(b, 'Your account').click();
    await card(b).getByLabel('Password', { exact: true }).fill(PASSWORD);
    await button(card(b), 'Go on').click();
    await alert(b, 'That is not the password.');
    await card(b).getByLabel('Password', { exact: true }).fill(NEXT);
    await button(card(b), 'Go on').click();
    await inStep(b);
    check(true, 'after a new password, the other devices ask for it');
    // This one was closed in the meantime, and is opened again.
    await account(c);
    await card(c).getByRole('heading', { name: 'Type your password again' }).waitFor();
    await c.reload();
    await heading(c, 'Hello, Sam').waitFor();
    check(!(await c.getByRole('navigation').isVisible()), 'and from the next visit on they show nothing before');

    // ---- the password is forgotten ----
    await button(c, 'Forgot your password?').click();
    await c.getByLabel('Recovery code').fill('AAAA-BBBB-CCCC-DDDD-EEEE');
    await c.getByLabel('New password').fill('third time lucky');
    await button(c, 'Set the new password').click();
    await alert(c, 'The name or the recovery code is not right.');
    await c.getByLabel('Recovery code').fill(code.toLowerCase().replaceAll('-', ' '));
    await button(c, 'Set the new password').click();
    await heading(c, 'Your new recovery code', 2).waitFor();
    const second = await keepCode(c);
    check(second !== code, 'the recovery code sets a new password and is replaced by another one');
    await c.getByRole('navigation', { name: 'Main' }).first().waitFor();
    await sync(c);

    // ---- signing out ----
    await button(c, 'Sign out').click();
    await c.getByRole('button', { name: /^Keep it here/, disabled: false }).click();
    await heading(c, 'Sign in').waitFor();
    server.leave(third.context);
    await c.getByRole('button', { name: /^Sam/ }).click();
    await c.getByRole('listitem').getByLabel('Password', { exact: true }).fill('third time lucky');
    await button(c.getByRole('listitem'), 'Sign in').click();
    await c.getByRole('heading', { level: 1, name: /, Sam$/ }).waitFor();
    await alert(c, 'You signed in without a connection');
    check(!(await games(c)).includes('None here yet'), 'an account that is kept here opens without a connection, too');
    server.back(third.context);
    await account(c);
    await card(c).getByLabel('Password', { exact: true }).fill('third time lucky');
    await button(card(c), 'Go on').click();
    await inStep(c);
    await button(c, 'Sign out').click();
    await c.getByRole('button', { name: /^Remove it from this device/, disabled: false }).click();
    await heading(c, 'Create an account').waitFor();
    const left = await c.evaluate(async () => ({ databases: (await indexedDB.databases()).map((d) => d.name), kept: JSON.stringify({ ...localStorage, ...sessionStorage }) }));
    check(!left.databases.includes('hindsight') && !/Sam|session/.test(left.kept), 'removed, nothing of it is left on the device');

    // ---- gone everywhere ----
    await account(a);
    await card(a).getByLabel('Password', { exact: true }).fill('third time lucky');
    await button(card(a), 'Go on').click();
    await inStep(a);
    await button(a, 'Delete this account').click();
    await dialog.getByLabel('Your password').fill('wrong one');
    await button(dialog, 'Delete the account').click();
    await alert(dialog, 'That is not the password.');
    await dialog.getByLabel('Your password').fill('third time lucky');
    await button(dialog, 'Delete the account').click();
    await heading(a, 'Create an account').waitFor();
    const rest = await server.host.db.query('select (select count(*) from auth.users) as people, (select count(*) from hindsight.accounts) as accounts, (select count(*) from hindsight.documents) as documents');
    check(Object.values(rest.rows[0]).every((n) => Number(n) === 0), 'deleted, the server has nothing of it either');
    await account(b);
    await card(b).getByRole('heading', { name: /^(This account was deleted|Type your password again)$/ }).waitFor();
    await card(b).getByRole('heading', { name: 'This account was deleted' }).waitFor();
    await button(b, 'Keep it in this browser').click();
    await heading(b, 'Use it on all your devices', 2).waitFor();
    check(!(await games(b)).includes('None here yet'), 'another device can keep what it has');

    // ---- and online again ----
    await account(b);
    await button(b, 'Put it online').click();
    await b.getByRole('dialog').getByLabel('Your password now').fill(NEXT);
    await b.getByRole('dialog').getByLabel('Password from now on').fill(NEXT);
    await button(b.getByRole('dialog'), 'Put it online').click();
    await heading(b, 'Your recovery code').waitFor();
    await keepCode(b);
    await inStep(b);
    await account(a, '-signin');
    await signIn(a, 'Sam', NEXT);
    await heading(a, 'Sam').waitFor();
    await inStep(a);
    check(/3 games/.test(await a.locator('main').innerText()), 'and an account of one browser can go online later');
    const errors = devices.flatMap((d) => d.errors).filter((e) => !/Failed to load resource/.test(e));
    check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
  } finally {
    for (const d of devices) await d.browser.close();
    await server.host.close();
  }
}
