# Puzzle games

The test bench can also build and playtest quick, multi-level puzzle games
(speed puzzles played on a grid), alongside the card games. A puzzle is a
normal project with `kind: "puzzle"`, so storage, sessions, share links and
deployment work unchanged. Card projects are not affected.

The first game is **Greed**: in one quick drag, sweep up as many peas as you
can without touching a Brussels sprout.

## How a puzzle is put together

A puzzle is data (`project.puzzle`) plus a few reusable parts:

| Part | Where | What it is |
|---|---|---|
| Mechanic | `static/js/puzzle/mechanics/` | The core interaction: a pure state machine (`down`, `move`, `up`, `timeout`) in cell units, with no DOM. It declares its own options, and the editor builds its form from them. Greed uses `rectSweep`, `memoryTap` for DisaPEAr levels and `pathDraw` for PEAthfinder ones. |
| Board | `puzzle/board.js` | A grid made from a level spec and a seed: shapes (`rect`, `corners`, `diamond`, `cross`, `hole`, or a text mask), placement rules for special tiles (`random`, `spaced`, `even`, `edges`, `centre`), big tiles (pieces covering several cells), per-icon size and colour variety, and a turn (`rotate`, e.g. 45 for a diagonal board). It also holds the solver `bestRect`. |
| Tiles and icons | `puzzle/icons.js` | Tile roles: **target** (score these), **forbidden** (selecting one loses) and **neutral**. A tile can cover `w` × `h` cells (a big tile), score a `value`, and `turn` (be placed on its side). Icons are SVG (`pea`, `sprout`, `carrot`, `courgette`, `dot`, `square`, `diamond`, `star`, `cross`, `emoji`), tinted per cell. The pea, sprout, carrot and courgette are painted characters instead (see below). |
| Levels | `puzzle/model.js` | A list of levels, then **endless** rules that keep making harder ones: bigger boards, more special tiles, more variety, a size "wobble" from level to level, and a "surprise" every N levels (a smaller board or a stretched one). On top of those, **special levels** come every so many levels (Greed: a diagonal board every 4-6, a fat cross every 7-9) and **new tiles** are brought in from given levels. `levelSpec(puzzle, n)` always gives the same spec for the same n. |
| Scoring | `puzzle/scoring.js` | A safe formula (the same `expr.js` language card games use). Default: `round(bestPct * timePct / 10)`, how close the player came to the biggest rectangle there was, times the share of the time left (`gridPct`, the share of the whole board, is there too). |
| Run | `puzzle/run.js` | One sitting, level after level: pure state, so tests and tools can play whole games. It adds the bonuses and turns wide boards upright on tall screens. |
| High scores | `puzzle/scores.js`, `backend/storage.py` | Three tables: highest score, highest level in one sitting, and quickest (in play time) to each milestone score. |
| Analysis | `puzzle/analysis.js` | A difficulty curve from solving many boards per level, plus playtest insights from saved runs. |
| Widgets | `static/js/widgets/`, `css/widgets.css` | Game-independent pieces: timer (tenths of a second), percentage meter, score counter, stat tile, countdown circle, score tally, tabbed high-score table. |
| Player | `puzzle.html`, `puzzle/player.js` | Plays any puzzle from its data. |

To add a mechanic, write `mechanics/<name>.js` with the shape described in
`mechanics/index.js` and list it there. Shapes, placements and icons are
registries too: add an entry and it appears in the editor.

## The rectangle sweep (Greed)

* Press on a cell and drag. The rectangle runs from the pressed cell to the
  cell under the finger, in any direction, so any cell it reaches into is
  included.
* It is fixed when the finger lifts, or as soon as it would shrink. The
  **shrink allowance** (default 0.5 of a cell) is how far the finger can come
  back past a cell edge before that counts, so a finger resting on a line
  doesn't end the level by accident. Turn off "Fix the rectangle when it
  shrinks" to let it follow the finger back.
