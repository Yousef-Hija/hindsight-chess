# Hindsight: build plan

Hindsight is a chess game review platform that runs entirely in the browser: import a game, let a
Stockfish worker pool analyse it, then walk through it with a coach, retry your mistakes, and train on them.
There is no server. Games, evaluations and training state live in IndexedDB.

## Facts checked before planning

| Question | Finding | Consequence |
| --- | --- | --- |
| Which engine build? | Stockfish 19 lite is 1.7 MB (the full net is 99 MB). One thread at MultiPV 3 takes about 0.4 s at depth 14, 1.3 s at depth 18 and 4.6 s at depth 22 per position. | Ship lite. Parallelise across positions (a pool of workers), not inside one search. |
| Threads need cross-origin isolation | Not every static host can send COOP/COEP headers | Choose the threaded or single-threaded build at runtime. A service worker adds the headers where the host can't. |
| Can Maia run in the browser? | Maia-1 nets are 6 SE-residual blocks x 64 filters, 1.3 MB each, about 30 M multiply-adds per position | Write the forward pass in TypeScript and run it in a worker. No ML runtime needed. |
| Real games to tune on? | 20,058 rated amateur Lichess games are available on GitHub | A corpus harness runs the same review code in Node, so tuning uses the shipped code path. |

## Architecture

```
src/
  config/      classification.ts (every threshold), labels.ts (12 labels), engine depths, training intervals
  core/        no React, no DOM: runs in the browser, in workers and in Node
    chess/     board, attacks, exchange evaluation, legal helpers on top of chess.js
    pgn/       reader for files with many games, clocks, time control, annotated writer
    import/    Chess.com and Lichess
    openings/  book lookup by position
    engine/    UCI, engine client, worker pool, evaluation cache
    maia/      weight loader, input planes, policy map, forward pass
    play/      the computer opponent
    review/    expected points, sacrifices, traps, classify, scores, phases, runner
    coach/     detectors, personalities, sentences, game story
    training/  puzzles, spaced repetition
    stats/     dashboard numbers, opening tree
  workers/     Stockfish, Maia and the GIF encoder off the main thread
  db/          IndexedDB
  store/       Zustand stores, backup
  share/       review picture, GIF
  offline/     service worker
  ui/          board, panels, charts, screens
```

One rule keeps this testable: **classification is a pure function** of stored analysis data. The engine pass
produces data, `classifyGame()` turns data into labels plus a trace, and the debug panel prints the trace.

## Expected points

$$E = \frac{1}{1 + e^{-k(r)\cdot cp}}, \qquad k(r) = 0.00368208 \cdot f(r), \qquad L = \max(0, E_{\text{best}} - E_{\text{played}})$$

$f(r)$ is a clamped linear function of the mover's rating: the same advantage converts less often at 900 than at 2300.
A forced mate is $E = 1$ or $E = 0$. $E_{\text{played}}$ comes from the same MultiPV search when the move is in it
(equal depth, fair comparison), otherwise from the search of the resulting position.

## Labels, in priority order

| # | Label | Rule |
| --- | --- | --- |
| 1 | Book | The resulting position is in the lichess chess-openings dataset |
| 2 | Forced | One legal move |
| 3 | Brilliant | Near-best and offers at least 2 pawns of material by exchange evaluation, less what is won straight back anywhere on the board. The offer is voluntary (another move would have kept the material), the position is fine afterwards, and it was not already completely winning without the sacrifice. If another move wins as well, it has to be the best one. Limits loosen for low ratings. |
| 4 | Great | Best move, not an obvious recapture or free capture, and either every alternative is much worse or it changes the outcome (losing to equal, equal to winning) |
| 5 | Miss | The opponent just erred and the chance was handed back, or a win or short mate was let go, without becoming lost |
| 6 | Tricky | $0.02 \le L \le 0.10$, at most two replies hold, and a natural reply loses at least $0.15$ |
| 7 | Best | Engine's first choice |
| 8-12 | Excellent, Good, Inaccuracy, Mistake, Blunder | $L$ up to $0.02$, $0.05$, $0.10$, $0.20$, above |

Candidates for Brilliant, Great, Tricky and Blunder are searched again at higher depth before the label is final.
Maia, a network trained on human games, says how likely a player of a given rating is to choose a move. Great uses it to
rule out obvious moves, and Tricky to find the replies people actually play. Without Maia a depth 3 search stands in.

Threats are found by letting the side that is waiting move at once. That counts as a threat when it gains at least $0.10$ and mates or wins
material: one pawn is enough for a capture or a check, a quiet move has to win two. Castling, or moving a piece that hangs, saves
something and threatens nothing. The arrow on the board, the coach and the defense score all use this one rule.

