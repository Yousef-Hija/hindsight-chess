# Hindsight: build plan

Hindsight is a chess game review platform that runs entirely in the browser: import a game, let a
Stockfish worker pool analyse it, then walk through it with a coach, retry your mistakes, and train on them.
Games, evaluations and training state live in IndexedDB. The only server is for accounts that are used on several devices, and the
app doesn't need it.

## Facts checked before planning

| Question | Finding | Consequence |
| --- | --- | --- |
| Which engine build? | Stockfish 19 lite is 1.7 MB (the full net is 99 MB). One thread at MultiPV 3 takes about 0.4 s at depth 14, 1.3 s at depth 18 and 4.6 s at depth 22 per position. | Ship lite. Parallelise across positions (a pool of workers), not inside one search. |
| Threads need cross-origin isolation | Not every static host can send COOP/COEP headers | Choose the threaded or single-threaded build at runtime. A service worker adds the headers where the host can't. |
| Are promised threads always there? | No. A browser can offer shared memory and still refuse the workers that a worker starts. The engine then waits for its threads for ever, the voices for 30 s. | `threads.js` tries them out once per visit, in less than 0.1 s. An engine that isn't ready after 20 s gets a successor with one thread. |
| Can Maia run in the browser? | Maia-1 nets are 6 SE-residual blocks x 64 filters, 1.3 MB each, about 30 M multiply-adds per position | Write the forward pass in TypeScript and run it in a worker. No ML runtime needed. |
| Real games to tune on? | 20,058 rated amateur Lichess games are available on GitHub | A corpus harness runs the same review code in Node, so tuning uses the shipped code path. |
| Can a natural voice run in the browser? | Two free models can. Kokoro (68 MB to fetch) sounds best, and Kitten Nano (26 MB) is quick even on one core. On a slow 4-core server they take $1.07$ and $0.34$ seconds for a second of speech with three threads, and $1.8$ and $0.61$ with one. | Studio voices for computers with threads, light ones for phones and for a first visit without threads. Comments are prepared two ahead, so most begin within 0.4 s of a move. |

## Architecture

