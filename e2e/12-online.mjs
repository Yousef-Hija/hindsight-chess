// Games by username. The two sites are played by recorded answers, so this runs without them.
import { audit, BASE, check, launch, SHOTS } from './lib.mjs';

const pgn = (white, black, result, date, control, extra = '') => `[Event "Live Chess"]
[Site "Somewhere"]
[Date "${date}"]
[UTCDate "${date}"]
[UTCTime "18:30:00"]
[White "${white}"]
[Black "${black}"]
[Result "${result}"]
[WhiteElo "1512"]
[BlackElo "1498"]
[TimeControl "${control}"]
${extra}
1. e4 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:02:58]} 2. Nf3 {[%clk 0:02:55]} 2... Nc6 {[%clk 0:02:50.1]} 3. Bb5 {[%clk 0:02:51]} ${result}
`;

const PLAYER = 'https://api.chess.com/pub/player/ada/games';
const chesscomGame = (n, white, black, result, date, control, time_class, rules = 'chess') =>
  ({ url: `https://www.chess.com/game/live/${n}`, pgn: pgn(white, black, result, date, control), time_control: control, end_time: Date.parse(`${date.replaceAll('.', '-')}T18:40:00Z`) / 1000, rated: true, time_class, rules });
const NOVEMBER = [chesscomGame(1, 'Ada', 'Bo', '1-0', '2026.11.03', '600', 'rapid'), chesscomGame(2, 'Cy', 'Ada', '1-0', '2026.11.20', '180+2', 'blitz')];
const DECEMBER = [
  chesscomGame(3, 'Ada', 'Di', '1/2-1/2', '2026.12.01', '180+2', 'blitz'), chesscomGame(4, 'Ada', 'Ed', '1-0', '2026.12.05', '180+2', 'blitz', 'chess960'),
  chesscomGame(5, 'Flo', 'Ada', '0-1', '2026.12.12', '180+2', 'blitz'),
];

const LICHESS = [
  { id: 'aaaaaaaa', variant: 'standard', pgn: pgn('Gus', 'Zoe', '1-0', '2026.12.10', '300+3'), clocks: [30003, 30003, 29871, 29512, 29764], createdAt: Date.parse('2026-12-10T18:30:00Z'), lastMoveAt: Date.parse('2026-12-10T18:31:00Z') },
  { id: 'bbbbbbbb', variant: 'standard', pgn: pgn('Zoe', 'Hal', '0-1', '2026.12.09', '300+3') },
];

