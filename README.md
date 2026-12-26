# Hindsight

Hindsight reviews your chess games in the browser. Import a game or play one, and Stockfish looks at every move.
You get a label for each move, a coach who explains it, and puzzles made from your own mistakes.
There is no server and no account: games, reviews and training stay on your device.

**[Open the app](https://yousef-hija.github.io/hindsight-chess/)**, or run it yourself as described below.

![A tricky move in a review, with the coach explaining the trap](docs/review.png)

## Start

You need Node.js 22.12 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. No game at hand? The start page has three famous ones.

## What it does

| | |
| --- | --- |
| **Import** | Paste PGN or FEN, upload files with thousands of games, or fetch games by Chess.com or Lichess username, filtered by date, time control, colour and result. A game that comes in twice is kept once. |
| **Play** | Play the engine at any strength from 400 to its full power, with or without a clock, then review that game. Below 2000 it plays like people of that rating do. |
| **Review** | Accuracy, estimated ratings, every label counted, grades by phase, evaluation and time graphs, key moments, best lines you can play out, and your own variations with the engine running. |
| **Retry** | Go back to your mistakes and find the better move, with hints. |
| **Coach** | Four personalities, optional speech, and a story of the game with three things to work on. |
| **Train** | Your mistakes come back as puzzles at growing intervals. "Spot the trap" uses the Tricky moves you faced. |
| **Insights** | Accuracy over time, openings, weakest phase, blunders by time control, tactics you miss, traps set and sprung, and an explorer of the openings you play. |
| **Share** | Annotated PGN, a review picture, and a GIF of the key moments. |

Press `?` in the app for the keyboard shortcuts. `M` lets you type a move instead of dragging a piece.

## How moves are judged

An evaluation of $cp$ centipawns becomes the points a player can expect, from 0 to 1. A forced mate is $E = 1$ or $E = 0$.

$$E = \frac{1}{1 + e^{-k \cdot cp}}, \qquad k = 0.00368208 \cdot f(\text{rating}), \qquad L = \max(0, E_{\text{best}} - E_{\text{played}})$$

$f$ grows from $0.74$ at 1000 to $1.12$ at 2400, because stronger players convert the same advantage more often.
The first label that fits is used:

| | Label | When |
| --- | --- | --- |
| 1 | Book | The position is in the lichess opening dataset |
| 2 | Forced | There was only one legal move |
| 3 | Brilliant `!!` | A sound sacrifice that was not needed to win |
| 4 | Great `!` | The only good move, or one that changes the outcome, and not an obvious one |
| 5 | Miss | The opponent's error, a win or a mate was let go |
| 6 | Tricky `!?` | $0.02 \le L \le 0.10$, at most two replies hold, and a natural reply loses at least $0.15$ |
| 7 | Best | The engine's first choice |
| 8 | Excellent | $L \le 0.02$ |
| 9 | Good | $L \le 0.05$ |
| 10 | Inaccuracy `?!` | $L \le 0.10$ |
| 11 | Mistake `?` | $L \le 0.20$ |
| 12 | Blunder `??` | $L \gt 0.20$ |

Which replies are natural comes from [Maia](https://github.com/CSSLab/maia-chess), a network trained on human games. It runs in the browser too.

The accuracy of a move, and from it the accuracy of the game:

$$A = \mathrm{clamp}_{[0,100]}\left(103.1668 \cdot e^{-0.04354 \cdot 100L} - 3.1669\right), \qquad A_{\text{game}} = \frac{1}{2}\left(\frac{\sum_i w_i A_i}{\sum_i w_i} + \frac{n}{\sum_i 1/A_i}\right)$$

The weight $w_i$ is the volatility of the evaluation around move $i$. The phases, tactics and defense are scored the same way.
These numbers are close to Chess.com's but not the same: on 45 games that both had reviewed they were 4.5 points higher on average,
and agreed in 34 of 35 clear cases on who played better.

The estimated rating starts from the player's own and moves by how far this game was from a typical one at that rating. One game says
little about a player: it is typically off by about 400 points.

**To change a threshold,** edit [`src/config/classification.ts`](src/config/classification.ts), the only place where they live.
**To see why a move got its label,** press "Why this label?" in a review: it lists every check with the numbers it saw.
[PLAN.md](PLAN.md) tells how the limits were chosen and what they do on real games.

## Speed

A review runs several copies of Stockfish 19 lite at once, one per processor core less one. Results are kept, so a cancelled
review goes on where it stopped and a position is never searched twice.

| Preset | Depth | Second look at special moves | A 40-move game on 4 cores |
| --- | --- | --- | --- |
| Fast | 14 | 17 | 30 seconds |
| Standard | 18 | 21 | 2 minutes |
| Deep | 22 | 25 | 6 minutes |

## Put it online

The website is the `gh-pages` branch of this repository. Every push to `main` is tested and built, and the result replaces that
branch: see [`website.yml`](.github/workflows/website.yml). To put a copy somewhere else:

```bash
npm run build
```

`dist/` is a plain static site that works on any host and in any folder.

- **Netlify and Cloudflare Pages** read [`public/_headers`](public/_headers), **Vercel** reads [`vercel.json`](vercel.json).
  Both turn on engine threads and a strict content policy.
- **Hosts that can't send headers**, such as GitHub Pages, work too. The service worker adds what threads need, from the second visit on.
- After the first visit the app opens without a network. A new version is announced and waits until the reader reloads.
- **A page that embeds the app and blocks downloads** can save files itself: cancel the `hindsight:save` event on `window`.
  Its `detail` holds the `blob` and the `name`.

The app only contacts `api.chess.com` and `lichess.org`, and only when you import by username.

## Checks

| Command | What it runs |
| --- | --- |
| `npm test` | Unit tests: rules, PGN, import, every label, scores, coach, training, storage, exports, backup |
| `npm run test:engine` | The engine code against the real Stockfish: mates, order of lines, time caps, cancelling, strength |
| `npm run test:e2e` | The app in a browser: every screen, accessibility, offline use, and what happens when things fail |
| `npm run corpus -- games=20` | Reviews real games and lists every Brilliant, Great and Tricky move, to check for false positives |

The browser tests need a browser once (`npx playwright install chromium`) and a build (`npm run build`), which they serve themselves.
`npm run test:e2e -- 05 12` runs only the parts with those numbers. To test another server, name it, for example
`BASE=http://localhost:5173/ npm run test:e2e` while `npm run dev` is running.

## Where things are

```
src/config     thresholds, labels, engine depths, training intervals
src/core       everything that thinks, without React or the browser: also runs in Node
src/workers    Stockfish, Maia and the GIF encoder off the main thread
src/store      app state and storage
src/ui         board, screens, charts
src/share      review picture and GIF
src/offline    service worker
public         engine, Maia networks, opening book
```

`npm run openings` rebuilds the opening book from the files in `data/openings`, a copy of the lichess dataset.

## Licence

GPL-3.0-or-later, because Stockfish and the Maia networks are. The opening names come from
[lichess chess-openings](https://github.com/lichess-org/chess-openings) (CC0). The fonts Besley and Hanken Grotesk are under
the SIL Open Font License. Pieces, icons, coaches and sounds were made for this project. Hindsight has no connection to Chess.com or Lichess.