```
src/
  config/      classification.ts (every threshold), labels.ts (12 labels), look.ts (ready-made looks), engine depths, training intervals
  core/        no React, no DOM: runs in the browser, in workers and in Node
    chess/     board, attacks, exchange evaluation, legal helpers on top of chess.js
    pgn/       reader for files with many games, clocks, time control, annotated writer
    import/    Chess.com and Lichess
    openings/  book lookup by position
    engine/    UCI, engine client, worker pool, evaluation cache
    maia/      weight loader, input planes, policy map, forward pass
    play/      the computer opponent, and what a coach says at the board
    review/    expected points, sacrifices, traps, classify, scores, phases, runner
    coach/     detectors, the ten coaches and their words, sentences, game story
    speech/    from a sentence to sound: how chess is pronounced, signs for the models, the order of work
    training/  puzzles, spaced repetition
    puzzles/   packed puzzles, themes, ratings, drills
    problems/  composed problems: rules, pieces, solver
    endgames/  endings, exact tables for small ones
    profile/   what Chess.com tells about a player
    stats/     a short account of every game, statistics, the sentences beside the charts, opening tree
    plan/      what stands out, the week, the goal
  audio/       sounds, natural voices, the voices of the device
  workers/     Stockfish, Maia, the voices and the GIF encoder off the main thread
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
A forced mate is $E = 1$ or $E = 0$. $E_{\text{played}}$ comes from the search of the position after the move. Only the engine's first
choice is taken at its word: it loses nothing, even when the search after it sees further.

## Labels, in priority order

| # | Label | Rule |
| --- | --- | --- |
| 1 | Book | The resulting position is in the lichess chess-openings dataset, and sound moves lead there from the start |
| 2 | Forced | One legal move |
| 3 | Brilliant | Near-best and offers at least 2 pawns of material by exchange evaluation, less what is won straight back anywhere on the board. The offer is voluntary (another move would have kept the material), the position is fine afterwards, and it was not already completely winning without the sacrifice. If another move wins as well, it has to be the best one. Limits loosen for low ratings. |
| 4 | Great | Best move, not a plain recapture, and either every alternative is much worse or it changes the outcome (losing to equal, equal to winning) |
| 5 | Miss | The opponent just erred, which gave the player at least an even game, and the chance was handed back. Or a win or short mate was let go, without becoming lost |
| 6 | Tricky | $0.02 \le L \le 0.10$, at most two replies hold, and a natural reply loses at least $0.15$. The move offers a piece, or threatens mate or to win at least 2 in material. The best move does not do the same, at most half of the players at that rating would choose it, and it is no retreat or plain recapture |
| 7 | Best | Engine's first choice, or $L \lt 0.005$ as long as no mate is on the board |
| 8-12 | Excellent, Good, Inaccuracy, Mistake, Blunder | $L$ up to $0.02$, $0.05$, $0.10$, $0.20$, above |

Candidates for Brilliant, Great, Tricky and Blunder are searched again at higher depth before the label is final.
Maia, a network trained on human games, says how likely a player of a given rating is to choose a move. Tricky uses it to find
the replies people actually play, and to tell whether the move itself is a surprise. Without Maia a depth 3 search stands in.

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
| Great | 1.14 | 1.42 | 1.07 |
| Tricky | 0.06, 1 of 5 sprung | 0.03, 2 of 2 sprung | 0.08, 3 of 7 sprung |
| Miss | 0.68 | 0.85 | 0.42 |
| Median accuracy | 78.6 | 79.4 | 79.1 |

- **What tuning removed.** 10 of 25 Tricky moves had an obvious reply that was also right. Tricky now needs at least 35% of players to
  go wrong, and more to go wrong than right.
- **What the third sample changed.** Its Tricky moves held up, but 3 of its 7 Brilliant moves did not. Two only looked like
  offers: the piece that could take was pinned to the queen, or taking uncovered a rook. The third was not needed, as a better move won
  as well. Such moves are now refused, and with them a false brilliancy in Levitsky against Marshall.
- **Brilliant is rare but not too strict.** All near misses (16, 18 and 28 sacrifices that failed one check) were rightly
  refused, mostly because the player was losing anyway. Eight famous games act as a regression test: the Opera Game, the
  Evergreen Game, the Game of the Century, Kasparov against Topalov and others get their known brilliancies.
- **Depth.** Between Fast and Standard, 75% of moves keep their label and 97% stay within one step. Accuracy moves by 1.6 on average.
  Tricky has the most limits to pass at once, so it depends most on a single search: reviewed twice more from scratch, the label came back
  in 17 of 30 cases. What a review has found is kept, so a game does not change its labels by itself.
- **Without Maia** the fallback for Tricky is cautious: 1 move instead of 5. The other labels don't need it.

## Next to Chess.com

Readers compare a review with the one they know, so the scores follow Chess.com where it can be measured. It does not publish its formulas,
but its API gives the accuracy of every game that was reviewed there.

- **Accuracy.** First came the formula of Lichess, with a volatility-weighted and a harmonic mean. Next to Chess.com it was 4.5 points too
  high on average and typically 5.8 points off. So 425 games were evaluated, and the curve that explains their 850 accuracies best is the one
  under [Scores](#scores) (`scripts/corpus/fit-accuracy.ts`). On the 45 games of the third sample, which it had never seen, there is no difference on
  average, typically it is 2.2 points, and 90% are within 5. On 24 games of players below 1000 it is 2.5 points, and 77% are within 5. Two depths of
  the same engine already differ by 1.6.
- **Book.** The dataset names traps and plain errors too: 1. e4 e5 2. Nf3 Bc5 has a name, but it just loses a pawn. Every move of the
  dataset was judged once by Stockfish 17.1, and one that loses more than $0.08$ is no theory, nor is what follows it. But Chess.com goes by a list
  and not by a limit: the Englund Gambit is on it, the Tennison Gambit is not. A book move is perfect there, so the accuracy of a short game tells
  whether one doubtful move was judged. 814 short games settled 43 openings (`data/openings/theory.tsv`, `scripts/corpus/fit-book.ts`).
- **Labels.** The API has none, so they were compared on a game reviewed on both sites, along with what Chess.com says about its rules. That
  led to five changes. Great no longer asks whether a move was hard to find: only a plain recapture is left out, which makes it one move
  per player and game instead of one in three games. Newer players get full credit for a piece they move into a capture, even when taking it loses
  more. A Miss needs a chance that was worth something. A move that costs next to nothing is called Best, whether or not it was the first choice.
  And Tricky needs a point, as it does there: a sacrifice or a real threat that the best move does not make as well, and that most players would not
  find. That left 15 of 57 moves in 139 games, and 7 of the 15 worked.
- **What stays different.** Another engine at another depth sees other moves as best, and the exact limits there are unknown.

## Scores

The accuracy has a win chance $W$ of its own, for a player who is $x$ pawns ahead, the same for every rating. Behind, it is $1 - W$, and a
mate is certain:

$$W = \frac{1}{2} + \frac{1}{2} \cdot \frac{x^{1.75}}{x^{1.75} + 2.9^{1.75}}, \qquad A = 100 \cdot e^{-5.4 \cdot (W_{\text{best}} - W_{\text{played}})}$$

A game, a phase, and tactics and defense are scored alike, from the mean $\bar{A}$ over their moves. Book moves count as perfect, and forced moves
don't count:

$$A_{\text{game}} = \max(0, 2 \bar{A} - 100)$$

So the game always lies between its phases.

The game rating starts from the player's own rating $R$ and moves by how far the accuracy was from $U(R)$, the usual one at that rating. It
moves less for a game with few judged moves $n$, and levels off at 900 points:

$$R_{\text{game}} = R + \frac{n}{n + 8} \cdot 900 \cdot \tanh\left(\frac{77 \cdot (A - U(R))}{900}\right)$$

$U$ is not the same for both sites, as their ratings are not either. For Lichess it is the median accuracy at each rating, from 420 sides of rated
games. For Chess.com it is the mean accuracy at each rating over 41,000 sides from its public archives, lowered by 5 points, because the
game rating there mostly lies above the player's own. By how much is a guess from a few published examples.

| Rating $R$ | 500 | 1000 | 1500 | 2000 | 2500 |
| --- | --- | --- | --- | --- | --- |
| $U$ for Chess.com | 63.8 | 67.2 | 69.8 | 72.8 | 77.2 |
| $U$ for Lichess | 56.4 | 63.5 | 72.5 | 81.4 | 87.4 |

A player without a rating starts from 1500 and moves towards the rating at which this accuracy is usual. A single game says little: on games
that played no part in this, the estimate typically lands 350 points from the player's own rating on Chess.com and 430 on Lichess. The app
always calls it an estimate.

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
compared with the usual accuracy $U$ of players with the same overall accuracy $A$, measured on 278 sides of real games:

| Area | Usual accuracy |
| --- | --- |
| Opening | $U = 81.5 + 0.78 \cdot (A - 74.4)$ |
| Middlegame | $U = 70.2 + 1.19 \cdot (A - 75.5)$ |
| Endgame | $U = 81.3 + 0.81 \cdot (A - 78.4)$ |
| Tactics | $U = 76.3 + 1.49 \cdot (A - 75.0)$ |
| Defense | $U = 69.4 + 1.12 \cdot (A - 73.5)$ |

A summary of about 0.8 KB is stored with each reviewed game, so the dashboard never has to load whole reviews. The opening
explorer finds games by position, so different move orders meet: 5,000 games take 0.8 s once and 13 ms per position after that.

## Statistics from every game

A review takes the engine a minute or more, so statistics that need one would rest on a handful of games. Most of what they tell doesn't
need an engine: `briefOf` reads a game once and keeps about 0.45 KB of it, such as the result and how it came about, ratings, opening, the biggest
lead in material that lasted for two moves, castling, the kind of endgame, and the clock. 1,000 games take about a second, two thirds of it for reading
the PGN. Months that are over are never read again.

- **What the ratings promise.** A score means little without the opponents. The expected share of the points against a rating $R_{\text{opp}}$ is
  $E = \frac{1}{1 + 10^{(R_{\text{opp}} - R) / 400}}$, and openings, endgames and opponents are measured by the distance to it.
- **What is usual.** Leads that are won, losses in checkmate, games lost on time, early castling and more were measured on 78,263 rated games of the
  Lichess database (October 2026), in nine steps of rating, by the code that also reads the reader's games. Chess.com ratings are moved to that scale first:
  $R' = R + \max(0, \min(350, 0.2 \cdot (2500 - R)))$.
- **What is chance.** The points of one game spread by about $0.47$ around the mean. A difference $d$ between groups of $n_a$ and $n_b$ games weighs
  $w = \frac{d}{0.47 \cdot \sqrt{1 / n_a + 1 / n_b}}$. For two groups a sentence calls it a difference from $w = 1.5$ on. The best and the worst of $g$ groups are further apart by chance
  alone, so there it takes $w = 1.5 + 0.62 \cdot \ln(g - 1)$. A simulation gave the numbers: each lets chance through one time in eight.
- **Errors by piece and by part of the game** come from reviews. For everybody, moves with the queen go wrong $1.31$ times as often as the average move, and
  moves 11 to 20 even $1.5$ times. So each group is compared with its usual share of the errors, measured on the same 278 sides as above.

## The plan

Each finding compares one number of the reader with what is usual at this level, or with what the ratings promise, and says roughly how many points in
100 games there are to gain: the gap, times how often it matters, times $\frac{n}{n + 20}$ for how much $n$ games can say. Differences smaller than what chance does
are left out. One point more in 100 even games is worth about 7 Elo, which gives the estimate beside each point.

- **Three points for a week**, the ones with the most to gain, each of another kind as long as there is one. What was the focus last week counts $0.7$ times
  as much, so others get a turn. General advice, such as practising daily, only fills gaps.
- **Tasks that count by themselves.** They are measured by the logs of puzzles, reviews, endings and games since the week began, so nothing has to be ticked off.
- **A list for each day**, worked out from what was done before midnight. It stays the same all day, and starts with what is furthest behind.
- **The goal** follows the straight line through the ratings of the last 90 days. With less than three weeks of games, or less than 3 points a month, no date is named.

The findings of the day are shown next to the numbers of the start, so progress is visible while the week goes on.

## Puzzles

**Choosing.** Of the 6.2 million puzzles in the Lichess database, 1,090,218 are in the app. A puzzle needs at least 300 attempts, a
popularity of 85 and a rating known to within 95 points. For rare themes, such as Boden's mate or underpromotion, the limits are lower.
Every theme gets the best ones in each band of 100 rating points, so that beginners and experts both find enough.

**Tagging.** The database names 67 of the 86 themes. The other 19 are found by reading each solution: what the moves attack, defend, open and
close, and what the final position looks like. A perpetual check has to repeat a position, and Stockfish at depth 18 had to agree
that it is a draw: 16 of 275 did not pass.

**Packing.** A puzzle takes 30 bytes: position, moves, rating, uncertainty and themes, compressed together with its neighbours. The 706 files
hold about 1,600 puzzles each, sorted by theme and rating, so a themed set opens one or two files of 50 KB. Once opened they are kept for offline use.

**Difficulty.** The range beside a puzzle goes from $r - s$ to $r + s$, rounded to 50, where $r$ is its rating and $s$ the uncertainty of that
rating. For most puzzles $s$ is about 75.

**Puzzles from your own games** have no rating, so theirs is estimated. A fit to 133,000 rated puzzles tells what the look of a position and
of its best move is worth: a check, a sacrifice, a quiet move, the length of a mate, and how much else there is to look at. On 33,000 other
puzzles this misses by 357 points, where the ratings themselves spread by 465. Plain captures and positions with several good moves count as
easier, because 906 serious errors in real games showed that they are. That somebody missed the move says something too: 1,229 rated puzzles,
looked up in the games they come from, showed that a player rated $R$ finds the move of a puzzle rated $d$ during the game with the probability

$$p = \frac{0.93}{1 + e^{(d - R - 450) / 650}}$$

A miss raises the estimate by about 100 points, and more if the player is strong. The range shown holds the true difficulty in about half of all
cases, and the app calls it an estimate. The numbers are in `src/config/difficulty.ts`, and `scripts/puzzles/fit-difficulty.ts` and `fit-missed.ts` measure them.

**The search** knows the other names of each theme, and doesn't mind accents, plurals or British and American spelling.

**Your puzzle rating** follows Glicko, which is what the ratings of the puzzles are made with. Someone at rating $R$ solves a puzzle rated $r$
with the probability

$$p = \frac{1}{1 + 10^{(r - R) / 400}}$$

A new rating starts with an uncertainty of 200 points if it was guessed from your games, and of 230 if you chose your level. It shrinks with every
puzzle, and grows again while you are away. A puzzle solved with help counts as not solved.

**The bots** in battles think as long and fail as often as people at their level: they fail with $1 - p$, and take longer for harder
puzzles. In three minutes the weakest solves 7 and the strongest 48, as a median of 30 races.

**A challenge** is a link with the seed of the puzzles and the moments of each answer. Nothing is stored anywhere.

## Composed problems

**Rules.** One small set of rules ([`rules.ts`](src/core/problems/rules.ts)) covers the usual game, seven fairy pieces, boards of any size up to
8 × 8, and five changed rules. A solver on top of it proves mates, selfmates and reflexmates, and lists all lines of helpmates and series.

**Composing.** The program sets up a position by chance and then changes one man at a time: moves it, swaps it, adds it or takes it away. A change
stays if the problem gets better, and now and then if it gets a little worse, so that the search can leave a dead end. Only positions with exactly
one solution and no shorter one count. Their score goes up for a sacrifice, a flight square given to the king, a quiet first move without a threat,
an underpromotion, different mates after different defences and first moves that fail to a single reply. It goes down for a check or a capture as
the first move, for a second mate after a defence, and for every man too many. At the end every man goes that isn't needed. Longer problems grow
backwards from shorter ones, a move of each side at a time. Positions that no game could reach are left out, as far as pawns, promotions
and bishops show.

**Proof games** come from short games played by chance. A search from the starting position shows whether any other game of the same
length, or a shorter one, reaches the same diagram. It prunes with the fewest moves that each side still needs to fill its squares.

**A second opinion.** [`check.py`](scripts/problems/check.py) solves every problem again. It uses the python-chess library for the usual rules and
slow, simple rules of its own for fairy chess, written from their definitions. Proof games it counts by layers: all positions after each
half-move, with the number of games that lead there. It was worth the work: it found five series-helpmates with a shorter solution, because a king
that steps back and forth fills up two moves and the first solver only looked one move shorter. Now it looks at every shorter length. Not one of
the 5,668 problems in the app fails this check.

**Difficulty** is an estimate. Every kind has a middle $m$ and a width $w$, chosen next to the puzzles of similar length in the Lichess database:
a mate in 2 that begins with a quiet move has 1874 on average there. Within a kind a problem gets

$$r = m + w \cdot z, \qquad -2.2 \le z \le 2.2$$

where $z$ says by how many standard deviations it is harder than the others. What counts are the number of moves to choose from, first moves that
almost work, quiet or surprising first moves, and the men on the board. The range beside it goes from $r - 150$ to $r + 150$.

**While solving,** a worker judges each move and picks the defence that holds out longest. Among equals it takes the one with an answer of its own.
Nothing about the variations is stored: working them out takes a few milliseconds.

## Endgames

**Tables.** For a queen, a rook, a pawn, two rooks, queen and rook, two bishops, and bishop and knight against a bare king, and for a queen
against a rook and a rook against a bishop or a knight, [`tables.ts`](src/core/endgames/tables.ts) knows the shortest way to mate from every
position. It works backwards from all mates: White wins in $n$ moves where one move leads to a position that Black loses in $n - 1$, and Black
loses in $n$ where every move leads to a position that White wins in $n$ at the latest. Positions that are turned or mirrored images of each
other are kept once, so the biggest table has 462 pairs of kings and $462 \cdot 64^2 \approx 1.9 \cdot 10^6$ places for each side to move. The
longest wins are 10, 16, 28, 7, 6, 19, 33, 35, 29 and 40 moves, as published tables say, and tests compare thousands of positions with the rules
of the game. Nothing is downloaded: a worker needs up to three seconds for a table, once.

**The opponent.** With a table, the losing side picks the longest way to the mate. A side that can only hope for a slip picks the move after
which the fewest replies hold, avoids repetitions, and doesn't give its material away. Without a table Stockfish plays and judges: at depth 20,
with at most 2.5 seconds, a win has to stay above 1.8 pawns. When the reader defends, it chooses among moves that are about equal the one after
which the fewest replies hold. In Saavedra's study the opponent follows the famous line as long as the reader does.

**When it is over.** A mate has to be played out. A pawn ending ends with a new piece that is safe, a fight against a last piece with its
capture. A draw counts after 7 to 14 moves, or as soon as the rules make it one.

**Win or draw?** picks positions close to the line between the two: with the other side to move the result would change, or one move alone keeps
it. The reason comes from the position. A test goes through every king on a key square, and a second small table knows when Black wins the pawn by
force.

[`check.ts`](scripts/endgames/check.ts) plays all endings to their goal with the code of the site, and compares its verdicts on every first move
with a deeper search.

## Progress and trouble

- **Time left.** With three lines a search to depth $d$ costs about $1.5^{d-14}$, with one line $0.135 \cdot 1.72^{d-13}$, counted in
  searches at depth 14. Second looks are planned before they are known: about three in ten positions get one. What is left, spread
  over the workers, at the pace so far gives the time. On eight games the promise was right on average ($0.96$ to $1.10$ of the
  real time at every stage) and typically within a factor of $1.4$.
- **Storage can fail.** On a full disk the kept evaluations go first. What still doesn't fit stays in memory, and the app says so and
  offers a backup. A lost connection to the database is opened again.
- **A damaged review** is made anew when its game is opened, and a screen that fails to load gives way to a message with a reload
  button while the rest keeps working.

## Accounts

- **A part of the storage each.** Every account has its own database, options and unfinished game. `src/db/space.ts` finds out whose part
  a page works with before anything else is read, and `public/theme.js` follows the same rule for the first paint. Changing accounts loads
  the page again, so nothing of the one can end up with the other.
- **The first account takes over** what was there before. Whoever isn't signed in then gets a fresh part, with the same look.
- **Passwords** are stretched with PBKDF2 (SHA-256, 600,000 rounds, a random salt). They keep others out of the app, not out of the
  browser's storage, and the app says so.
- **Several tabs.** Signing out of an account with a password closes it in every tab. Without one, the other tabs offer to switch. A tab whose account was
  deleted elsewhere stops storing and says why.
- **Moving.** The file is the usual backup with name and picture. A new account takes it in before the page loads again and unpacks it there.

## Accounts on all devices

- **The device comes first.** An online account is one of the accounts above, with a server behind it. Everything is still read from and written
  to the device, so nothing waits for the network, and all of it works without one. The code for the server is only loaded for such an account.
- **Everything is a document** of a kind, with an id: a game, a review, the results of a day, the options. The app packs it, and the server
  doesn't look inside. It numbers the changes of an account, so a device asks for what is new since the last number that it has seen.
- **Marks.** Whatever changes the storage leaves a mark in the same transaction. A few seconds later the marked documents are compared
  with what was sent last, and those that differ are sent. A tab that is closed too early loses nothing: the mark is still there next time.
- **Nothing is overwritten unseen.** The server takes changes only from a device that knows all the others. One that is behind fetches first.
  If both have changed the same document, a rule for its kind puts them together: results of both count, the later review wins, and an
  option that was changed here stays while the others come from there. A test lets three devices work in random order, with
  lost answers and tabs that close half way, and in the end all three hold the same.
- **Reviews are fetched when they are opened**, because they take most of the space. The latest ones come ahead of time, unless the device saves data.
- **Deleting counts on every device**, unless something new was done there in the meantime: a review is made in minutes and deleted in a second.
  "Delete everything" also takes what this device has only heard of. A game that was deleted doesn't come back from Chess.com by itself,
  only when somebody links that account anew.
- **No email address.** The mail that comes with a free project only reaches its owner, so a forgotten password is replaced with a recovery code instead.
  Supabase Auth wants an address all the same. It gets one that is made from the name and that no mail can reach.
- **Safety.** The tables are in a part of the database that the web API doesn't show. The only ways in are a few functions that look at who is
  asking, and at whether the server still knows the session: a device that was signed out gets nothing from that moment on. A new recovery
  code or a deletion needs a password that was typed in the last ten minutes. New accounts and tries with a code are counted per
  visitor, and poor passwords are refused.
- **Limits.** The free plan holds 500 MB. An account may take 30 MB, one document 256 KB, and new accounts end before the database is full.
  Whatever doesn't fit stays on the device, and the app says so.
- **The server can sleep.** A free project pauses when hardly anybody uses it for a week. Then the app behaves as without a connection.
  A job on GitHub keeps it awake with five questions a day: what an account is called that doesn't exist. Supabase looks at how much the
  database is used, and each of them goes through the server function to the database twice. They need no password and leave nothing behind but a count
  that is thrown away after three days. If there is no good answer within about five minutes, the job fails.
- **The function runs next to the database**, wherever the visitor is, because it asks the database several times and the app asks it once.
  From across an ocean an answer takes 0.2 seconds instead of 0.9.
- **Tests without the server.** The unit tests and the browser tests run the real rules on a Postgres inside the test, next to the real server
  function and an imitation of Supabase Auth. The same list of checks runs against the real project with `npm run online:check`, and
  `npm run online:round` takes one account through its whole life there, in two browsers.

## Coaches and their voices

- **Characters of our own.** People asked for the voices of famous players and for a famous cat. Voices, names and faces belong to the people
  who have them, and other sites' bots to those sites. So there are ten new characters, among them an unhurried lion, a hare who can't stop
  talking, a parrot who runs a show, and a kitten with no mercy.
- **Words.** Each coach has several lines for every moment, from a missed mate to a rematch, and none comes back before the others had their
  turn. A comment is one of those lines plus what the detectors found, and Ledger leaves the line out.
- **Voices are made on the device.** Text is cut into sentences, words that models stumble over are respelt ("Najdorf", "en passant",
  moves such as Nxe5+), eSpeak turns it into sounds, and the model turns those into a voice. Each coach has an own voice in both
  packs, moved up or down in pitch and with an own pace. A speech recogniser wrote down samples of all of them to find words that come out wrong.
- **Nothing waits for a voice.** A device that can't keep up falls back to the light voices, then to its own, and tries again after a month.
  The next comments are prepared while one is read, and whatever is no longer on the screen is dropped. Reviews in the background step back
  to one engine while a voice is being made, and take all cores again right after it.
- **The voices of a device** are the fallback, and they are unreliable: some never say that they are done, some lose what is said right after
  they were told to be quiet, and some never begin. Each sentence therefore has a time limit, so playing through a game goes on by itself.
- **Consent.** Speech is on at first, with a switch for reviews, games and puzzles. A computer fetches the voices when a coach first has
  something to say. A phone, or a connection that saves data, asks first.
- **At the board.** Every coach plays at a strength of their own, which can be changed. A remark needs a reason: a piece taken, a chance
  missed, a check, a long think. They keep quiet for a few moves after each one.

## Coaches with recorded voices

- **Fixed lines, spoken in advance.** Nothing is written or spoken while the app runs. A coach is a file with lines by situation and tone, a clip
  for each line, and a portrait. The code knows no coach by name.
- **Truth first.** 269 situations, from a fork to a stalemate thrown away, and for each of them a test on the board and the engine's lines. A
  line may say no more than its situation. What isn't certain is left out, and there is a general remark for every label. The unit tests check
  the claims against another library for the rules, and look at positions with and without each pattern.
- **Which remark.** Every situation has a weight. The most telling one is said about three times in four, the same kind is not repeated
  within a few moves, and what stays true for a while ("winning by a mile") rests before it is said again.
- **No repeats.** The app remembers what was heard, by situation and tone. A group starts again when it is through, and the lines from its end
  wait a little longer. A line counts after 0.7 s, so whoever flicks through a game loses none.
- **Jokes** are spread over the game before it starts: one in every stretch of eight or three comments, at the moment that asks for it most, with a plain
  comment on either side. Styles take turns. A simulation of 194 games came to 1 in 8.2 and 1 in 3.1, and never two in a row.
- **Swearing** outside of jokes is a tone of its own. In savage mode such a remark is three times as likely as a clean one, and in the other two
  it is never said.
- **Two personalities.** A coach's file may hold a second one, with its own name, face, voice and lines. Where they come and go by themselves,
  the game decides before it starts: a blunder calls the second one four times in five, smaller mistakes less often, and after ten quiet
  half-moves it may turn up without a reason. It stays for about six half-moves, longer if there are more mistakes, and a brilliant move may
  send it away early. In the simulation it had 30 % of the moves, in three or four visits a game. Whoever takes over may say so, and never
  uses a line of the other one.
- **Timing.** The clips of the moves around the present one are decoded in memory, and those of the whole game are fetched in the background.
  In a browser the sound starts about 20 ms after the key. A clip that is cut off fades within 10 ms, and the next one begins after that. While
  somebody skips, the coach waits 0.12 s, and isn't cut off at every move.
- **The lock.** The website is public, but a friend's voice is not for everybody. Clips, lines and portrait are encrypted with AES-256 under names
  that say nothing. The key is wrapped with another one that is made from the code (PBKDF2, 600,000 rounds), and the browser keeps it in a form
  that can't be read out. Coaches with the same code share a lock: one code opens all of them, and a coach who is added later comes in with the
  key that is there already, unless they were taken off this device.

## Sharing, offline use and access

- **GIF.** Every frame keeps only the squares that changed, with a palette of its own. Seven key moments take 0.4 s and 350 KB at 640 px.
- **Annotated PGN** carries labels as standard symbols, `[%eval]`, `[%clk]`, the coach's words and better lines. Reading it back gives
  the same game, so nothing is imported twice.
- **Offline.** The service worker keeps files by name and content hash, so an update downloads only what changed, and the old version
  stays whole until the reader reloads. It also adds the headers that engine threads need.
- **Content policy.** Scripts, workers and fonts only from the site itself, connections only to Chess.com, Lichess and the server of the online accounts.
- **Three board layouts:** panel below the board, panel beside it, and a compact one for phones held sideways. A test checks that the
  board, both clocks and the buttons are in view together on eight window sizes.
- **A review on a phone held upright.** Safari and Chrome keep about a fifth of the screen for themselves, so words below the board would be heard
  but not seen. The coach talks at the bottom of the window instead, right above the buttons, and the board stays where it is. The report is a page
  without a board, and the tabs are just above the board. A test reads every comment of a game on seven sizes of phones and tablets.
- **Without a mouse or without seeing the board.** Every screen passes the axe rules (WCAG 2.2 AA) in dark, light and on a phone. Moves can be
  typed, the position is available as text, and each move is announced.

## Phases

Each phase ends with its tests passing and a look at the running app.

1. **Board and PGN.** Piece art, board (drag, tap, arrows, promotion), PGN and FEN parsing, file upload, username import, library.
2. **Engine.** UCI, pool, presets, cache by FEN, progress, cancel, resume, live analysis, play against the engine.
3. **Classification.** Config, all 12 labels, traces, Maia, scores, unit tests, corpus audit for false positives.
4. **Review UI.** Summary, move by move, key moments, retry, trap viewer, lines, exploration, time graph, debug panel.
5. **Coach.** Detectors with tests, personalities, speech with the voices of the device, game story.
6. **Training and stats.** Spaced repetition, spot the trap, dashboard, opening explorer.
7. **Polish.** Animation, shortcuts, themes, mobile, PGN, image and GIF export.

## Second stage: puzzles for everything, accounts and a plan

Asked for: puzzles of every kind with a difficulty and an Elo range beside each one, an account with a Chess.com name, statistics of all
sorts, an improvement plan, a better logo and an easier start. Decisions, before any code:

- **Two sources.** Practical puzzles come from the open Lichess puzzle database (CC0, 6.2 million positions from real games, each rated
  by its solvers). Composed problems (directmate, helpmate, selfmate, reflexmate, seriesmovers, proof games, fairy chess) are made by a
  generator of our own and checked by a second, independent solver.
- **Small files, no server.** The puzzles are packed to about 30 bytes each and split into some 700 files, sorted by theme and rating.
  A themed set opens one or two of them, about 50 kB each.
- **Every puzzle has a difficulty** with a name and an Elo range. For practical puzzles the range is the rating and its uncertainty.
  For composed problems, endings and puzzles from one's own games it is an estimate, and the app says so.
- **One log.** Every attempt goes into one list with time, result, themes and rating. Statistics and the plan are worked out from it.
- **Accounts work without a server.** Each account has its own database and settings in the browser, and moves to another device as a file.
  A password only locks the screen, and the app says that too. The code talks to one interface, so an online account can come later.
- **The plan is evidence first.** Every piece of advice names the numbers behind it and links to the exercise that helps.

Phases, each with its tests and a look at the running app:

8. **Puzzle data.** Choose, tag, pack, load. Own detectors for what the database doesn't name: overloading, desperado, corridor mates,
   opposition, pawn races, queen and exchange sacrifices, perpetual check and more.
9. **Trainer.** Themes, openings, levels, rated mode, history, results per theme.
10. **Drills.** Sprints, survival, battles against bots and friends, puzzle of the day, own mixes.
11. **Composed problems.** Rules, solver, generator, player.
12. **Endgames.** Play it out against perfect defence, and famous studies.
13. **Accounts.** Create, sign in, switch, lock, move.
14. **Statistics and plan.** Chess.com profile, statistics, weekly plan.
15. **Home, logo, navigation.** Then tests on desktop and phone, documentation, and the public site.

## Third stage: coaches who talk

16. **Voices.** Natural speech on the device, with fallbacks for every browser.
17. **Coaches.** Ten characters with portraits, words and voices of their own, chosen anywhere in the app.
18. **Opponents.** Play against any of them, with remarks at the board.

## Fourth stage: one account on every device

19. **Server.** Rules of the database and one function, tested on a Postgres inside the unit tests before anything goes to the real project.
20. **Keeping in step.** Documents, marks, rounds, rules for changes on both sides, tests in random order.
21. **Screens.** Make an account, sign in, recovery code, state of the account, signing out, deleting.
22. **For real.** A browser test with three devices, then the same checks against the real project, and the public site.

## Fifth stage: coaches with recorded voices

23. **Lines.** Situations, thousands of lines for the first coach, and checks for near copies and claims that go too far.
24. **Clips.** A voice model on the computer that makes them, a recogniser that listens to every take, and a way to go on after a stop.
25. **Player.** What is true, which line, the sound with the move, the summary, jokes in three levels, and the lock.
26. **Tests.** An invented coach whose clips can be told apart by their length, so that a browser test can compare what is heard with what is read.
27. **Three more.** A strict grandmaster, a sports commentator and a sarcastic grandpa: 2,519 lines each, voices that belong to nobody, drawn
    portraits, and one code for all four.
28. **Second personalities.** A coach with two sides, who take turns by themselves or as the reader likes, 39 more situations (en passant,
    underpromotion, twenty openings), and swearing as a tone of its own.
29. **A fifth coach.** Two people in one: 4,667 lines for the loud one and 2,370 for the evil one, with swear words from eighteen languages and
    the jokes that chess players tell each other online, recorded and checked the same way. No clip begins with a breath, so the voice comes as soon
    as the move is shown.

## Design direction

The interface follows Chess.com's Game Review, because that is what most readers know: menu on the left, board with a player and a clock
at each end, and a panel with the coach, the table of labels, the moves and one large button that leads on. It starts with a dark page,
a board of dark wood and outlined pieces. A green board with smooth pieces is one tap away.

**The start page answers one question: what to do today.** The tasks of the plan and the puzzle of the day come first, then four things to
begin with one click, the latest games, the ratings and one insight. Whatever is opened there leads back there. A first visit shows what the
app is for instead, with the link to Chess.com as the shortest way in.

**Five places on a phone:** Home, Puzzles, Games, Insights, and More for the rest. Wide windows show the whole menu.

**The logo** is a knight whose mane is an arrow that points back. It is drawn once, as two paths in `src/ui/common/logoArt.ts`. The menu, shared
pictures and the icons for browsers and phones (`npm run icons`) are all made from them.

**Only the style is theirs.** Pieces, labels, menu pictures and coach portraits are vector paths drawn for this project, the surfaces of
the boards are computed from noise, and the sounds are synthesised with Web Audio.

**A look is data.** Settings become CSS variables in one place (`src/ui/theme.ts`), and the board, the shared picture and the GIF all read
the same settings. Three rules keep any mix usable:

- A surface is a grey picture laid over two plain colours, so each of the eight goes with every pair of colours.
- Words in the colour of a label or a button are moved towards black or white until their contrast is at least $4.5$, whatever colour was chosen.
- In the palette for colour blindness, a good move and an error are at least $11$ apart in OKLab (times 100) for each of the three common
  kinds. With the usual colours that is as little as $1.5$, because green and orange look the same.

Settings saved by an earlier version are carried over: boards and pieces that were chosen on purpose stay.

## Licences

Stockfish, the Maia weights and eSpeak NG are GPL-3.0, so the project is GPL-3.0-or-later. The opening dataset is CC0, the fonts are OFL, both
speech models are Apache-2.0, and ONNX Runtime Web is MIT.