* A forbidden tile anywhere in the rectangle loses the level at once. With
  one life the game ends and the player keeps the total from before that
  level; with more (`puzzle.lives`, Greed: 3) it costs a life and the level
  is played again on a new board (see below).
* **Target** (`puzzle.target.share`, Greed: 2/3): before each level the
  solver finds the biggest rectangle on the board, and the level needs at
  least that share of it (rounded up). Taking less loses the level with the
  reason `short`, so a player can't just play safe with a small rectangle.
  0 turns the target off.
* Running out of time loses by default. Set **When time runs out mid-drag** to
  "fixes the rectangle" if you'd rather score with no time left.
* Every point the device reports is checked (coalesced pointer events), so a
  fast flick can't skip over a sprout between frames.
* **Big tiles** are taken whole once the drag covers more than
  **pieceThreshold** of them (default 30%). This is measured from the pressed
  cell to as far as the finger has gone, not in whole cells, so a player can
  stop part way into a big tile without taking it. A target big tile scores
  its value (Greed: a 2 × 2 big pea is worth 8, a 3 × 1 carrot 9). A forbidden
  one (a giant sprout, a courgette) loses only once it is taken that way.
  While dragging, big tiles the rectangle reaches into but hasn't taken are
  outlined with dashes.

The solver is exact for one-cell tiles. With big tiles it also tries stopping
part way into the last row and column (in steps), which can take a target
piece while leaving a forbidden one. A brute-force check of the mechanic on
random boards matched it.

### Rule variants (sPEAd, StrategPEA, TorPEAdo, DisaPEAr, PEAthfinder, SlipPEAry, ExactliPEA, CarROTation)

Several puzzle types can share the same boards (`puzzle.variants`). The
**base** variant is every level's rules unless a scheduled one takes the
level.

**New kinds one at a time** (`puzzle.newKinds`, Greed: `{ after: 3, every:
[2, 3] }`): the others come in order of their `from` level, which is the
earliest each can come. A new one starts only once the last one to start
(sPEAd at first) has been played `after` times. It then comes back every
`every[0]`-`every[1]` levels until it has been played that often itself, so
the player has learnt it before the next one arrives. After that it is on
its own timetable: one every `every[0]`-`every[1]` levels from its last
learning level (the gaps picked at random, the same in every game, like
specials). A kind being learnt takes its level over any other. With `after:
0` each simply starts on its `from` level, as before (the same schedule,
level for level). `firstLevelOf(puzzle, id)` gives the level each first
comes on; targets that rise and DisaPEAr's peas count from there. The editor
shows the first levels beside the setting.

When several are due on the same level, the most overdue for its own gap
takes it (the levels since it last played over its mean gap, so a rare one
is not crowded out by a common one); a tie is broken at random, the same in
every game. The others wait for a later level. `scheduledVariant(puzzle, n)`
works the schedule out level by level from 1, once per puzzle. A variant can
set:

* `rects`: rectangles to make. Each is fixed as usual (on lift, or at its
  biggest when it shrinks) and the next press starts another; squares
  inside more than one count once. The level ends when the last one is
  fixed. A sprout in any of them loses at once, and so does time running
  out before the last is fixed.
* `gravity` (with `rects` above 1): after each rectangle its squares are
  cleared and, column by column, everything above slides down to fill them
  (a hole in the plate stays put and is skipped over), leaving empty
  squares at the top. Rectangles then add up rather than overlap. Big tiles
  are left out of these plates (they could not fall in one piece) and the
  plate is not turned. `slipped(board, rect)` in `board.js` gives the plate
  after one, with the moves, which the board animates (`view.fall`). The
  solver, `bestSlip`, searches the rectangles one after another, keeping the
  8 best plates after each step (different shapes only); it is not exact,
  since a rectangle that takes less now can make a bigger one later, and
  players sometimes beat it. It takes 30-100 ms a board.