### Tuned on real games

The limits were set while reading 40 rated Lichess games move by move, then checked on 30 games that had played no part
in it (`npm run corpus`). A third sample came later: 45 games from Chess.com, by players rated 1000 to 3450. Counts are per player
and game, at the Fast preset.

| | 40 tuning games | 30 unseen games | 45 Chess.com games |
| --- | --- | --- | --- |
| Brilliant | 0.03 | 0.00 | 0.04 |
| Great | 0.29 | 0.42 | 0.33 |
| Tricky | 0.20, 7 of 16 sprung | 0.17, 5 of 10 sprung | 0.31, 10 of 28 sprung |
| Miss | 0.69 | 0.92 | 0.54 |
| Median accuracy | 81.0 | 78.8 | 83.9 |

- **What tuning removed.** About 15 of 39 Great moves were captures or replies anybody would play, and 10 of 25 Tricky moves
  had an obvious reply that was also right. Great now needs a move that at most 55% of players would find (40% for
  captures). Tricky needs at least 35% of players to go wrong, and more to go wrong than right.
- **What the third sample changed.** Its Great and Tricky moves held up, but 3 of its 7 Brilliant moves did not. Two only looked like
  offers: the piece that could take was pinned to the queen, or taking uncovered a rook. The third was not needed, as a better move won
  as well. Such moves are now refused, and with them a false brilliancy in Levitsky against Marshall.
- **Brilliant is rare but not too strict.** All near misses (16, 18 and 28 sacrifices that failed one check) were rightly
  refused, mostly because the player was losing anyway. Eight famous games act as a regression test: the Opera Game, the
  Evergreen Game, the Game of the Century, Kasparov against Topalov and others get their known brilliancies.
- **Depth.** Between Fast and Standard, 74% of moves keep their label and 97% stay within one step. Accuracy moves by 0.8 on average.
- **Without Maia** the fallback is cautious: 10 Great moves instead of 23, and 3 Tricky moves instead of 16.

## Scores

$$A = \mathrm{clamp}_{[0,100]}\left(103.1668 \cdot e^{-0.04354 \cdot 100L} - 3.1669\right)$$

Game accuracy is the average of the volatility-weighted mean and the harmonic mean of $A$. Every phase, and tactics and defense, are
scored with the same formula over their own moves. A plain mean looked kinder but did not add up: in 101 of 140 cases a player's game
accuracy was outside the range of their three phases. Now it never is.

The game rating starts from the player's own rating $R$ and moves by how far this game was from a typical one of theirs, less for a
game with few judged moves $n$:

$$R_{\text{game}} = R + \frac{n}{n + 8} \bigl(C(A) - U(R)\bigr)$$

$C$ is the rating whose typical game has accuracy $A$, fitted on 420 sides of Lichess games rated 800 to 2700, about
$A = 53.9 + 15.8 \cdot C/1000$. $U(R)$ is what $C$ gives for a typical game of a player rated $R$. On Lichess that is $R$ itself. On Chess.com
accuracy rises more slowly with the rating and beginners play better than their number suggests, so 450 sides rated 100 to 3400 gave

$$U(R) = 894 + 0.411 \cdot R$$

Without it, estimates for Chess.com games were 600 points too high for beginners and 900 too low for masters. A single game still says
little: on games the fits had not seen, the typical miss is about 400 points for Lichess and 310 for Chess.com. The app always calls it
an estimate.

**Next to Chess.com's own numbers.** On 45 games between players rated 1000 to 3450 that Chess.com had reviewed too, the accuracy here is
4.5 points higher on average and typically within 6 points of theirs (correlation $0.72$). The two sites agree on who played better: in 34 of
the 35 games where Chess.com sees one player at least 5 points ahead, the same player is ahead here. Chess.com does not publish its formula, so
the numbers can be close but not equal.

## Reading games

- **By the thousand.** chess.js needs about 0.1 ms for a half-move, so a file of 3,700 games froze the page for 24 seconds. Standard
  notation is now read with the app's own board code, and chess.js only steps in for loose notation such as `Ng1-f3`. The same file takes
  2.5 seconds, with progress and without a pause above 0.15 seconds. Old and new reader gave the same result on 40,899 real games with
  2.7 million half-moves.
- **The live sites** taught more than their documentation. In daily games Chess.com writes the time a reply took where the clock belongs, so
  those games have no clock here. They count by the day they ended. Lichess rounds clocks to seconds in its PGN, but sends exact ones beside it.
- **The same game from two places** is one game: imported by username, downloaded as a file or pasted. It is recognised by players,
  moves and day, and the copy that knows more completes the other.

## Training and insights

