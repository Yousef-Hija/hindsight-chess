// Every screen against the axe rules. Also checks that nothing is wider than the page. The suites that use this each take one look.
import { audit, BASE, check, launch, problemsOf, seed } from './lib.mjs';
import { startServer } from './server.mjs';
import { chesscom, linkAda } from './site.mjs';

const problem = (type, wanted = () => true) => `#problem-${problemsOf(type).find(wanted).id}`;

/** A move by keyboard, as someone without a mouse makes it. */
async function typed(page, move) {
  const field = page.getByLabel('Type a move, such as Nf3');
  await field.fill(move);
  await field.press('Enter');
}

const onlyHere = (page) => page.getByRole('button', { name: /^Only in this browser/ }).click();
/** One account, from the form that makes it to the way back in. */
const ACCOUNTS = [
  ['account, new', '#account', (page) => page.getByRole('button', { name: 'Open the file' }).waitFor()],
  ['account, new, only here', '#account', async (page) => { await onlyHere(page); await page.getByRole('switch', { name: 'Password' }).check(); }],
  ['account', '#account', async (page) => {
    await onlyHere(page);
    await page.getByLabel('Name', { exact: true }).fill('Sam');
    await page.getByRole('switch', { name: 'Password' }).check();
    await page.getByRole('textbox', { name: 'Password' }).fill('knight7');
    await page.getByRole('switch', { name: 'Stay signed in' }).uncheck();
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('heading', { name: 'Accounts in this browser' }).waitFor();
  }],
  ['account, picture', '#account', async (page) => { await page.getByRole('button', { name: 'Edit' }).click(); await page.getByRole('dialog').waitFor(); }],
  ['account, password', '#account', async (page) => { await page.getByRole('button', { name: 'Change', exact: true }).click(); await page.getByRole('dialog').waitFor(); }],
  ['signing in', '#account', async (page) => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    await page.getByRole('button', { name: /^Sam/ }).click();
    await page.getByRole('listitem').getByLabel('Password', { exact: true }).waitFor();
  }],
  ['welcome back', '#home', async (page) => { await page.getByRole('button', { name: /^Sam/ }).click(); await page.getByLabel('Password').waitFor(); }],
];

/** The account of before, now on the server. */
const PASSWORD = 'quiet river 12';
const dialogOf = (name) => async (page) => { await page.getByRole('button', { name, exact: true }).click(); await page.getByRole('dialog').waitFor(); };
const ONLINE = [
  ['going online', '#account', dialogOf('Put it online')],
  ['recovery code', '#account', async (page) => {
    await dialogOf('Put it online')(page);
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Your password now').fill('knight7');
    await dialog.getByLabel('Password from now on').fill(PASSWORD);
    await dialog.getByRole('button', { name: 'Put it online' }).click();
    await page.getByRole('heading', { name: 'Your recovery code' }).waitFor();
  }],
  // The code was not kept before the page was left.
  ['account, online', '#account', async (page) => { await page.getByRole('heading', { name: 'You have no recovery code yet' }).waitFor(); await page.getByRole('heading', { name: 'Everything is up to date' }).waitFor(); }],
  ['new code', '#account', dialogOf('Get a new code')], ['signing out', '#account', dialogOf('Sign out')], ['deleting', '#account', dialogOf('Delete this account')],
  ['another account', '#account-signin', (page) => page.getByRole('heading', { level: 1, name: 'Sign in' }).waitFor()], ['password forgotten', '#account-forgot'],
];
/** After the server has signed the device out. */
const ENDED = [
  ['password needed', '#account', (page) => page.getByRole('heading', { name: 'Type your password again' }).waitFor()],
  ['locked, online', '#games', (page) => page.getByRole('heading', { name: 'Hello, Sam' }).waitFor()],
  ['locked, password forgotten', '#games', async (page) => { await page.getByRole('button', { name: 'Forgot your password?' }).click(); await page.getByLabel('Recovery code').waitFor(); }],
];

/** What the link to Chess.com brings. */
const LINKED = [
  ['account, linked', '#account', (page) => page.getByText(/games are in your statistics/).waitFor()],
  ['unlinking', '#account', async (page) => { await page.getByRole('button', { name: 'Unlink' }).click(); await page.getByRole('dialog').waitFor(); }],
  ...['', '-rating', '-results', '-time', '-style', '-puzzles'].map((id) => [`insights${id}`, `#insights${id}`, (page) => page.locator('main dl').first().waitFor()]),
  ['insights-openings', '#insights-openings', async (page) => { await page.getByRole('button', { name: /^Philidor Defense/ }).click(); await page.getByRole('heading', { name: 'Variations' }).waitFor(); }],
  ['plan, new', '#plan', (page) => page.getByRole('button', { name: 'Make my plan' }).waitFor()],
  ['plan', '#plan', async (page) => {
    await page.getByRole('button', { name: 'Make my plan' }).click();
    await page.getByRole('button', { name: 'Set goal' }).click();
    await page.getByRole('region', { name: /^Rating goal: / }).waitFor();
  }],
  ['home, linked', '#home', (page) => page.getByRole('region', { name: 'Your ratings' }).waitFor()],
  ['plan, change', '#plan', async (page) => { await page.getByRole('button', { name: 'Change', exact: true }).click(); await page.getByRole('dialog').waitFor(); }],
];

