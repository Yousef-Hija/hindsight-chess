import { SHOTS, check, importPgn, launch } from './lib.mjs';

const GAME = `[Event "Test"]
[White "Ann"]
[Black "Ben"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export default async function () {
  const { browser, page, errors } = await launch();
  try {
    // ---- review: progress, cancel, resume
    await importPgn(page, GAME);
    await page.getByRole('button', { name: /Deep/ }).click();
    await page.getByRole('button', { name: 'Analyse the game' }).click();
    await page.getByText(/of 34 positions/).waitFor();
    await page.waitForFunction(() => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')) >= 12, null, { timeout: 60_000 });
    await page.screenshot({ path: `${SHOTS}/02-progress.png` });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('heading', { name: 'Review paused' }).waitFor({ timeout: 5000 });
    const text = await page.getByText(/positions are done and saved/).innerText();
    const done = Number(text.split(' ')[0]);
    check(done > 0 && done < 34, `cancel pauses the review with work saved (${done} of 34)`);
    await page.reload();
    await page.getByRole('heading', { name: 'Review paused' }).waitFor();
    check(true, 'the paused review survives a reload');
    await page.getByRole('button', { name: 'Resume review' }).click();
    await page.getByText(/already known from earlier work/).waitFor({ timeout: 10_000 });
    const known = Number((await page.getByText(/already known from earlier work/).innerText()).split(' ')[0]);
    check(known >= done - 1, `resuming reuses the cache (${known} positions)`);
    await page.getByRole('button', { name: 'Cancel' }).click();
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  } finally {
    await browser.close();
  }
}