* `timeLimitMs`: its own time limit (on any level).
* `blasts`: forbidden tiles the first presses blow up instead of taking (a
  big one whole). Each leaves a crater, neither taken nor forbidden; the
  next press on anything else starts the rectangle. The solver
  (`bestBlast`) tries each forbidden tile as the one to blow up.
* `mechanic: 'memoryTap'` (`mechanics/memorytap.js`), with `revealMs` and
  `find: { count, addEvery, max }`: the plate is turned over, all of the
  first one-cell forbidden tile but `find` targets (one more every
  `addEvery` levels, up to `max`), with no big tiles. It is shown for
  `revealMs` after the countdown, then every square hides under a "?" and the
  clock starts; every target must be tapped. A forbidden tile tapped loses
  at once.
* `mechanic: 'pathDraw'` (`mechanics/pathdraw.js`): press on the start
  square (a ring) and drag a path through side-by-side squares to the end
  square (a flag), never onto a forbidden tile or a hole and never through a
  square twice; it takes the target value of the squares it goes through (a
  big tile once). The path steps one square at a time towards the finger, so
  a quick drag fills in the squares between; coming back onto the square
  before steps back; a finger only cutting across a sprout's corner waits,
  and only one well inside it (0.2 of a square) loses. Lifting pauses the
  path, and a press near its end picks it up. The flag stays closed until
  the path holds the target, so the level is lost only by a sprout or time.
  The start and end (`pathEnds`) are target squares near the two ends of the
  plate's long side, joined by open squares, picked from the board's seed.
  The longest path is too slow to find exactly, so `bestPath` starts from a
  shortest path and keeps pushing a step of it sideways into two free
  squares (a → b becomes a → a' → b' → b) while that takes more, in ten
  random orders, keeping the best: it reaches 85-93% of a plate's open
  squares in a few milliseconds. Players can beat it, rarely by much. (A
  path between squares of different chessboard colours visits an even
  number of squares, so all of them is not always possible.)
* `exact: { min, max }`: one rectangle of exactly a number of target
  squares, picked from the board's seed among the values a rectangle can
  take (`rectValues` lists every one, with how many rectangles take it and
  one of them) between `min` and `max` of the biggest. Fixed with any other
  number, the level is lost (`exact`). One rectangle that takes it is shown
  dashed afterwards.
* `options`: the mechanic's options on these levels (ExactliPEA:
  `{ lockOnShrink: false }`, so pulling back takes fewer rather than fixing
  the rectangle).
* `values: { tileId: n }`: what tiles are worth on these levels
  (`variantPuzzle` gives the puzzle with them, used for the board, the
  solver, the mechanic and the score). Target tiles worth nothing are drawn
  faded.
* `counts: { tileId: n }`: tiles added to these levels' plates.
* `introduce`: like the puzzle's own `introduce` (below), tiles brought in
  on these levels only (`from` and `growEvery` are game levels).
* `size`: the plate is this many times as big each way (the special tiles
  scaled to match, so it is as crowded).