const reply = (body, status = 200) => ({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

/** `november` decides how the older month answers. */
async function sites(context, november = (route) => route.fulfill(reply({ games: NOVEMBER }))) {
  await context.route('https://api.chess.com/**', (route) => {
    const url = route.request().url();
    if (url === `${PLAYER}/archives`) return route.fulfill(reply({ archives: [`${PLAYER}/2026/11`, `${PLAYER}/2026/12`] }));
    if (url === `${PLAYER}/2026/12`) return route.fulfill(reply({ games: DECEMBER }));
    if (url === `${PLAYER}/2026/11`) return november(route);
    return route.fulfill(reply({ code: 0, message: 'User not found.' }, 404));
  });
  await context.route('https://lichess.org/api/**', (route) => route.fulfill(reply(LICHESS.map((g) => JSON.stringify(g)).join('\n') + '\n')));
}

async function open(page, site, name) {
  await page.goto(`${BASE}#import`);
  await page.getByRole('tab', { name: site }).click();
  await page.getByLabel(`${site} username`).fill(name);
}

const selected = (page) => page.getByText(/^\d+ of \d+ selected$/);

export default async function () {
  // ---- finding, filtering, adding ----
  {
    const { browser, context, page, errors } = await launch({ width: 390, height: 844, mobile: true, bypassCSP: true, serviceWorkers: 'block' });
    try {
      await sites(context);
      await open(page, 'Chess.com', 'ada');
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('4 of 4 selected').waitFor();
      await page.screenshot({ path: `${SHOTS}/12-found.png` });
      await page.waitForFunction(() => document.querySelector('main ul.panel').getBoundingClientRect().top < innerHeight / 2);
      check((await page.locator('main ul.panel li').allInnerTexts()).map((t) => /Bo|Cy|Di|Flo/.exec(t)?.[0]).join(' ') === 'Flo Di Cy Bo', 'games come newest first, without the variants');
      const problems = await audit(page);
      check(problems.length === 0, `the list passes the axe rules and fits a phone ${problems.join(' | ')}`);

      await page.getByRole('button', { name: 'Blitz' }).click();
      await page.getByRole('button', { name: 'Lost' }).click();
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('1 of 1 selected').waitFor();
      check(await page.locator('main ul.panel li').getByText('Cy').isVisible(), 'filters by time control and result');

      await page.getByRole('button', { name: 'Any' }).last().click();
      await page.getByLabel('Played from').fill('2026-12-01');
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('2 of 2 selected').waitFor();
      await page.getByLabel(/Di/).uncheck();
      await page.getByRole('button', { name: 'Add 1 game', exact: true }).click();
      await page.locator('.board .piece').first().waitFor();
      check(/#review-/.test(page.url()), 'filters by date, and a single game opens at once');
      await page.goto(`${BASE}#preferences`);
      await page.getByText('Your usernames').waitFor();
      check(await page.getByText('ada', { exact: true }).isVisible(), 'the name is remembered as the reader');

      await open(page, 'Chess.com', 'nobody');
      await page.getByRole('button', { name: 'Find games' }).click();
      check((await page.getByRole('alert').innerText()) === 'Chess.com has no player called "nobody".', 'an unknown player is named');
      const strange = errors.filter((e) => !/404/.test(e));
      check(strange.length === 0, `no errors in the console ${strange.join(' | ')}`);
    } finally {
      await browser.close();
    }
  }

  // ---- stopping, and a connection that breaks ----
  {
    const { browser, context, page } = await launch({ serviceWorkers: 'block' });
    try {
      let november = () => {};
      await sites(context, (route) => november(route));
      await open(page, 'Chess.com', 'ada');
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('Reading 2026-11').waitFor();
      await page.getByRole('button', { name: 'Stop' }).click();
      await page.getByText('2 of 2 selected').waitFor();
      check(!(await page.getByRole('alert').isVisible()), 'stopping keeps what came in, ready to add');

      november = (route) => route.abort();
      await page.getByRole('button', { name: 'Find games' }).click();
      const alert = page.getByRole('alert');
      await alert.waitFor();
      check(/^Couldn't reach Chess\.com\..*The games that came in before that are listed below\.$/.test(await alert.innerText()) && (await selected(page).innerText()) === '2 of 2 selected', 'so does a connection that breaks');
    } finally {
      await browser.close();
    }
  }

  // ---- somebody else's games ----
  {
    const { browser, context, page, errors } = await launch({ serviceWorkers: 'block' });
    try {
      await sites(context);
      await open(page, 'Lichess', 'Zoe');
      await page.getByLabel(/^This is me/).uncheck();
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('2 of 2 selected').waitFor();
      await page.getByRole('button', { name: 'Add 2 games' }).click();
      await page.getByRole('heading', { name: 'Your games' }).waitFor();
      await page.locator('main').getByText('Hal').first().waitFor();
      check(!(await page.getByText('Which player are you?').isVisible()), 'games of others are not asked about');
      await page.goto(`${BASE}#insights`);
      await page.locator('main h1').waitFor();
      check(!(await page.getByText('Zoe').isVisible()), 'and do not count as the reader\'s');

      await open(page, 'Lichess', 'zoe');
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByRole('button', { name: 'Add 2 games' }).click();
      await page.goto(`${BASE}#openings`);
      await page.getByText('2 games').first().waitFor();
      check(true, 'until the reader says that this is them');
      await open(page, 'Lichess', 'Zoe');
      await page.getByRole('button', { name: 'Find games' }).click();
      await page.getByText('0 of 2 selected').waitFor();
      check((await page.locator('main ul.panel').getByText('Already added').count()) === 2, 'games that are here already are marked and left out');
      check(errors.length === 0, `no errors in the console ${errors.join(' | ')}`);
    } finally {
      await browser.close();
    }
  }
}
