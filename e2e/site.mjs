/**
 * An imitated Chess.com with a single player, "Ada". Her games are made up here from the moves of the stored games: cut
 * short at different places, with other results, colours, ratings and clocks. So the browser tests need no real account.
 */
import { fixture } from './lib.mjs';

const DAY = 86_400_000;
export const ADA = 'https://api.chess.com/pub/player/ada';
const RIVALS = ['Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lou', 'Max', 'Nia'];
const LINES = ['brilliant', 'club', 'opera', 'trap'].map((name) => fixture(name).game.moves.map((m) => m.san));
const pad = (n) => String(n).padStart(2, '0');
const month = (at) => new Date(at).toISOString().slice(0, 7);
const stamp = (at) => { const s = new Date(at).toISOString(); return [s.slice(0, 10).replaceAll('-', '.'), s.slice(11, 19)]; };
const clock = (s) => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(Math.floor(s) % 60)}.${Math.floor(10 * (s % 1))}`;

/** Game number `i`, as the site lists it, together with what the tests want to know about it. */
function game(i, at, ratings) {
  const line = LINES[i % 4];
  const side = Math.floor(i / 4) % 2 ? 'b' : 'w';
  const speed = i % 5 === 4 ? 'rapid' : 'blitz';
  const base = speed === 'rapid' ? 600 : 180;
  // The third line ends in checkmate. Played to the end, the loser has no say in it.
  const mate = i % 8 === 2;
  const plies = mate ? line.length : 22 + ((i * 7) % (line.length - 22));
  const outcome = mate ? (side === 'w' ? 'win' : 'loss') : i % 9 === 5 ? 'draw' : (i * 5 + 2) % 7 < 3 ? 'win' : 'loss';
  const result = outcome === 'draw' ? '1/2-1/2' : (outcome === 'win') === (side === 'w') ? '1-0' : '0-1';
  const rival = RIVALS[(i * 5) % RIVALS.length];
  ratings[speed] += { win: 8, draw: 0, loss: -8 }[outcome];
  const mine = ratings[speed];
  const theirs = mine + ((i * 37) % 160) - 80;
  const flagged = !mate && i % 6 === 1;
  // Whoever is flagged has nothing left. Everybody else uses most of their time.
  const left = [base, base];
  const pace = [0, 1].map((s) => (base * (flagged && outcome !== 'draw' && (s === 0) === (result === '0-1') ? 0.995 : 0.45 + ((i * (s ? 3 : 5)) % 40) / 100)) / Math.ceil(plies / 2));
  const moves = line.slice(0, plies).map((san, k) => {
    left[k % 2] = Math.max(0.1, left[k % 2] - pace[k % 2] * (0.6 + ((k * 13 + i) % 9) / 10));
    return `${k % 2 ? `${(k + 1) / 2}...` : `${k / 2 + 1}.`} ${san} {[%clk ${clock(left[k % 2])}]}`;
  });
  const [white, black] = side === 'w' ? ['Ada', rival] : [rival, 'Ada'];
  const [we, be] = side === 'w' ? [mine, theirs] : [theirs, mine];
  const winner = result === '1-0' ? white : black;
  const how = outcome === 'draw' ? 'Game drawn by agreement' : `${winner} won ${mate ? 'by checkmate' : flagged ? 'on time' : 'by resignation'}`;
  const [day, time] = stamp(at - 5 * 60_000);
  const [endDay, endTime] = stamp(at);
  const url = `https://www.chess.com/game/live/${9_000_000 + i}`;
  const pgn = [
    ['Event', 'Live Chess'], ['Site', 'Chess.com'], ['Date', day], ['Round', '-'], ['White', white], ['Black', black], ['Result', result], ['UTCDate', day], ['UTCTime', time], ['WhiteElo', we], ['BlackElo', be],
    ['TimeControl', base], ['Termination', how], ['StartTime', time], ['EndDate', endDay], ['EndTime', endTime], ['Link', url],
  ].map(([k, v]) => `[${k} "${v}"]`).join('\n');
  return {
    raw: {
      url, pgn: `${pgn}\n\n${moves.join(' ')} ${result}\n`, time_control: String(base), end_time: Math.floor(at / 1000), rated: true, time_class: speed, rules: 'chess',
      ...(i % 3 ? {} : { accuracies: { white: 70 + (i % 20), black: 68 + (i % 17) } }), white: { username: white, rating: we }, black: { username: black, rating: be },
    },
    at, side, speed, outcome, rival, mine, plies, id: `chesscom-${9_000_000 + i}`,
  };
}