* `target: { share, shareTo, rampTo }`: its own target, a share of the most
  `rects` rectangles could take together (or of the solver's path), rising
  from `share` on its first level to `shareTo` by level `rampTo`. Without
  one, the puzzle's target.

On levels that count something other than squares of the plate (DisaPEAr,
PEAthfinder, SlipPEAry, ExactliPEA, CarROTation) the meter is out of the best, not the
plate. On ExactliPEA levels it turns red past the number.

Greed has eight. They first come on levels 4 (StrategPEA), 9 (PEAthfinder),
15 (TorPEAdo), 21 (DisaPEAr), 26 (SlipPEAry), 33 (ExactliPEA) and 39
(CarROTation), each after three plays of the one before. Over the first 80
levels 24 are sPEAd, and PEAthfinder (11) and StrategPEA (10) are the common
alternatives. "On level 3" below is a kind's `from`, the earliest it can
come:

* **sPEAd** (the base): one rectangle in 3.5 s.
* **StrategPEA**: on level 3, then every 4-6 levels, 3 rectangles in 28 s.
  Its target rises from 60% of the best three (two good rectangles will do)
  to 90% by level 40. On a typical board the best two take about three
  quarters of what the best three do, so by then it needs the two biggest and
  most of the third.
* **TorPEAdo**: on level 5, then every 4-7 levels. Blow up one sprout, then
  one rectangle in 10 s, at least 85% of the solver's best (95% by level 40).
  The tapped sprout is hit by a cartoon torpedo (`boom.js`): it zooms in from
  the nearer side of the plate trailing bubbles, and then come a flash, a
  jagged yellow and orange burst, smoke, bits of sprout, a jolt of the board
  and "BOOM!". The sprout goes and its crater appears as the torpedo hits;
  the player can draw straight away. With reduced motion there is just the
  burst, briefly. The briefing's demo has the torpedo and burst too.
* **DisaPEAr**: on level 7, then every 5-8 levels. All sprouts but 3 peas (one
  more every 6 levels, up to 10), shown for 5 s; then tap every pea in 10 s.
* **PEAthfinder**: on level 4, then every 3-5 levels. A plate 70% the size
  each way; a path from the ring to the flag in 25 s, holding at least half
  of the solver's path (65% by level 40). That is about 22 squares on its
  first level and about 85 by level 45. Courgettes are brought in gradually:
  1 or 2 on each PEAthfinder plate from the first, one more possible every 20
  levels; the path must go round them.
* **SlipPEAry**: on level 10, then every 4-6 levels (8 of the first 80). 3
  rectangles one after another in 30 s, the plate sliding down after each;
  together at least 60% of the solver's best (85% by level 50). New peas and
  sprouts slide in at the top to fill each gap (`refill`). Sprouts come as
  often as the plate has them, so as often as the level gives. The k-th tile
  into a column is fixed by the board's seed, the column and k
  (`refillTile`), so the solver plans with the same tiles the player gets,
  whatever order the rectangles come in. Without `refill` the top is left
  empty.
* **ExactliPEA**: on level 25, then every 8-12 levels (rare: about one level
  in 16). One rectangle of exactly a number between 30% and 70% of the
  biggest, in 15 s; pulling back takes fewer.
* **CarROTation**: on level 30, then every 5-8 levels. Peas (and big peas)
  are worth nothing and carrots 1 each, with 8 more carrots on the plate;
  one rectangle in 10 s catching at least half the carrots the best one
  could (75% by level 60). With so few carrots the target is rounded up, so
  more carrots keep it from being the very best before then.

**The start screen** lists the kinds of level in the order they come, each
with the level it first comes on. Tapping one opens a box with its badge,
one line of rules and a little looping animation of the moves. The rules are
made from its settings, so they stay true when a designer changes them; the
animation (`puzzle/demo.js`) is a 6 × 4 plate of the puzzle's own tiles and
a finger, still with reduced motion. The box also has **Practise: 3
rounds**: three levels of that kind from the level it first comes on, a new
plate each round. A lost round costs no life and moves on to the next
round. At the end come the rounds cleared and the stars, with "Practise
again" or the menu. Practice is a test run (`run.practice`), kept off the
high scores and the analysis, and it doesn't move the player's start level.
Practice boards are drawn as early levels whatever their number
(`boardView(..., { early: true })`): faces and shades as on level 1, and no
change of size or colour from square to square. The plate and its tiles are
the level's own.
"How to play" opens the rest: the tiles, the overview, the objective,
scoring and the end of a game. (A puzzle without kinds of level shows those
on the start screen as before.)

**The briefing** before a level names its kind with the badge. The first
two times a player meets a kind in a game, it also shows the rules line and
the animation, with "New!" the first time (not for sPEAd). After that it
shows just the name. This is counted per player name in the browser
(`cgtb.puzzle.seen.<project>`); practice doesn't count. A retry shows what
its first try did. "Start from level 1 again" also clears the count. Test
runs and practice always show the rules. The tag over the board names the variant
on every level and counts progress ("StrategPEA · rectangle 2 of 3",
"SlipPEAry · rectangle 2 of 3 · 40 of 70",
"TorPEAdo · tap a Brussels sprout to blow it up", "DisaPEAr · remember!
4.2", "2 of 5 found", "PEAthfinder · 12 of 22", "ExactliPEA · 9 of exactly
14"). The editor's "Rule variants" panel lists them (and
adds Greed's to an older project); `puzzle.html#p=<id>&variant=torpeado`
plays every level with one (a test run).

**The solver for several rectangles** (`bestRects` in `board.js`) lists the
maximal rectangles (ones that can't grow a row or column either way without
taking something forbidden; any best choice can be grown into them), each
as a bit set of what it takes (a piece of value v is v bits), and searches
for the best union, dropping a branch as soon as it can't beat the best so
far. It works in whole cells, so it is what is surely possible (a player
stopping part way into a big tile may do better). A brute-force check on
small boards matched it; on 16 × 21 it takes about a millisecond.

### Painted characters

An icon can be painted art: transparent images in `static/img/greed/`,
cut from the character sheets in `art/greed/` with `tools/cut_sprites.py`
(names left to right; the white round the characters is cleared from the
edges in, so white inside an outline stays). Each is named by veg, colour
and face: `carrot-happy`, `carrot-smug`, `carrot-cheeky`,
`courgette-yellow-angry` / `-scared` / `-grumpy` and the same in green, and
`parsnip-happy` / `-smug` / `-cheeky` (not used yet). A painted big tile
always fits its own squares: the size wobble that big tiles get is kept
between 0.85 and 1 for them, so carrots stay in line with the plate.

Peas and sprouts are named `veg-shade-face-looking`: shade 1 (darkest) to
5 (lightest), measured from each one's colour; the face (`blank`, `happy`,
`smug`, `suspicious`, `worried`, `surprised`, `grumpy`, `angry`, `scared`,
`sad`, `crying`); and which way it looks (`front`, `left`, `right`), e.g.
`pea-4-suspicious-right`, `sprout-1-blank` (a second of the same name ends
`-2`). The sheet had far more looking right than left, so every one looking
sideways also has a mirrored copy: as many look each way. The names, in
the sheet's order, are in `art/greed/peas-sprouts.names` and the mirrored
copies in `art/greed/peas-sprouts.flips`.

Each pea and sprout on a plate gets its shade and face from the board's
seed (the same every time that board is drawn), by the level:

* Shades: peas light and mid (3-4) and sprouts dark (1-2) at first, the
  range widening to every shade by level 50, so darker peas and lighter
  sprouts come in.
* Faces: about 1 in 20 has one at first (the rest are blank), rising to
  half of them by level 50, to distract.
* On a level with blasts (TorPEAdo) every sprout is scared or upset.
* Blanks come in only some shades; a blank takes the nearest shade there is.

These are set on the icon in `icons.js` (`shades`, `faces`, `rampBy`,
`moods`). A legend or demo shows a blank of a middle shade.

The result cards have a character in the corner: a happy pea for a cleared
level with 4 or 5 stars (or a perfect one) and for a good game, a sad sprout
for a level cleared with 1 or 2 stars, and a crying one for a lost level or
a poor game (`mascotFor` in `icons.js`, the tally's `mascot`).

A big tile is drawn as one character lying across its cells (standing up
when the tile is upright), as big as fits, with one of its faces picked
from the board's seed. Courgettes come in two: yellow (easy to tell from
the peas) and green (hard). Up to level 20 they are all yellow; from there
green ones take over, all green by level 60 (`hardFrom`, `hardBy` in
`icons.js`). The art follows the icon, so a project's existing carrot and
courgette tiles use it without any change. The player fetches the images
when it starts.

### Greed's levels

* Levels 1-10 are listed (3 sprouts rising to 5); after that sprouts are added
  very slowly (about one every 10 levels, never more than 10% of the plate),
  since the diagonal and cross plates and the big tiles make it harder
  anyway. Boards grow by a column and a row every
  3 levels up to 16 × 22, a cell bigger or smaller each way from level to
  level. So squares get smaller as the game goes on, but not every level.
* Every 4-6 levels a **diagonal** plate (turned 45°, and 80% of the size so
  it fits), and every 7-9 a **fat cross** (a quarter cut from each corner).
  When both fall on one level it is a diagonal cross. Sprout counts scale
  with the cells lost, so the plate stays as crowded.
* From level 21 the odd big pea and giant sprout (2 × 2), from 31 carrots
  (3 × 1, either way up) and from 40 courgettes (3 × 1). Each starts at 0 or
  1 a level (always one on its first level), with one more possible every 15
  levels.
* On a tall screen (a phone held upright) a wide board is turned to be taller
  than wide (`puzzle.portrait`).
* **Bonuses** (`puzzle.bonus`): taking the biggest rectangle there was scores
  10. Doing it 3 levels in a row scores 30 more, 6 in a row 60 more, and so
  on (`streakBonus` × the streak at every `streakEvery`).
* **Progression** (`puzzle.progression.perGame`): each game a player
  finishes (not stopped) starts one level later than the one before: level
  1, then 2, then 3... It's kept in the browser per game and player name,
  and the start screen has "Start from level 1 again".

* **Lives** (`puzzle.lives`): a level is lost by taking a sprout, running
  out of time or falling short of the target. Each loss costs a life (shown
  as hearts in the bar) and the level is played again on a new board (a new
  seed for each try). The game ends when the last life goes; the player
  keeps the score.
* **Bonus lives** (`puzzle.extraLife.every`, default 3; 0 = none): each
  level with 5 stars in a row earns that share of a life, shown in the bar as
  a heart filling up from the bottom, so 3 such levels in a row give a life
  back. A level with fewer stars, or a lost one, starts the count again
  ("Fewer than 5 stars: the run towards a bonus life starts again").
  The tally says "1 of 3 towards a bonus life" or "A bonus life!". Lives
  can go past the starting number; past 5 the bar shows "♥ ×6". Practice
  earns none.
* **Another go for 5 stars** (`canRetry`, `retryLevel` in run.js): a level
  cleared with fewer than 5 stars has "Try again for 5 stars ↻" beside
  "Next level". The same level is played on a new plate (a new try's seed).
  The first try's score comes off the total (`rec.retried`; milestones it
  reached are taken back), and the new try's score counts instead. Falling
  short costs a life, as on any level. The bonus streak and the run towards
  a bonus life both start again, so a 5-star retry can begin a new run but
  never carries on the one before. Retried tries are left out of the game's
  star rating and the levels-cleared count. Not in practice, and not after
  the last level.

**Saved projects keep their own settings**, so a Greed project made before
a change to the sample doesn't get it. The editor's Game panel says what
differs and has **Update to the latest Greed…** (`updateFromGreed` in
`samples.js`). It brings in the sample's rules text, time limit, kinds of
level (Greed's own replaced by the sample's settings, missing ones added,
others kept), new kinds one at a time and bonus lives. Tiles, levels, look,
scoring and high scores stay as they are.

Before each level a briefing card says the level, its plate, the target
(squares and % of the biggest rectangle), which try it is and the lives left;
"Ready ▶" starts it. The level's kind is shown here too (see the rule
variants above: its rules the first two times).
The target is marked on the board meter, which turns green once reached.

