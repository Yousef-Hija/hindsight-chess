// One life of an online account on the real server: "npm run online:round", with the app at BASE. A computer and a phone share an
// account with a random name, and it is deleted at the end whatever happens. The numbered suites never go to the real server.
import { randomBytes } from 'node:crypto';
import { ONLINE } from '../src/config/online.ts';
import { addressOf } from '../supabase/functions/account/names.ts';
import { account, alert, button, card, emptyAll, games, heading, inStep, keepCode, signIn, sync } from './account.mjs';
import { BASE, check, importPgn, launch, seed } from './lib.mjs';

const name = `Test ${randomBytes(5).toString('hex')}`;
const [first, second] = [0, 1].map(() => randomBytes(12).toString('base64url'));
const PGN = '[White "Ana"]\n[Black "Bo"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';

/** Deletes the account without the app, if it is still there. True when there was one. */
const wipe = (page, email) => page.evaluate(async ({ url, key, email, passwords }) => {
  for (const password of passwords) {
    const pass = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    if (!pass.ok) continue;
    const { access_token: token } = await pass.json();
    await fetch(`${url}/functions/v1/account`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ do: 'delete' }) });
    return true;
  }
  return false;
}, { ...ONLINE, email, passwords: [first, second] });

console.log(`${BASE} with ${ONLINE.url}`);
const [desk, phone] = await Promise.all([launch(), launch({ width: 390, height: 844, mobile: true })]);
const [a, b] = [desk.page, phone.page];
for (const page of [a, b]) page.setDefaultTimeout(20_000);
const began = Date.now();
let failed = null;
try {
  await seed(a, 'club', 'trap');
  await account(a);
  await a.getByLabel('Name', { exact: true }).fill(name);
  await a.getByLabel('Password', { exact: true }).fill(first);
  const from = Date.now();
  await button(a, 'Create account').click();
  await heading(a, 'Your recovery code').waitFor();
  const made = Date.now() - from;
  const code = await keepCode(a);
  await inStep(a);
  check(true, `an account is made (${made} ms)`);

  await b.goto(BASE);
  await button(b, 'sign in').click();
  await signIn(b, name, 'something else');
  await alert(b, 'The name or the password is not right.');
  await signIn(b, name.toUpperCase(), first);
  await heading(b, name).waitFor();
  await inStep(b);
  check(/\b2 games\b/.test(await games(b)), 'a phone gets its games');
  await b.locator('main li button, main tbody tr').first().click();
  await b.getByRole('tab', { name: 'Report' }).waitFor();
  check(true, 'and a review');

  await importPgn(b, PGN);
  await b.locator('.board .piece').first().waitFor();
  await sync(b);
  await sync(a);
  check(/\b3 games\b/.test(await games(a)), 'what the phone adds is on the computer');

  await button(b, 'Sign out').click();
  await b.getByRole('button', { name: /^Remove it from this device/, disabled: false }).click();
  await heading(b, 'Create an account').waitFor();
  await account(b, '-forgot');
  await b.getByLabel('Name', { exact: true }).fill(name);
  await b.getByLabel('Recovery code').fill(code);
  await b.getByLabel('New password').fill(second);
  await button(b, 'Set the new password').click();
  await heading(b, 'Your new recovery code', 2).waitFor();
  check((await keepCode(b)) !== code, 'the recovery code sets a new password');
  await heading(b, name).waitFor();
  await inStep(b);
  await account(a);
  await card(a).getByLabel('Password', { exact: true }).fill(second);
  await button(card(a), 'Go on').click();
  await inStep(a);
  check(true, 'and the computer asks for it');

  await emptyAll(a);
  await sync(b);
  check((await games(b)).includes('None here yet'), 'deleting everything empties both');

  await account(a);
  await button(a, 'Delete this account').click();
  await a.getByRole('dialog').getByLabel('Your password').fill(second);
  await button(a.getByRole('dialog'), 'Delete the account').click();
  await heading(a, 'Create an account').waitFor();
  await account(b);
  await card(b).getByRole('heading', { name: 'This account was deleted' }).waitFor();
  await account(a, '-signin');
  await signIn(a, name, second);
  await alert(a, 'The name or the password is not right.');
  check(true, 'deleted, it is gone everywhere');
  const errors = [...desk.errors, ...phone.errors].filter((e) => !/Failed to load resource/.test(e));
  check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
} catch (e) {
  failed = e;
} finally {
  const left = await wipe(a, await addressOf(name)).catch((e) => e);
  if (left) console.log(left === true ? 'The account was still there. It is deleted now.' : `The account ${name} may still be there: ${left.message}`);
  await Promise.all([desk, phone].map((d) => d.browser.close()));
}
console.log(failed ? `FAILED: ${failed.message}` : `All fine (${Math.round((Date.now() - began) / 1000)} s)`);
process.exit(failed ? 1 : 0);