/** A game against a coach. All pages share the one that is going on, so these come one after the other. */
const PLAYING = [
  ['playing', '#play', async (page) => {
    await page.getByRole('radio', { name: /^Velvet/ }).click();
    await page.getByRole('button', { name: 'Play Velvet' }).click();
    await page.getByRole('button', { name: 'Resign' }).waitFor();
  }],
  ['game over', '#play', async (page) => {
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.getByRole('dialog').waitFor();
  }],
];

/** What a first visit shows, before there are any games. */
const EMPTY = [
  ['puzzles, first visit', '#puzzles', (page) => page.getByText(/puzzles, each with/).waitFor()], ['puzzle results, empty', '#puzzles-history'],
  ['welcome', '#home'], ['games, empty', '#games'], ['train, empty', '#train'], ['insights, empty', '#insights'], ['insights-puzzles, empty', '#insights-puzzles'], ['plan, first visit', '#plan'], ['openings, empty', '#openings'], ['game not found', '#review-none'],
];

const SCREENS = (id) => [
  ['home', '#home', (page) => page.getByRole('region', { name: 'Latest games' }).waitFor()], ['games', '#games'], ['import', '#import'], ['play', '#play'], ['train', '#train'], ['insights', '#insights'], ['insights-moves', '#insights-moves', (page) => page.getByRole('heading', { name: 'Traps set and sprung' }).waitFor()], ['openings', '#openings'], ['options', '#preferences'],
  ['analysis', '#analysis', (page) => page.getByText(/^Depth \d/).waitFor({ timeout: 15_000 })],
  ['report', `#review-${id}`, (page) => page.getByRole('tab', { name: 'Report' }).waitFor()],
  ...['Moves', 'Moments', 'Retry', 'Story'].map((t) => [t.toLowerCase(), `#review-${id}`, (page) => page.getByRole('tab', { name: t }).click()]),
  ['coaches', `#review-${id}`, async (page) => { await page.getByRole('button', { name: /Choose another$/ }).click(); await page.getByRole('dialog').getByLabel('Voices').waitFor(); }],
  ['share', `#review-${id}`, async (page) => { await page.getByRole('button', { name: 'Share' }).click(); await page.locator('dialog img').waitFor(); }],
  ['shortcuts', '#games', (page) => page.keyboard.press('?')],
  ['puzzles, search', '#puzzles', async (page) => { await page.getByRole('searchbox').fill('rook'); await page.getByRole('region', { name: 'Endings to play out' }).waitFor(); }],
  ['theme', '#puzzles-theme-fork', (page) => page.getByText(/^(White|Black) to move$/).first().waitFor()],
  ['puzzle openings', '#puzzles-openings'], ['one opening', '#puzzles-opening-sicilian-defense'], ['puzzle of the day', '#puzzles-daily'], ['battle', '#puzzles-battle'],
  ['new mix', '#puzzles-mixes', (page) => page.getByRole('button', { name: 'New mix' }).click()],
  ['solving', '#puzzles-daily', async (page) => { await page.getByRole('button', { name: /^Solve( again)?$/ }).click(); await page.getByRole('button', { name: 'Hint' }).click(); }],
  ['solved', '#puzzles-daily', async (page) => {
    await page.getByRole('button', { name: /^Solve( again)?$/ }).click();
    await page.getByRole('button', { name: 'Show the answer' }).click();
    await page.getByRole('button', { name: 'Finish' }).waitFor({ timeout: 15_000 });
  }],
  ['sprint', '#puzzles-sprint', async (page) => { await page.getByRole('button', { name: /3 minutes/ }).click(); await page.getByRole('timer', { name: 'Time left' }).waitFor(); }],
  ['puzzle results', '#puzzles-history'],
  ['problems', '#puzzles-problems', (page) => page.getByText(/problems, each with/).waitFor()],
  ...['mate2', 'pieces', 'rules'].map((t) => [`problems, ${t}`, `#puzzles-problems-${t}`, (page) => page.getByText(/ Elo \(estimate\)$/).first().waitFor()]),
  ['problem, hint', problem('mate3'), async (page) => { await page.getByRole('button', { name: 'Hint' }).click(); await page.getByText(/^Look at the/).waitFor(); }],
  ['problem, solution', problem('mate2'), async (page) => {
    await page.getByRole('button', { name: 'Show the solution' }).click();
    await page.getByRole('region', { name: 'All variations' }).waitFor();
  }],
  ['proof game', problem('proof'), (page) => page.getByRole('heading', { name: 'The game has to end here' }).waitFor()],
  ['small board', problem('boards', (p) => p.rows.split('/').length === 5)], ['cylinder', problem('boards', (p) => p.twist === 'cylinder')],
  ['grasshopper', problem('pieces', (p) => /g/i.test(p.rows))], ['grid chess', problem('rules', (p) => p.twist === 'grid')],
  ['endgames', '#puzzles-endgames'], ['ending, hint', '#endgame-pawn-win', async (page) => { await page.getByRole('button', { name: 'Hint', disabled: false }).click(); await page.getByText(/^Move the piece on/).waitFor(); }],
  ['ending, stages', '#endgame-rook', (page) => page.getByText(/^Shortest way/).waitFor({ timeout: 15_000 })],
  ['ending, slip', '#endgame-rook-promotion', async (page) => { await typed(page, 'f8=Q'); await page.getByText(/^Stalemate/).waitFor(); }],
  ['ending, over', '#endgame-rook-promotion', async (page) => {
    await typed(page, 'f8=R');
    await page.getByRole('button', { name: 'Take back a move', disabled: false }).waitFor();
    await typed(page, 'Rh8');
    await page.getByRole('heading', { name: 'How it works' }).waitFor();
  }],
  ['win or draw?', '#endgame-win-or-draw', async (page) => { await page.getByRole('button', { name: 'Draw', disabled: false }).click(); await page.getByRole('button', { name: 'Next position' }).waitFor(); }],
  ...['Themes', 'Board', 'Pieces', 'Labels', 'Page'].map((t) => [`look, ${t.toLowerCase()}`, `#review-${id}`, async (page) => {
    await page.getByRole('button', { name: 'Change the look' }).filter({ visible: true }).click();
    await page.getByRole('dialog').getByRole('tab', { name: t, exact: true }).click();
  }]),
];