Each level starts with a countdown (default 3.0 s, with tenths) in a
semi-transparent circle, so the player can half see the board and plan. The
time limit (default 3 s) starts at "Go". After a cleared level the tally adds
up board %, time % and the points, and the best possible rectangle is shown
dashed for a moment.

**Stamps and stars** (`puzzle/rating.js`). Matching the solver's best (the
biggest rectangle, the best three, the solver's path...) stamps PERFECT!
across the board with confetti, and so does beating it (possible on
PEAthfinder and SlipPEAry, whose solvers are not exact: players are not
told about the solver); an
ExactliPEA level hit EXACT! and a DisaPEAr one ALL FOUND!. Each level gets a
grade out of 100: the share of the best taken (memory and exact levels,
which are all or nothing, 50 plus half the time left), 0 for a lost try. The
level tally shows it as 1 to 5 stars (50, 70, 85 and 95 for 2 to 5), and the
game's end shows the game's rating, the mean grade over every try, lost
ones included. The top scores tables show each run's stars.

## Test bench

* **Puzzle & levels:** game text, mechanic and its options, timing, how boards
  are seeded (new each game, fixed for everyone, or daily), tiles, the levels
  table, endless rules, the scoring formula (checked as you type), milestones
  and colours.
  * **Special levels & new tiles:** the special-level schedule, which tiles come
    in from which level, and whether wide boards turn upright on tall screens.
  * **Preview:** any level with any seed, the best rectangle and the par score
    ("Tall screen" shows it as a phone held upright would).
    "Play this board" opens a test run from that level with that seed (test
    runs are kept off the high scores).
  * **Difficulty curve:** each level solved on 40 boards: the mean and worst
    10% of the best possible share of the board, and par.
