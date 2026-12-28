// What a person does with an online account, for the suites that need one.
import { BASE } from './lib.mjs';

export const heading = (page, name, level = 1) => page.getByRole('heading', { level, name, exact: true });
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const alert = (page, text) => page.getByRole('alert').filter({ hasText: text }).waitFor();
export const card = (page) => page.getByRole('region', { name: 'On your devices' });
export const account = async (page, id = '') => {
  await page.goto('about:blank');
  await page.goto(`${BASE}#account${id}`);
};
/** Waits for everything to be sent and fetched. */
export const inStep = (page) => card(page).getByRole('heading', { name: 'Everything is up to date' }).waitFor();
export const sync = async (page) => {
  await account(page);
  await inStep(page);
};
export const games = async (page) => {
  await page.goto(`${BASE}#games`);
  await heading(page, 'Your games').waitFor();
  return page.locator('main').innerText();
};
export const keepCode = async (page) => {
  const code = (await page.getByLabel('Recovery code', { exact: true }).innerText()).split(/\s+/).join('-');
  await page.getByRole('checkbox', { name: /^I have written it down/ }).check();
  await button(page, 'Continue').click();
  return code;
};
export async function signIn(page, name, password) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Sign in').click();
}
/** "Delete everything" under Options. */
export async function emptyAll(page) {
  await page.goto('about:blank');
  await page.goto(`${BASE}#preferences`);
  await button(page, 'Delete').click();
  const sure = page.getByRole('dialog', { name: 'Delete everything?' });
  await sure.getByText('from your account, on all your devices').waitFor();
  await button(sure, 'Delete everything').click();
  await page.getByText('Everything was deleted.', { exact: true }).waitFor();
}