/** Three months of games, the last of them yesterday evening. */
export function adasGames(count = 60, now = Date.now()) {
  const ratings = { blitz: 1180, rapid: 1240 };
  const evening = new Date(now).setHours(20, 0, 0, 0);
  return Array.from({ length: count }, (_, i) => game(i, evening - Math.ceil((count - i) / 2) * 3 * DAY + 2 * DAY + (i % 2) * 20 * 60_000, ratings));
}

const tally = (list) => ({ win: list.filter((g) => g.outcome === 'win').length, draw: list.filter((g) => g.outcome === 'draw').length, loss: list.filter((g) => g.outcome === 'loss').length });

/** Answers for the address of the site. Returns the games, which may grow, and what was asked for. */
export async function chesscom(context, { games = adasGames(), delay = 0 } = {}) {
  const site = {
    games, asked: [],
    /** Ada plays once more, just now. */
    play() {
      const ratings = Object.fromEntries(['blitz', 'rapid'].map((s) => [s, games.findLast((g) => g.speed === s).mine]));
      games.push(game(games.length, Date.now() - 60_000, ratings));
      return games.at(-1);
    },
  };
  await context.route('https://api.chess.com/**', async (route) => {
    const url = route.request().url();
    site.asked.push(url);
    if (delay) await new Promise((done) => { setTimeout(done, delay); });
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (url === ADA) return json({ username: 'ada', url: 'https://www.chess.com/member/Ada', name: 'Not shown', country: 'https://api.chess.com/pub/country/SE', joined: Date.UTC(2021, 2, 9) / 1000, status: 'premium' });
    if (url === `${ADA}/stats`)
      return json({
        ...Object.fromEntries(['blitz', 'rapid'].map((speed) => {
          const mine = games.filter((g) => g.speed === speed);
          const best = mine.reduce((a, b) => (b.mine > a.mine ? b : a));
          return [`chess_${speed}`, { last: { rating: mine.at(-1).mine, date: mine.at(-1).at / 1000 }, best: { rating: best.mine, date: best.at / 1000 }, record: tally(mine) }];
        })), tactics: { highest: { rating: 1731 } }, puzzle_rush: { best: { score: 21 } },
      });
    if (url === `${ADA}/games/archives`) return json({ archives: [...new Set(games.map((g) => month(g.at)))].sort().map((m) => `${ADA}/games/${m.replace('-', '/')}`) });
    const wanted = /\/games\/(\d{4})\/(\d{2})$/.exec(url);
    if (url.startsWith(`${ADA}/`) && wanted) return json({ games: games.filter((g) => month(g.at) === `${wanted[1]}-${wanted[2]}`).map((g) => g.raw) });
    return json({ code: 0, message: 'User not found.' }, 404);
  });
  return site;
}

/** Links Ada's account on the page of the account. */
export async function linkAda(page, base, { review = false } = {}) {
  await page.goto(`${base}#account`);
  await page.getByLabel('Your username on Chess.com').fill('ada');
  await page.getByRole('button', { name: 'Find me' }).click();
  await page.getByText('Is this you?').waitFor();
  if (!review) await page.getByRole('switch', { name: /^Review the last/ }).uncheck();
  await page.getByRole('button', { name: "Yes, that's me" }).click();
  await page.getByText(/games are in your statistics/).waitFor({ timeout: 30_000 });
}

/** Makes the last look at the site some hours older. The next visit then looks again. */
export const later = (page, hours) => page.evaluate(async (h) => {
  const db = await new Promise((res) => { const r = indexedDB.open('hindsight'); r.onsuccess = () => res(r.result); });
  const tx = db.transaction('meta', 'readwrite');
  const store = tx.objectStore('meta');
  const link = await new Promise((res) => { const r = store.get('chesscom'); r.onsuccess = () => res(r.result); });
  store.put({ ...link, at: link.at - h * 3_600_000 }, 'chesscom');
  await new Promise((res) => { tx.oncomplete = res; });
  db.close();
}, hours);

export const counts = tally;