Serious errors of the reader and every Tricky move become puzzles. An answer counts when it costs little by the same $L$ as
in a review. A solved puzzle comes back after a growing gap $I_n$ in days, where the ease $f$ starts at $2.3$:

$$I_1 = 1, \qquad I_2 = 4, \qquad I_{n+1} = \mathrm{round}\left(I_n \cdot f\right)$$

This gives $1, 4, 9, 21, 48, \dots$ days. Solving with a hint or after a wrong try grows the gap by only $1.2$ and lowers $f$
by $0.15$. Failing brings the puzzle back the same day, starts the gaps over and lowers $f$ by $0.2$, never below $1.3$.
Practising before a puzzle is due never stretches its gap.

**The weakest phase is not the lowest number.** Openings score higher than middlegames for everybody, so each area is
compared with the usual accuracy $U$ of players with the same overall accuracy $\bar{A}$, measured on 140 sides of real games:

| Area | Usual accuracy |
| --- | --- |
| Opening | $U = 87.7 + 0.39 \cdot (\bar{A} - 78.7)$ |
| Middlegame | $U = 79.1 + 1.13 \cdot (\bar{A} - 80.4)$ |
| Endgame | $U = 83.8 + 0.89 \cdot (\bar{A} - 82.1)$ |
| Tactics | $U = 83.2 + 1.42 \cdot (\bar{A} - 79.2)$ |
| Defense | $U = 78.7 + 0.96 \cdot (\bar{A} - 78.6)$ |

A summary of about 0.8 KB is stored with each reviewed game, so the dashboard never has to load whole reviews. The opening
explorer finds games by position, so different move orders meet: 5,000 games take 0.8 s once and 13 ms per position after that.

## Progress and trouble

- **Time left.** With three lines a search to depth $d$ costs about $1.5^{d-14}$, with one line $0.135 \cdot 1.72^{d-13}$, counted in
  searches at depth 14. Second looks are planned before they are known: about a quarter of the positions get one. What is left, spread
  over the workers, at the pace so far gives the time. On eight games the promise was right on average ($0.96$ to $1.10$ of the
  real time at every stage) and typically within a factor of $1.4$.
- **Storage can fail.** On a full disk the kept evaluations go first. What still doesn't fit stays in memory, and the app says so and
  offers a backup. A lost connection to the database is opened again.
- **A damaged review** is made anew when its game is opened, and a screen that fails to load gives way to a message with a reload
  button while the rest keeps working.

## Sharing, offline use and access

- **GIF.** Every frame keeps only the squares that changed, with a palette of its own. Seven key moments take 0.4 s and 350 KB at 640 px.
- **Annotated PGN** carries labels as standard symbols, `[%eval]`, `[%clk]`, the coach's words and better lines. Reading it back gives
  the same game, so nothing is imported twice.
- **Offline.** The service worker keeps files by name and content hash, so an update downloads only what changed, and the old version
  stays whole until the reader reloads. It also adds the headers that engine threads need.
- **Content policy.** Scripts, workers and fonts only from the site itself, connections only to Chess.com and Lichess.
- **Three board layouts:** panel below the board, panel beside it, and a compact one for phones held sideways. A test checks that the
  board, both clocks and the buttons are in view together on eight window sizes.
- **Without a mouse or without seeing the board.** Every screen passes the axe rules (WCAG 2.2 AA) in dark, light and on a phone. Moves can be
  typed, the position is available as text, and each move is announced.

## Phases

Each phase ends with its tests passing and a look at the running app.

1. **Board and PGN.** Piece art, board (drag, tap, arrows, promotion), PGN and FEN parsing, file upload, username import, library.
2. **Engine.** UCI, pool, presets, cache by FEN, progress, cancel, resume, live analysis, play against the engine.
3. **Classification.** Config, all 12 labels, traces, Maia, scores, unit tests, corpus audit for false positives.
4. **Review UI.** Summary, move by move, key moments, retry, trap viewer, lines, exploration, time graph, debug panel.
5. **Coach.** Detectors with tests, personalities, speech, game story.
6. **Training and stats.** Spaced repetition, spot the trap, dashboard, opening explorer.
7. **Polish.** Animation, shortcuts, themes, mobile, PGN, image and GIF export.

## Design direction

The interface itself is monochrome (ink and bone). **Colour is reserved for move labels**, so anything saturated on
screen means something. Clarendon display type, from old tournament books, over a plain grotesque for reading.
Pieces, icons, coach portraits and sounds are all original: drawn as vector paths and synthesised with Web Audio.

## Licences

Stockfish and the Maia weights are GPL-3.0, so the project is GPL-3.0-or-later. The opening dataset is CC0 and the fonts are OFL.