const PAGES = 4;

/** Takes a review off this device, as if only another one had it. */
const loseReview = (page, id) => page.evaluate(async (key) => {
  const db = await new Promise((res) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); });
  const tx = db.transaction('reviews', 'readwrite');
  tx.objectStore('reviews').delete(key);
  await new Promise((res) => { tx.oncomplete = res; });
  db.close();
}, id);

/** Opens every screen in one look and checks it. The accounts have a browser of their own, beside all the rest. */
export async function everyScreen({ dark = false, mobile = false }) {
  const problems = [];
  let screens = 0;
  const visit = async (page, list) => {
    for (const [name, hash, act] of list) {
      await page.goto('about:blank');
      await page.goto(BASE + hash);
      await page.locator('main h1, main .board').first().waitFor();
      await act?.(page);
      for (const found of await audit(page)) problems.push(`${name}: ${found}`);
      screens++;
    }
  };
  const look = { dark, mobile, bypassCSP: true, serviceWorkers: 'block', ...(mobile ? { width: 390, height: 844 } : {}), settings: { animation: 'off', usernames: ['Black'] } };

  const pages = async ({ context, page }) => {
    await visit(page, EMPTY);
    const all = SCREENS(await seed(page, 'trap', 'club'));
    // Several pages work through one list, each taking the next screen.
    await Promise.all(Array.from({ length: PAGES }, async () => {
      const own = await context.newPage();
      own.setDefaultTimeout(10_000);
      for (let next; (next = all.shift()); ) await visit(own, [next]);
      await own.close();
    }));
    await visit(page, PLAYING);
    await chesscom(context);
    await linkAda(page, BASE);
    await visit(page, LINKED);
  };
  const accounts = async ({ context, page }, server) => {
    await server.join(context);
    page.setDefaultTimeout(10_000);
    const id = await seed(page, 'trap', 'club');
    await visit(page, ACCOUNTS);
    // Back in, and then a tab that doesn't know the password yet.
    await page.getByLabel('Password').fill('knight7');
    await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
    await page.getByRole('region', { name: 'Latest games' }).waitFor();
    await visit(await context.newPage(), [['locked', '#games', (p) => p.getByRole('heading', { name: 'Hello, Sam' }).waitFor()]]);
    await visit(page, ONLINE);
    await loseReview(page, id);
    server.leave(context);
    await visit(page, [['review away', `#review-${id}`, (p) => p.getByRole('heading', { name: 'The review is on another device' }).waitFor()]]);
    server.back(context);
    await server.host.db.query('delete from auth.sessions');
    await visit(page, ENDED);
  };

  const [one, two, server] = await Promise.all([launch(look), launch(look), startServer()]);
  try {
    await Promise.all([pages(one), accounts(two, server)]);
  } finally {
    await Promise.all([one.browser.close(), two.browser.close(), server.host.close()]);
  }
  if (problems.length) console.log(problems.join('\n'));
  check(problems.length === 0, `${screens} screens pass the axe rules and fit the page (${problems.length} problems)`);
}
