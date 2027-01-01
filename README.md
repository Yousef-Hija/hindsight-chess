# Hindsight

Hindsight reviews your chess games in the browser. Import a game or play one, and Stockfish looks at every move.
You get a label for each move, a coach who explains it out loud, and puzzles made from your own mistakes. Link your Chess.com account, and
Hindsight sees what costs you points and makes a training plan from it. Over a million more puzzles train every theme, each with its
difficulty as an Elo range. Everything is worked out on your device, and it stays there unless you make an account for all your devices.

**[Open the app](https://yousef-hija.github.io/hindsight-chess/)**, or run it yourself as described below.

![A tricky move in a review, with the coach explaining the trap](docs/review.webp)

## Start

You need Node.js 22.18 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. No game at hand? The start page has three famous ones.

## What it does

![The start page on a computer and on a phone, with the tasks of the day, the puzzle of the day, games and ratings](docs/home.webp)

| | |
| --- | --- |
| **Start page** | What to do today: the tasks of your plan, the puzzle of the day, your latest games, your ratings, and one insight a day. |
| **Import** | Paste PGN or FEN, upload files with thousands of games, or fetch games by Chess.com or Lichess username, filtered by date, time control, colour and result. A game that comes in twice is kept once. |
| **Play** | Play one of ten coaches, who talk during the game, or the silent engine. Any strength from 400 to full power, with or without a clock, and a review afterwards. Below 2000 they play like people of that rating do. |
| **Review** | Accuracy, estimated ratings, every label counted, grades by phase, evaluation and time graphs, key moments, best lines you can play out, and your own variations with the engine running. |
| **Retry** | Go back to your mistakes and find the better move, with hints. |
| **Coaches** | Ten characters with natural voices, coaches with recorded voices for Game Review, and a story of the game with three things to work on. See [below](#coaches). |
| **Puzzles** | 1,090,218 rated puzzles in 86 themes and 77 openings, for beginners and experts. See [below](#puzzles). |
| **Chess problems** | Composed positions with one solution: mates in 2 to 5, helpmates, selfmates, proof games, fairy chess and more. See [below](#chess-problems). |
| **Endgames** | 36 endings to play out against the best defence: basic mates, king and pawn, rook endings, famous studies. See [below](#endgames). |
| **Your mistakes** | They come back as puzzles at growing intervals, each with an estimate of how hard it is. "Spot the trap" uses the Tricky moves you faced. |
| **Chess.com link** | Give your username once, without a password. Your games, ratings and records come here, and new games follow by themselves. See [below](#your-chesscom-account). |
| **Insights** | Statistics of all sorts from every game you played: ratings, results, openings, the clock, your play style, your moves and your puzzles. See [below](#insights). |
| **My plan** | Three things to work on, the numbers behind them, and small tasks for each day of the week. See [below](#my-plan). |
| **Openings** | An explorer of the openings you play, with your results after every move. |
| **Share** | Annotated PGN, a review picture, and a GIF of the key moments. |
| **Accounts** | One account on all your devices, or several in one browser, each with their own games, results and options. See [below](#accounts). |
| **Customise** | 13 ready-made looks, or your own mix of boards, pieces, labels and colours. |

Press `?` in the app for the keyboard shortcuts. `M` lets you type a move instead of dragging a piece.

## How it looks

The app is laid out like the Game Review on Chess.com, so there is nothing new to learn. The gear next to the board opens everything
that can be changed, with a board that shows each choice at once. The same settings are under Options.

![The same position in eight of the ready-made looks](docs/looks.webp)

| | |
| --- | --- |
| **Themes** | 13 ready-made looks, each of which sets board, pieces, badges, buttons and background in one go. |
| **Board** | 27 boards, or two colours of your own, plain or on one of eight surfaces such as wood, marble and metal. Coordinates, the colours of the last move and of arrows, and dots for legal moves. |
| **Pieces** | 13 sets in three sizes, the speed of moves, and moves written with pictures or letters. |
| **Labels** | Four shapes of badges, three palettes, and a colour of your own for any label. One palette suits red-green colour blindness. Badges on every move, on special moves and errors, or on none. |
| **Page** | Dark, light, or as your device has it. The colour of buttons, and seven backgrounds. |

The shared picture and the GIF use the same board, pieces and labels.

## Coaches

![A game against Velvet, who has just taken a bishop, and the choice of coaches on a phone](docs/coaches.webp)

A coach explains your games, comments on your puzzles, and sits across the board when you want to play. Each has a face, a voice, a way
with words and a strength of their own. They were all invented for this app.

| | | Plays at |
| --- | --- | --- |
| **Marlow** | The patient old knight. Calm and kind, and explains the lesson behind each mistake. | 1200 |
| **Velvet** | The sweet little kitten. Tiny, polite and very soft. Nothing gets away from her. | full strength |
| **Rufus** | The unhurried lion. Squeezes small edges until they are big ones. | 2800 |
| **Dash** | The hare with no brakes. Talks fast, thinks faster. | 2100 |
| **Bravo** | The ringmaster parrot. Every game is a show, and every move gets a review. | 1000 |
| **Ember** | The dragon who only flies forward. Sacrifices first, worries later. | 1700 |
| **Nickel** | The park pigeon. Plays for crumbs, and wins them. | 1500 |
| **Sable** | The sharp-witted queen. Dry and a little merciless. | 1900 |
| **Pip** | The cheerful pawn. Celebrates every good move. | 500 |
| **Ledger** | The terse rook. Facts and numbers, no small talk. | 2400 |

Click the portrait next to a comment to change your coach. In a game you can set any strength for any of them.

**The voices are made on your device,** by a small speech model that runs in the browser, so nothing you read or play is sent anywhere. A
computer fetches the studio voices (68 MB) once, a phone asks first and then takes the light ones (26 MB). After that they work without a
network. You can also use the voices your device brings along, or turn speech off in reviews, games or puzzles.

### Voiced coaches for Game Review

These coaches talk with recordings: thousands of lines, each spoken in advance, which ship with the app. They greet you, have a word about every
move, and tell the summary at the end. You choose one under Options, or by clicking the portrait.

- **At once.** The clip starts with the move. Those for the moves around it are ready before you get there, and the next move cuts the old one off.
- **True.** A coach only names what the analysis has proved for that very position. When nothing special is certain, a general remark takes its place.
- **Never the same.** A line comes back only after all others of its kind were heard, also in the next games.
- **In view on a phone.** The coach and the words stay at the bottom of the screen, below the board and right above the buttons.
- **Jokes as you like them.** Off, Friendly (a clean joke about the move now and then) or Savage (a roast in about every third comment, with
  swearing). Friendly is the default, so nobody is roasted without asking for it.
- **Two personalities.** A coach can have a second side, with a face, a voice and words of its own. You switch it on or off, or let it come by
  itself: after a blunder, for a few moves, and now and then for no reason. A button in the review calls it, or sends it away.
- **For friends.** A coach can have a lock, for instance because of somebody's real voice. The files on the website are encrypted, and a code opens them,
  once on each device. Coaches with the same code come together, and one that is added later appears without typing it again.

Five of them are in the app, all behind one code: a funny friend, a strict grandmaster, a sports commentator, a sarcastic grandpa, and a loudmouth
with an evil side. A coach is a folder of data, so new ones need no new code. [`coaches`](coaches/README.md) says how to add one, with an example to
copy and a script that records the lines on your own computer.

## Puzzles

![The page of puzzles: rated puzzles, the puzzle of the day, drills, endgames, problems and themes](docs/puzzles.webp)

Every puzzle shows its difficulty: one of six levels, from Beginner to Expert, and the Elo range of the people who solve it about half the
time. Pick one theme at a time, such as mate in 2, forks, smothered mates, rook endings or underpromotion, or let the app choose. The search
at the top of the page finds everything by its usual names, whether you type helpmate, Zwischenzug, Puzzle of the day or the name of an opening.

| | |
| --- | --- |
| **Rated puzzles** | All kinds mixed, always at your level. Your puzzle rating moves with every answer, and you can ask for easier or harder ones. |
| **By theme or opening** | Goals, tactical motifs, checkmate patterns, phases, endgames and special moves, or the opening you play. |
| **Sprint and survival** | As many as you can in 3 or 5 minutes, or without a clock until the third mistake. |
| **Battle** | Race one of eight bots, or send a friend a link: both get the same puzzles, and see each other's score climb. |
| **Puzzle of the day** | One for everyone, with a calendar of the past days. |
| **My mixes** | Your own choice of themes, opening, difficulty, number and time for each puzzle. |
| **Second try and results** | Puzzles you missed come back. Charts show your rating, your days, and your level in every theme. |

After each puzzle the coach says what the first move does, and you can step through the solution or analyse the position.

The puzzles come from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0), which has 6.2 million positions from real games.
The app keeps the well-liked ones whose rating is certain, and adds 19 themes of its own, among them overloading, desperado, corridor
mate, opposition, pawn race and perpetual check. The files are small, so a set opens in a moment: see [PLAN.md](PLAN.md#puzzles).

## Chess problems

These positions are composed, not taken from games. Each asks a precise question, and exactly one move or one line answers it. The level and
the Elo range beside each one are an estimate.

| | |
| --- | --- |
| **Mate in 2, 3 and more** | White forces mate, whatever Black does. The app defends as well as possible, and refutes a wrong move on the board. |
| **Helpmates** | Both sides work together to mate the black king. You play both. |
| **Selfmates and reflexmates** | White forces Black to give mate. In a reflexmate whoever can mate has to. |
| **Series** | One side makes all its moves in a row, to mate, to stalemate, or to be mated. |
| **Proof games** | Only one game reaches the diagram in that many moves. Find it. |
| **Fairy chess** | Seven new pieces, from the grasshopper to the amazon. Boards of 5 × 5 and 6 × 6, and a cylinder whose edges touch. Circe, Andernach, Madrasi and grid chess. |

Once a problem is solved, you can play through every defence and see which other first moves almost work.

There are 5,668 of them. Apart from two classics by Paul Morphy and Sam Loyd, a program composed them for this app. A second solver that shares no
code with the first one has gone through all of them and agrees that each has exactly one solution. [PLAN.md](PLAN.md#composed-problems) tells how both work.

## Endgames

Knowing that a position is won is one thing, winning it another. Here you play it out to the end, and the other side never makes it easy.

| | |
| --- | --- |
| **Mate a lone king** | Queen, rook, two bishops, bishop and knight. A new position every time, from the last few moves or from anywhere on the board. |
| **King and pawn** | The square, key squares, the opposition, breakthroughs, triangles, and pawns that must not be touched. |
| **Rook endings** | Lucena, Philidor, Vančura, checks from the side, and a rook against a bishop, a knight or a pawn. |
| **Queen, bishop and knight** | A queen against a pawn on the seventh, fortresses in the corner, the wrong bishop, bishops of opposite colours. |
| **Studies** | Réti, Saavedra, Lasker and Reichhelm: one way only. The idea is explained once you have found it. |
| **Win or draw?** | King and pawn against king, a new position each time. Decide at a glance, then read the reason. |

Every move is judged at once. If the win or the draw slips away, you see the answer that proves it and can take the move back. After a mate you
learn how many moves it took and how many it takes at best.

Ten kinds of endings are known down to the last move: the app works out every possible position the first time you open one, which takes a second
or three. In all others Stockfish is the opponent and the referee. The difficulty of an ending is an estimate.

## Your Chess.com account

Under **Account** or **Insights**, type your username on Chess.com, or paste the address of your profile. Hindsight shows who it found, and
after a click on "Yes, that's me" it reads what anyone can see there: ratings, records and the games of the last year. Older years follow on request.

- **Statistics** come from all of these games at once. They don't need a review.
- **The library** gets your 30 newest games, and from then on every new one. The last ten are reviewed in the background, if you like.
- **Later visits** look for new games by themselves, at most once an hour.
- **Unlinking** removes the statistics. Games in your library stay.

No password is needed, because nothing private is read.

## Insights

![The overview, with games, score, rating and accuracy, and what stands out](docs/insights.webp)

Every chart comes with one sentence that says what it shows, and with a table of the same numbers. Filters for period, speed, colour and
place apply to all pages.

| | |
| --- | --- |
| **Overview** | Games, score, rating and accuracy, what stands out, and the days on which you played. |
| **Rating** | A line for each speed, your best and lowest rating, how strong you played, every month, best wins and surprise losses. |
| **Results** | By colour, strength of the opponent and length of the game, how games end, streaks, and the people you met most. |
| **Openings** | Your score with each opening against what the ratings promise, its variations, latest games, and puzzles from it. |
| **Time** | How you use your clock, games lost on time, when you play, and how you do late in a session or right after a loss. |
| **Play style** | What you make of a lead, what you save when behind, castling, trades of queens, and every kind of endgame. |
| **Moves** | From your reviews: accuracy over time, the weakest phase, blunders by time control, errors by piece and by part of the game, tactics you miss, traps set and sprung. |
| **Puzzles** | Your puzzle rating, your level in each theme, sprints, endgames and problems. |

Where it says "usual at your level", the number was measured on 78,263 rated games of the open Lichess database, with the same code
that reads your games. A difference that could well be chance is called that.

## My plan

![A plan for a week: today's tasks, and three points to work on with the numbers behind them](docs/plan.webp)

The plan compares your games and puzzles with what is usual at your level, and works out where you have the most points to gain. It picks
three of these points for the week and splits them into tasks that fit the time you have, from 10 to 60 minutes a day: puzzles of
one theme or from one of your openings, endings to play out, lost games to look at, and things to mind in your next games.

Tasks count by themselves as you go. Every day has its own short list, a task that doesn't suit you can be swapped, and after seven days a new
week begins with a fresh look at your games. Set a rating as your goal, and a chart shows how far it is and when you might get there.

It works without a Chess.com account as well: it then begins with puzzles and endings for your level.

## Accounts

You can use everything without an account. Make one under **Account** if you want your games on all your devices, or if others use the
same browser. It takes over what you have done so far.

**On all your devices.** Sign in with your name and your password, on as many devices as you like. Games, reviews, results, options, your
plan and the link to Chess.com come along.

- **Without a connection** everything works as always. What you do is kept on the device and goes to the others later.
- **The recovery code** comes when you make the account. It lets you choose a new password if you forget yours. You are never asked for an
  email address, so keep the code in a safe place: without it nobody can help you.
- **After a new password**, your other devices ask for it.
- **Signing out** can leave a copy on the device, behind your password, or remove everything from it.

**Only in this browser.** Such an account never leaves the device, and a password is up to you. You can put the account online later, or save
it as a file and open the file when you create an account on another device. Later files add only what is missing.

A password keeps others who use the browser out of your account. It doesn't encrypt what is stored on the device: someone who knows
their way around the browser's storage can still read it. The browser only keeps a stretched hash of it (PBKDF2, 600,000 rounds).

### What the server knows

Online accounts of the public site are kept in a [Supabase](https://supabase.com) project in Ireland: your name and picture, games, reviews,
results and options, the link to Chess.com, and hashes of your password and your recovery code. Whoever runs the site can see all of this apart from
the password and the code. Other visitors can't. To stop abuse, the server also counts for up to three days how often accounts are made or recovered from
one network address, which it only stores as a hash.

**Delete this account** removes all of it from the server and from the device at once. An account holds 30 MB. That is
room for about 3,000 games with their reviews.

## How moves are judged

An evaluation of $cp$ centipawns becomes the points a player can expect, from 0 to 1. A forced mate is $E = 1$ or $E = 0$.

$$E = \frac{1}{1 + e^{-k \cdot cp}}, \qquad k = 0.00368208 \cdot f(\text{rating}), \qquad L = \max(0, E_{\text{best}} - E_{\text{played}})$$

$f$ grows from $0.74$ at 1000 to $1.12$ at 2400, because stronger players convert the same advantage more often.
The first label that fits is used:

| | Label | When |
| --- | --- | --- |
| 1 | Book | The position is in the lichess opening dataset, and sound moves lead there |
| 2 | Forced | There was only one legal move |
| 3 | Brilliant `!!` | A sound sacrifice that was not needed to win |
| 4 | Great `!` | The only good move, or one that changes the outcome |
| 5 | Miss | The opponent's error, a win or a mate was let go |
| 6 | Tricky `!?` | A sacrifice or threat that most players would not find, for a small price: $0.02 \le L \le 0.10$. At most two replies hold, and a natural one loses at least $0.15$ |
| 7 | Best | The engine's first choice, or a move just as good: $L \lt 0.005$ |
| 8 | Excellent | $L \le 0.02$ |
| 9 | Good | $L \le 0.05$ |
| 10 | Inaccuracy `?!` | $L \le 0.10$ |
| 11 | Mistake `?` | $L \le 0.20$ |
| 12 | Blunder `??` | $L \gt 0.20$ |

Brilliant and Great are easier to get for newer players. Which replies are natural, and what most players would do, comes from
[Maia](https://github.com/CSSLab/maia-chess), a network trained on human games. It runs in the browser too.

The accuracy has a win chance $W$ of its own, for a player who is $x$ pawns ahead, the same for every rating. Behind, it is $1 - W$:

$$W = \frac{1}{2} + \frac{1}{2} \cdot \frac{x^{1.75}}{x^{1.75} + 2.9^{1.75}}, \qquad A = 100 \cdot e^{-5.4 \cdot (W_{\text{best}} - W_{\text{played}})}, \qquad A_{\text{game}} = \max(0, 2 \bar{A} - 100)$$

$\bar{A}$ is the mean over all moves that were not forced. The phases, tactics and defense are scored the same way.

The game rating starts from the player's own rating and moves by how far the accuracy was from a usual one at that rating. It says how
strong this one game was, and typically lands about 400 points away from the player's own number.

### Next to Chess.com

Chess.com does not publish its formulas. The one above was worked out from the accuracies in its public game archives, and so was the list of
doubtful openings that count as book. On 45 games that played no part in this, between players rated 1000 to 3450:

- the accuracy is the same on average, typically $2.2$ points apart, and within 5 points for 90% of the players,
- in all 35 games where Chess.com sees one player at least 5 points ahead, the same player is ahead here.

Below 1000 there are more errors to judge, and so more to disagree about: on 24 games the accuracy is typically $2.5$ points apart, and within 5 for 77%.

The labels follow the rules that Chess.com describes, but its engine and its exact limits are its own, so some moves get another label there.
The game rating is the least certain part, as there are hardly any examples to compare with.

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

A game with many mistakes takes longer, as more of its moves get a second look: 64 moves between players rated 600 took 5 minutes at Standard.

## Put it online

The website is the `gh-pages` branch of this repository. Every push to `main` is tested and built, and the result replaces that
branch: see [`website.yml`](.github/workflows/website.yml). To put a copy somewhere else, fetch the natural voices once. They are too large
for the repository, and without them the app reads aloud with the voices of the visitor's device.

```bash
npm run voices
```

Then build:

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

The app only contacts `api.chess.com` and `lichess.org`, and only when you import by username or have linked your Chess.com account.
Accounts for all devices also contact their server. Without one, nobody's browser does.

### A server of your own

A copy of the app uses the accounts of the public site until you give it a project of its own, or none. With an empty address in
[`src/config/online.ts`](src/config/online.ts) it offers only accounts that stay in the browser. For a project of your own:

1. Make one on [supabase.com](https://supabase.com). The free plan is enough, but it pauses a project that hardly anybody uses for a week. The app then
   goes on as it does without a connection, until you start the project again on their website. See below for how to keep it awake.
2. Put its address, its publishable key and its region into [`src/config/online.ts`](src/config/online.ts), and the address into the content policy in
   [`public/_headers`](public/_headers) and [`vercel.json`](vercel.json).
3. Set up the database and the server function with the [Supabase CLI](https://supabase.com/docs/guides/local-development):

```bash
npx supabase login
```

```bash
npx supabase link --project-ref your-project
```

```bash
npx supabase db push --remote
```

```bash
npx supabase functions deploy account
```

This checks the result from the outside. It makes two accounts, tries every way in and out, and deletes them again:

```bash
npm run online:check
```

And this lives through one account with the app itself, in two browsers:

```bash
BASE=https://your-site.example/ npm run online:round
```

The row in the table `hindsight.limits` says how much an account may hold, and how many can be made in a day.

**Keeping it awake.** GitHub asks the server a few questions every day ([`awake.yml`](.github/workflows/awake.yml)), so that Supabase sees it in use.
That is usually enough, but Supabase doesn't promise it. It writes to the owner of a project about a week before it pauses it. In a copy of this
repository the job is off until you allow workflows under **Actions**. GitHub also switches it off when nothing in the repository has changed for 60
days. **Enable workflow** on the job's page under **Actions** turns it on again.

## Checks

| Command | What it runs |
| --- | --- |
| `npm test` | Unit tests: rules, PGN, import, every label, scores, coaches, speech, training, statistics, the plan, storage, accounts, exports, backup, and online accounts on a Postgres inside the test |
| `npm run test:engine` | The engine code against the real Stockfish: mates, order of lines, time caps, cancelling, strength |
| `npm run test:e2e` | The app in a browser: every screen, accessibility, offline use, and what happens when things fail |
| `npm run online:check` | The real server of the online accounts, from the outside |
| `npm run online:round` | The app at `BASE` with that server: a computer and a phone share an account, which is deleted at the end |
| `npm run online:awake` | A few questions to that server, as GitHub asks them every day |
| `npm run corpus -- games=20` | Reviews real games and lists every Brilliant, Great and Tricky move, to check for false positives |

The browser tests need a browser once (`npx playwright install chromium`) and a build (`npm run build`), which they serve themselves.
`npm run test:e2e -- 05 12` runs only the parts with those numbers. To test another server, name it, for example
`BASE=http://localhost:5173/ npm run test:e2e` while `npm run dev` is running.

## Where things are

```
coaches        the voiced coaches: a folder of data for each, and how to add one
src/config     thresholds, labels, engine depths, training intervals
src/core       everything that thinks, without React or the browser: also runs in Node
src/audio      sounds and speech
src/workers    Stockfish, Maia, the voices and the GIF encoder off the main thread
src/store      app state and storage
src/online     accounts for all devices: signing in, and keeping devices in step
src/ui         board, screens, charts
src/share      review picture and GIF
src/offline    service worker
supabase       the server of the online accounts: rules of the database, and one function
public         engine, Maia networks, opening book, puzzles, problems, surfaces of the boards
```

The looks are in [`src/config/look.ts`](src/config/look.ts), boards in [`src/ui/board/themes.ts`](src/ui/board/themes.ts), and pieces in
[`src/ui/board/pieces`](src/ui/board/pieces). `npm run textures` draws the surfaces of the boards anew, and `npm run icons` the app's icons.

The words of the coaches are in [`src/core/coach/cast`](src/core/coach/cast), one file each, and their portraits in
[`src/ui/common/coachArt.ts`](src/ui/common/coachArt.ts). `npm run samples` records anew how each of them says hello.
`npm run coaches` checks the voiced coaches and puts them into `public/coaches`. What they may say about a move is decided in
[`src/core/coach/voiced/facts.ts`](src/core/coach/voiced/facts.ts).

`npm run openings` rebuilds the opening book from the files in `data/openings`: a copy of the lichess dataset, and two lists that say which
of its moves are not sound enough to count as book.

The puzzle files are in `public/puzzles`. To make them anew, download `lichess_db_puzzle.csv.zst` from Lichess, and then run

```bash
zstd -dc lichess_db_puzzle.csv.zst | npx tsx scripts/puzzles/tag.ts > puzzles.tsv
```

```bash
npx tsx scripts/puzzles/pack.ts puzzles.tsv
```

The composed problems are in `public/problems`, and the programs behind them in `scripts/problems`. This composes mates in 2 for a minute,
starting from the number 1. Other numbers give other problems, and [`recipes.ts`](scripts/problems/recipes.ts) lists the kinds:

```bash
npx tsx scripts/problems/compose.ts direct2 60 1
```

## Licence

GPL-3.0-or-later, because Stockfish and the Maia networks are. The opening names come from
[lichess chess-openings](https://github.com/lichess-org/chess-openings) (CC0), and the rated puzzles from the
[Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). What is usual at each rating was measured on games
of the [Lichess open database](https://database.lichess.org/) (CC0). The font Figtree is under the SIL Open Font License.

The studio voices are [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, in the form made by
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), and the light ones are [Kitten TTS Nano](https://github.com/KittenML/KittenTTS) by
KittenML, packed by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). The models are under the Apache License 2.0.
[ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT) runs them, and [phonemizer](https://github.com/xenova/phonemizer.js)
(Apache 2.0) with [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0) tells them how words sound.
The clips of the voiced coaches were spoken beforehand by [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) (Apache 2.0), which isn't part of the app.

Boards, pieces, labels, icons, coaches and sounds were made for this project: the style is that of Chess.com, but no file
of theirs is used. The coaches are characters of its own, not real players or anybody else's bots. Hindsight has no connection to Chess.com or Lichess.
