// The list of games: files, search, filters, deleting, whose games they are, and reviews by an older version.
import { BASE, check, fixture, launch, seedAt, SHOTS } from './lib.mjs';

const OPENINGS = ['1. e4 e5 2. Nf3 Nc6 3. Bb5 a6', '1. d4 d5 2. c4 e6 3. Nc3 Nf6', '1. e4 c5 2. Nf3 d6 3. d4 cxd4'];
const RESULTS = ['1-0', '0-1', '1/2-1/2'];
/** Maple plays every game, White in the even ones. */
const game = (i) => {
  const players = [['White', 'Maple', 1500 + i], ['Black', i === 7 ? 'Grandmaster' : `Rival ${i}`, i === 7 ? 2700 : 1400]];
  if (i % 2) [players[0][1], players[0][2], players[1][1], players[1][2]] = [players[1][1], players[1][2], players[0][1], players[0][2]];
  const tags = players.map(([side, name, rating]) => `[${side} "${name}"]\n[${side}Elo "${rating}"]`).join('\n');
  const day = String((i % 28) + 1).padStart(2, '0');
  return `[Event "Club night"]\n[Site "Town hall"]\n[Date "2026.0${1 + Math.floor(i / 28)}.${day}"]\n${tags}\n[Result "${RESULTS[i % 3]}"]\n[TimeControl "${i % 5 ? '300+3' : '60'}"]\n\n${OPENINGS[i % 3]} ${RESULTS[i % 3]}\n`;
};
const COUNT = 45;
const FILES = [
  { name: 'club.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(Array.from({ length: COUNT }, (_, i) => game(i)).join('\n')) },
  { name: 'broken.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from('[White "Nobody"]\n[Black "Noone"]\n[Result "*"]\n\n1. e5 *\n') },
];

export default async function () {
  const { browser, page, errors } = await launch({ dark: false });
  const rows = page.locator('main ul > li');
  /**
   * Filters work in the background, so this waits until the list has that many rows, and returns what they say.
   * Rows out of view are not drawn, so they have a text but no visible one.
   */
  const list = async (count) => {
    await page.waitForFunction((n) => document.querySelectorAll('main ul > li').length === n, count).catch(() => {});
    const texts = await rows.allTextContents();
    return texts.length === count ? texts : [];
  };
  try {
    await page.goto(`${BASE}#import`);
    await page.getByRole('tab', { name: 'Upload files' }).click();
    await page.locator('#pgn-files').setInputFiles(FILES);
    await page.getByText(`${COUNT} games found in 2 files`).waitFor();
    check(await page.getByText(/^Nobody vs Noone: /).isVisible(), 'files are read together, and a game that makes no sense is named');
    await page.getByRole('button', { name: `Add ${COUNT} games` }).click();
    await page.getByText(`${COUNT} games`, { exact: true }).waitFor();
    check((await list(40)).length > 0, 'a long list shows the newest games first');
    await page.getByRole('button', { name: 'Show more' }).click();
    check((await list(COUNT)).length > 0 && !(await page.getByRole('button', { name: 'Show more' }).isVisible()), 'and the rest on request');
    await page.screenshot({ path: `${SHOTS}/13-list.png` });

    // ---- finding ----
    await page.getByLabel('Search games').fill('31 rival');
    check((await list(1))[0]?.includes('Rival 31'), 'search takes several words, in any order');
    await page.getByLabel('Search games').fill('2026-02');
    check((await list(COUNT - 28)).length > 0, 'and dates');
    await page.getByLabel('Search games').fill('');
    await page.getByLabel('Time control').selectOption('bullet');
    check((await list(COUNT / 5)).length > 0, 'filters by time control');
    await page.getByLabel('Time control').selectOption('');
    await page.getByLabel('Sort by').selectOption('rating');
    await page.waitForFunction(() => document.querySelector('main ul > li').textContent.includes('Grandmaster'));
    check(true, 'sorts by rating');

    // ---- whose games ----
    await page.goto(`${BASE}#insights`);
    await page.getByRole('heading', { name: 'Which player are you?' }).waitFor();
    await page.getByRole('button', { name: `Maple ${COUNT}` }).click();
    await page.getByRole('heading', { name: 'Which player are you?' }).waitFor({ state: 'detached' });
    await page.goto(`${BASE}#games`);
    await page.getByLabel('Result').selectOption('win');
    // White wins every third game from 0, Black every third from 1. Maple has White in the even ones.
    const won = Array.from({ length: COUNT }, (_, i) => i).filter((i) => (i % 3 === 0 && i % 2 === 0) || (i % 3 === 1 && i % 2 === 1)).length;
    const victories = await list(won);
    check(victories.length > 0 && victories.every((t) => t.includes('Won')), `one answer settles it for all games (${won} won)`);

    // ---- deleting ----
    await page.getByLabel(/^Select /).first().check();
    await page.getByRole('button', { name: `Select all ${won}` }).click();
    await page.getByLabel('Result').selectOption('loss');
    await page.getByText(`${won} selected, ${won} not shown`).waitFor();
    check(true, 'selected games that a filter hides are pointed out');
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Keep them' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: `Delete ${won}` }).click();
    await page.getByLabel('Result').selectOption('');
    await page.getByText(`${COUNT - won} games`, { exact: true }).waitFor();
    await page.reload();
    await page.getByText(`${COUNT - won} games`, { exact: true }).waitFor();
    check(true, 'games are deleted after a second question, for good');

    // ---- the same file again ----
    await page.goto(`${BASE}#import`);
    await page.getByRole('tab', { name: 'Upload files' }).click();
    const dropped = await page.evaluateHandle((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'club.pgn')); return d; }, String(FILES[0].buffer));
    await page.getByText('Drop .pgn files here').dispatchEvent('drop', { dataTransfer: dropped });
    await page.getByRole('button', { name: `Add ${COUNT} games` }).click();
    await page.getByText(`${COUNT} games`, { exact: true }).waitFor();
    check(true, 'the same file, dropped this time, brings back what is missing and nothing twice');

    // ---- a position instead of games ----
    await page.goto(`${BASE}#import`);
    await page.locator('#paste').fill('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1');
    await page.getByRole('button', { name: 'Open position' }).click();
    await page.getByRole('heading', { name: 'Analysis' }).waitFor();
    check((await page.locator('#fen').inputValue()) === '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', 'a pasted FEN opens in the analysis');

    // ---- letting go of a name ----
    await page.goto(`${BASE}#preferences`);
    await page.getByRole('button', { name: /Maple/ }).click();
    await page.goto(`${BASE}#insights`);
    await page.getByRole('heading', { name: 'Which player are you?' }).waitFor();
    check(true, 'without the name the games belong to nobody again');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }

  // ---- a review made under older rules ----
  const old = await launch();
  try {
    const { game: played, review } = fixture('club');
    const outdated = {
      ...review, rules: 0, moves: review.moves.map((m) => ({ ...m, label: 'good', accuracy: 12.3 })),
      sides: Object.fromEntries(Object.entries(review.sides).map(([c, s]) => [c, { ...s, accuracy: 12.3 }])),
    };
    const id = played.id;
    for (const [hash, where] of [['#games', 'in the list'], ['#home', 'on the start page']]) {
      await seedAt(old.page, hash, { game: { ...played, review: { ...played.review, white: 12.3, black: 12.3, digest: undefined } }, review: outdated });
      await old.page.locator('main ul > li').getByText(`${review.sides[played.userColor].accuracy.toFixed(1)}%`).waitFor();
      check(true, `a review made under older rules shows its accuracy by the rules of today ${where}`);
    }
    await old.page.goto(`${BASE}#review-${id}`);
    for (const c of ['w', 'b']) await old.page.getByText(review.sides[c].accuracy.toFixed(1), { exact: true }).first().waitFor();
    check(true, 'and when it is opened');
    check(old.errors.length === 0, `no page errors ${old.errors.join(' | ')}`);
  } finally {
    await old.browser.close();
  }
}