* **Playtests:**
  * Summary and a level-by-level funnel: played, cleared, lost to what, how
    the rectangle was fixed, board taken, % of the best possible, time left,
    reaction time and time used.
  * The test bench's high score tables.
  * **Replays:** each level's board rebuilt from its seed, with the
    player's rectangle, the big tiles they took, their pointer path and the
    best rectangle.
  * Share links that open `puzzle.html` (each link has its own high scores).

`node tools/puzzle_balance.mjs [project.json] --seeds 500` prints the same
difficulty curve from the command line.

## Data

```js
project.kind = 'puzzle'
project.puzzle = {
  mechanic: 'rectSweep',
  mechanicOptions: { lockOnShrink: true, shrinkTolerance: 0.5, onTimeout: 'fail', minCells: 1, pieceThreshold: 0.3 },
  tiles: [{ id: 'pea', name: 'Pea', role: 'target', icon: 'pea', color: '#6cc24a', size: 0.56 },
          { id: 'sprout', name: 'Brussels sprout', role: 'forbidden', icon: 'sprout', color: '#4e8c2e', size: 0.74 },
          { id: 'carrot', name: 'Carrot', role: 'target', icon: 'carrot', color: '#f0892a', size: 0.62, w: 3, h: 1, value: 9, turn: true }],
  fill: 'pea',
  timing: { countdownMs: 3000, timeLimitMs: 3000 },
  seeds: 'random',            // | 'fixed' | 'daily', with seed
  levels: [{ name, cols, rows, shape, mask, rotate, counts: { sprout: 4 /* or '6%' */ }, placement, vary: { size, hue, light }, timeLimitMs }],
  endless: { enabled, growEvery, colsStep, rowsStep, maxCols, maxRows, addCount, maxDensity,
             varySizeStep, maxVarySize, varyHueStep, maxVaryHue, timeStepMs, minTimeMs,
             surpriseEvery, surprises: ['small', 'wide', 'tall', 'shape'], jitter },
  specials: [{ id: 'diagonal', label: 'Diagonal', every: [4, 6], from: 1, set: { rotate: 45, shape: '', size: 0.8 } }],
  introduce: [{ tile: 'carrot', from: 31, min: 0, max: 1, growEvery: 15 }],
  portrait: true,             // turn wide boards upright on tall screens
  scoring: { formula: 'round(bestPct * timePct / 10)' },
  bonus: { best: 10, streakEvery: 3, streakBonus: 10 },
  progression: { perGame: 1 },
  target: { share: 2 / 3 },   // of the best rectangle; 0 = none
  lives: 3,                   // 1 = the first lost level ends the game
  variants: [{ id: 'spead', name: 'sPEAd', base: true },
             { id: 'strategpea', name: 'StrategPEA', every: [4, 6], from: 3, rects: 3, timeLimitMs: 30000,
               target: { share: 0.6, shareTo: 0.9, rampTo: 40 } },
             { id: 'torpeado', name: 'TorPEAdo', every: [4, 7], from: 5, blasts: 1, timeLimitMs: 12000,
               target: { share: 0.85, shareTo: 0.95, rampTo: 40 } },
             { id: 'disapear', name: 'DisaPEAr', every: [5, 8], from: 7, mechanic: 'memoryTap',
               timeLimitMs: 10000, revealMs: 5000, find: { count: 3, addEvery: 6, max: 10 } },
             { id: 'peathfinder', name: 'PEAthfinder', every: [3, 5], from: 4, mechanic: 'pathDraw', size: 0.7,
               timeLimitMs: 25000, target: { share: 0.5, shareTo: 0.65, rampTo: 40 },
               introduce: [{ tile: 'courgette', from: 4, min: 1, max: 2, growEvery: 20 }] },
             { id: 'slippeary', name: 'SlipPEAry', every: [4, 6], from: 10, rects: 3, gravity: true,
               timeLimitMs: 30000, target: { share: 0.6, shareTo: 0.85, rampTo: 50 } },
             { id: 'exactlipea', name: 'ExactliPEA', every: [8, 12], from: 25, exact: { min: 0.3, max: 0.7 },
               options: { lockOnShrink: false }, timeLimitMs: 15000 },
             { id: 'carrotation', name: 'CarROTation', every: [5, 8], from: 30,
               values: { pea: 0, bigpea: 0, carrot: 1 }, counts: { carrot: 8 }, timeLimitMs: 10000,
               target: { share: 0.5, shareTo: 0.75, rampTo: 60 } }],
  highScores: { milestones: [500, 1000, 2500, 5000] },
  look: { background, board, cell, accent, ink },
}
```

