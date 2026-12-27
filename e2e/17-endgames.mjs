// Endings played out: a mate against the longest defence, slips, hints, demonstrations, studies, a draw held, the quiz, and the results.
import { tsImport } from 'tsx/esm/api';
import { BASE, check, drag, launch } from './lib.mjs';

const source = (path) => tsImport(`../src/core/${path}.ts`, import.meta.url);
const LETTERS = { king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p' };

/** The position on the board, read from its description for screen readers. */
async function position(page) {
  const words = await page.locator('.board').first().evaluate((b) => document.getElementById(b.getAttribute('aria-describedby')).textContent);
  const label = await page.locator('.board').first().getAttribute('aria-label');
  const squares = Array(64).fill('');
  for (const [, side, men] of words.matchAll(/(White|Black) has ([^.]*)\./g)) {
    for (const [, name, at] of men.matchAll(/(king|queen|rook|bishop|knight|pawn)s? ((?:[a-h][1-8](?:, | and )?)+)/g)) {
      for (const sq of at.match(/[a-h][1-8]/g)) squares[(8 - Number(sq[1])) * 8 + sq.charCodeAt(0) - 97] = side === 'White' ? LETTERS[name].toUpperCase() : LETTERS[name];
    }
  }
  const rows = Array.from({ length: 8 }, (_, r) => squares.slice(r * 8, r * 8 + 8).map((x) => x || '1').join('').replace(/1+/g, (x) => x.length));
  return `${rows.join('/')} ${label.includes('White to move') ? 'w' : 'b'} - - 0 1`;
}

export default async function () {
  const [{ bestMove }, { endingOf, ENDINGS }, { mateIn }, { parseFen }] = await Promise.all([source('endgames/play'), source('endgames/catalog'), source('endgames/tables'), source('chess/position')]);
  const { browser, page, errors } = await launch({ settings: { animation: 'off' } });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const ready = () => page.waitForFunction(() => [...document.querySelectorAll('main button')].some((b) => /hint$/i.test(b.textContent) && !b.disabled), null, { timeout: 30000 });
  const open = async (id) => {
    await page.goto(`${BASE}#endgame-${id}`);
    await page.getByRole('heading', { name: endingOf(id)?.name ?? 'Win or draw?', level: 1 }).waitFor();
    if (endingOf(id)) await ready();
  };
  const play = async (uci, side = 'w') => {
    await drag(page, uci.slice(0, 2), uci.slice(2, 4), side);
    if (uci.length > 4) await button(`Promote to ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[uci[4]]}`).click();
  };
  const text = (t) => page.getByText(t).first();
  /** Waits until it is the reader's turn again, or it is over. */
  const answered = () => page.waitForFunction(() => {
    const names = [...document.querySelectorAll('main button')].filter((b) => !b.disabled).map((b) => b.textContent.trim());
    return names.some((n) => /hint$/i.test(n)) || names.includes('Again') || names.includes('Take it back');
  }, null, { timeout: 20000 });
  try {
    // ---- the list ----
    await page.goto(`${BASE}#puzzles`);
    await page.getByRole('button', { name: /^Endgames.*endings/ }).click();
    await page.getByRole('heading', { name: 'Endgames', level: 1 }).waitFor();
    const total = ENDINGS.length + 1;
    check((await page.getByText(/^\d+–\d+ Elo \(estimate\)$/).count()) === total, `all ${total} endings have their difficulty and Elo range beside them`);
    check(await text(`0 of ${total} done`).isVisible(), 'none is done yet');

    // ---- a mate, by the shortest way ----
    await page.getByRole('button', { name: /^Two rooks/ }).click();
    await ready();
    await button(/^Last moves/).click();
    await ready();
    const shortest = Number((await text(/^Shortest way: mate in/).textContent()).match(/\d+/)[0]);
    check(shortest >= 2 && shortest <= 3, `the last moves: mate in ${shortest}`);
    const rooks = endingOf('two-rooks');
    for (let i = 0; i < shortest; i++) {
      await play(bestMove(rooks, await position(page)).uci);
      await answered();
    }
    await text('Mate!').waitFor();
    check(await text(`In ${shortest} moves, the shortest way there is.`).isVisible(), 'and the shortest way is recognised');
    await button('Another position').click();
    await ready();
    check(await text(/^You are White\. Mate the black king\.$/).isVisible(), 'then comes another position');
    await button(/^Anywhere/).click();
    await ready();
    const start = Number((await text(/^Shortest way: mate in/).textContent()).match(/\d+/)[0]);
    // One move that gains nothing first, then straight on.
    const { legalMoves, applyMove, moveToUci } = await source('chess/position');
    const before = parseFen(await position(page));
    const detour = legalMoves(before).find((m) => { const n = mateIn(applyMove(before, m)); return typeof n === 'number' && n > start - 1 && n <= start + 1; });
    await play(moveToUci(detour));
    await answered();
    check(await text(/took a detour of/).isVisible(), 'a detour is pointed out');
    for (let i = 0; i < 20 && !(await button('Again').isVisible()); i++) {
      await play(bestMove(rooks, await position(page)).uci);
      await answered();
    }
    check(await text(new RegExp(`The shortest way takes ${start}\\.`)).isVisible(), 'the mate comes a little later');

    // ---- slips, hints and a demonstration ----
    await open('lucena');
    await play('c1c2');
    await text(/lets it slip/).waitFor();
    check(await text(/The answer is/).isVisible() && await page.getByText('Rxc2').first().isVisible(), 'a move that throws the win away is refuted');
    await button('Take it back').click();
    await button('Hint').click();
    await text(/^Move the piece on c1\.$/).waitFor();
    await button('Another hint').click();
    check(await text(/^From c1 to [a-h][1-8]\.$/).isVisible(), 'hints name the piece, then its square');
    const to = (await text(/^From c1 to/).textContent()).match(/to ([a-h][1-8])/)[1];
    await play(`c1${to}`);
    await answered();
    check(await text('Still winning.').isVisible(), 'and lead on');
    await button('Take back a move').click();
    check((await position(page)).startsWith('1K6/1P1k4/8/8/8/8/r7/2R5 w'), 'a move and its answer can be taken back');
    await button('Show me').click();
    await text('This is how it goes.').waitFor();
    await button('Stop here').click();
    await text('That is the way').waitFor();
    check((await page.getByRole('region', { name: 'Moves' }).getByRole('listitem').count()) >= 0 && await button('Next ending').isVisible(), 'the demonstration can be stopped');

    // ---- a stalemate trap and an underpromotion ----
    await open('rook-promotion');
    check(!(await page.getByRole('heading', { name: 'How it works' }).isVisible()), 'a study keeps its idea to itself');
    await play('f7f8q');
    await text(/^Stalemate\./).waitFor();
    await button('Take it back').click();
    await play('f7f8r');
    await answered();
    await play('f8h8');
    await text('Mate!').waitFor();
    check(await text(/You took back 1 move\./).isVisible() && await page.getByRole('heading', { name: 'How it works' }).isVisible(), 'the rook mates, and the idea is explained');

    // ---- the famous line ----
    await open('saavedra');
    const { line } = endingOf('saavedra');
    for (let i = 0; i < line.length; i += 2) {
      await play(line[i]);
      if (i + 1 < line.length) await page.waitForFunction((at) => document.querySelectorAll('[aria-label="Moves"] li').length === at, i + 2);
    }
    await answered();
    for (let i = 0; i < 6 && !(await button('Again').isVisible()); i++) {
      await play(bestMove(endingOf('saavedra'), await position(page)).uci);
      await answered();
    }
    check(await text(/^(Won|Mate)!/).isVisible() && await text(/^By Georges Barbier/).isVisible(), 'Black defends the Saavedra position the famous way');
    await button('Back one move').click();
    check((await page.locator('[aria-label="Moves"] [aria-current=step]').count()) === 1, 'afterwards the moves can be walked through');

    // ---- a draw held with the hints ----
    await open('corner');
    for (let i = 0; i < 12 && !(await button('Again').isVisible()); i++) {
      await page.keyboard.press('h');
      await text(/^Move the piece on/).waitFor();
      await page.keyboard.press('h');
      const [, from, target, , piece] = (await text(/^From [a-h][1-8] to [a-h][1-8]/).textContent()).match(/From (..) to (..)(, and make it a (\w+))?/);
      await play(from + target + (piece ? LETTERS[piece] : ''), 'b');
      await answered();
      check(!(await text(/lets it slip/).isVisible()), `move ${i + 1} holds`);
    }
    check(await text(/^(Held|Mate)!/).isVisible(), 'the draw is held');

    // ---- win or draw? ----
    await open('win-or-draw');
    await button('White wins').waitFor();
    const answer = async (right) => {
      await page.waitForFunction(() => [...document.querySelectorAll('main button')].some((b) => b.textContent === 'White wins' && !b.disabled), null, { timeout: 20000 });
      const wins = mateIn(parseFen(await position(page))) !== null;
      await button(wins === right ? 'White wins' : 'Draw').click();
      await text(right ? /^Right, / : /^No, /).waitFor();
      await button('Next position').click();
    };
    await answer(false);
    for (let i = 0; i < 5; i++) await answer(true);
    await page.getByText('5 of 6').waitFor();
    check(true, 'win or draw? knows the truth about king and pawn');

    // ---- results ----
    await page.goto(`${BASE}#puzzles-endgames`);
    await text(`5 of ${total} done`).waitFor().catch(async () => check(false, `the list counts what was done: ${await text(/ of \d+ done/).textContent()}`));
    const card = (name) => page.getByRole('button', { name: new RegExp(`${name}`) }).first().textContent();
    check(/longer than needed/.test(await card('Two rooks')), 'the list says how close the best mate came to the shortest');
    check(/Best row: 5/.test(await card('Win or draw')), 'and how long the best row was');
    check(errors.length === 0, `no errors: ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
