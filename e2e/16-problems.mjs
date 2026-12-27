// Composed problems: the lists, a mate with a wrong try, both sides in a helpmate, small boards, new pieces, a proof game, and the results.
import { BASE, check, drag, launch, problemsOf } from './lib.mjs';

export default async function () {
  const { browser, page, errors } = await launch({ settings: { animation: 'off' } });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const open = async (p) => {
    await page.goto(`${BASE}#problem-${p.id}`);
    await button('Hint').waitFor();
  };
  const play = async (uci, size) => {
    await drag(page, uci.slice(0, 2), uci.slice(2, 4), 'w', size);
    if (uci.length > 4) await page.getByRole('button', { name: `Promote to ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[uci[4]]}` }).click();
  };
  const solved = () => page.getByText(/^Solved/).waitFor();
  try {
    // ---- the lists ----
    await page.goto(`${BASE}#puzzles`);
    await page.getByRole('button', { name: /^Chess problems/ }).click();
    const mates = problemsOf('mate2');
    await page.getByRole('button', { name: /^Mate in 2/ }).waitFor();
    check((await page.locator('main section button').count()) === 11, 'there are eleven kinds of problems');
    check(await page.getByRole('button', { name: new RegExp(`^Mate in 2.*${mates.length.toLocaleString('en')} problems`) }).isVisible(), 'each says how many it has');
    await page.getByRole('button', { name: /^Mate in 2/ }).click();
    await page.getByRole('heading', { name: 'Mate in 2' }).waitFor();
    const cards = page.getByText(/^\d+–\d+ Elo \(estimate\)$/);
    await cards.first().waitFor();
    check((await cards.count()) === 24, 'every problem has its difficulty and Elo range beside it');
    await page.getByRole('button', { name: /^Hard/ }).click();
    check((await page.getByText('Hard', { exact: true }).count()) > 5, 'they can be filtered by level');
    await button('Show more').click();
    check((await cards.count()) > 24, 'and there are more of them');

    // ---- a wrong try, then the right one ----
    const morphy = mates.find((p) => p.source?.includes('Morphy'));
    await open(morphy);
    await play('a1a2');
    await page.getByText(/Black answers a6/).waitFor();
    check(true, 'a wrong move is refuted on the board');
    await button('Try again').click();
    await play('a1a6');
    await page.getByText(/^Right\. Black answered bxa6/).waitFor();
    await play('b6b7');
    await page.getByText('Solved at the second try').waitFor();
    const variations = page.getByRole('region', { name: 'All variations' });
    check((await variations.getByRole('listitem').count()) === 7, 'afterwards every defence is listed with its answer');
    await variations.getByRole('button', { name: /e5$/ }).click();
    await page.getByRole('heading', { name: /^After 1\.\.\. Be5/ }).waitFor();
    check(await variations.getByRole('button', { name: 'Rxa7#' }).isVisible(), 'and can be played through');
    check(await page.getByText('By Paul Morphy, 1856').isVisible(), 'a classic names its author');
    await page.keyboard.press('n');
    await button('Hint').waitFor();
    check(!page.url().includes(morphy.id), 'the next problem follows');

    // ---- both sides ----
    const help = problemsOf('help').find((p) => p.task === 'h#2');
    await open(help);
    await page.getByText('Black to move').waitFor();
    for (const m of help.line) await play(m);
    await page.getByText('Solved!').waitFor();
    check(true, 'in a helpmate the reader plays both sides');
    const [self] = problemsOf('self');
    await open(self);
    await button('Show the solution').click();
    await button('Next problem').waitFor({ timeout: 15_000 });
    check(/#/.test(await page.getByRole('region', { name: 'Moves' }).innerText()), 'a selfmate shows how Black has to mate');
    const [series] = problemsOf('series');
    await open(series);
    await play(series.line[0]);
    await button('Take back a move').click();
    for (const m of series.line) await play(m);
    await solved();
    check(true, 'in a series one side moves again and again, and moves can be taken back');

    // ---- other boards, pieces and rules ----
    const small = problemsOf('boards').find((p) => p.rows.split('/').length === 5 && p.task === '#2' && p.line[0].length === 4);
    await open(small);
    await play(small.line[0], 5);
    await page.getByText(/^Right\.|^Solved/).waitFor();
    check(true, 'a board of 5 × 5 takes moves');
    const hopper = problemsOf('pieces').find((p) => /g/i.test(p.rows));
    await open(hopper);
    check(await page.getByRole('heading', { name: 'Grasshopper' }).isVisible(), 'a fairy piece is explained beside the board');
    await page.keyboard.press('m');
    await page.getByRole('textbox').fill(hopper.line[0]);
    await page.keyboard.press('Enter');
    await page.getByText(/^Right\.|to move$/).first().waitFor();
    const grid = problemsOf('rules').find((p) => p.twist === 'grid');
    await open(grid);
    check(await page.getByText(/^Every move has to cross a red line/).isVisible(), 'so is a changed rule');

    // ---- a proof game ----
    const proof = problemsOf('proof').find((p) => p.task === 'pg2' && p.line.every((m) => m.length === 4));
    await open(proof);
    await page.getByRole('heading', { name: 'The game has to end here' }).waitFor();
    await button('Hint').click();
    check(await page.getByText(`on ${proof.line[0].slice(0, 2)}.`).isVisible(), 'a hint points at the piece');
    for (const m of proof.line) await play(m);
    await page.getByText('Solved with a hint').waitFor();
    check(true, 'the right game reaches the diagram');

    // ---- what stays ----
    await page.goto(`${BASE}#puzzles-problems-mate2`);
    await page.reload();
    await page.getByText(/^1 of [\d,]+ solved$/).waitFor();
    check(true, 'the results are still there after a reload');
    await page.goto(`${BASE}#problem-mate2-nothing`);
    await page.getByRole('heading', { name: 'There is no such problem' }).waitFor();
    check(true, 'a broken link says so');
    check(errors.length === 0, `no errors on the page${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  } finally {
    await browser.close();
  }
}