Older puzzle projects get these switched off (no specials, new tiles, bonus,
progression, target, extra lives or variants; every tile 1 × 1).

Formula names (`selected`, `targets` and `best` count big tiles at their
value): `selected`, `cells`, `targets`, `forbidden`, `best`,
`gridPct`, `targetPct`, `bestPct`, `timePct`, `timeLeft`, `timeLimit` and
`level`, plus `round`, `floor`, `ceil`, `min`, `max` and `abs`.

**Sessions** (`kind: 'puzzle'`, ids `v_…`) hold `run`: the seed, total, play
time, milestone times and, for each level, the spec and seed (enough to draw
the board again, turned and upright as played), the rectangle, the big tiles
taken, how it ended, the best possible, the target, the rule variant (with
its rectangles and the solver's best ones, the tiles blown up and the
solver's, the targets found), its grade and stars, which try it was and
the lives left, the points, bonus and streak, the
reaction and drag times, and a sampled pointer path. The session
list returns runs without their paths.

**High scores:** a finished run's session carries `scores: [entry]`, and the
server records it (each run once) in `puzzlescores/<token>.json` for a share
link or `projects/<id>/puzzlescores.json` for the test bench. It keeps the
best 100 of each table. An entry may carry `stars` (1-5, the game's
rating). As with card games, scores are not checked against
the game.

* `GET /api/play/<token>/puzzle-scores` (no login)
* `GET /api/projects/<id>/puzzle-scores`

## Not yet

* Offline play for `puzzle.html` (the service worker covers the card player only).
* Placement rules beyond the five above, e.g. "no rectangle bigger than N".
* More mechanics (paths, flood fills, swaps) on the same board and widgets.
* Daily-challenge tables.
