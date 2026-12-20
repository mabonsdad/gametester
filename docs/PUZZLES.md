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
| Mechanic | `static/js/puzzle/mechanics/` | The core interaction: a pure state machine (`down`, `move`, `up`, `timeout`) in cell units, with no DOM. It declares its own options, and the editor builds its form from them. Greed uses `rectSweep`. |
| Board | `puzzle/board.js` | A grid made from a level spec and a seed: shapes (`rect`, `corners`, `diamond`, `cross`, `hole`, or a text mask), placement rules for special tiles (`random`, `spaced`, `even`, `edges`, `centre`), big tiles (pieces covering several cells), per-icon size and colour variety, and a turn (`rotate`, e.g. 45 for a diagonal board). It also holds the solver `bestRect`. |
| Tiles and icons | `puzzle/icons.js` | Tile roles: **target** (score these), **forbidden** (selecting one loses) and **neutral**. A tile can cover `w` × `h` cells (a big tile), score a `value`, and `turn` (be placed on its side). Icons are SVG (`pea`, `sprout`, `carrot`, `courgette`, `dot`, `square`, `diamond`, `star`, `cross`, `emoji`), tinted per cell. |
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

### Rule variants (sPEAd and StrategPEA)

Several puzzle types can share the same boards (`puzzle.variants`). The
**base** variant is every level's rules unless a scheduled one takes the
level: the first on its `from` level, then one every `every[0]`-`every[1]`
levels (the gaps picked at random, the same in every game, like specials).
A variant can set:

* `rects`: rectangles to make. Each is fixed as usual (on lift, or at its
  biggest when it shrinks) and the next press starts another; squares
  inside more than one count once. The level ends when the last one is
  fixed. A sprout in any of them loses at once, and so does time running
  out before the last is fixed.
* `timeLimitMs`: its own time limit (on any level).
* `target: { share, shareTo, rampTo }`: its own target, a share of the most
  `rects` rectangles could take together, rising from `share` on its first
  level to `shareTo` by level `rampTo`. Without one, the puzzle's target.

Greed has **sPEAd** (the base: one rectangle in 3 s) and **StrategPEA**: on
level 3, then every 3-5 levels, 3 rectangles in 30 s. Its target rises from
60% of the best three (two good rectangles will do) to 90% by level 40. On a
typical board the best two take about three quarters of what the best three
do, so by then it needs the two biggest and most of the third.

The briefing names the level's variant and its rules, and the tag over the
board counts the rectangles ("StrategPEA · rectangle 2 of 3"). The editor's
"Rule variants" panel lists them (and adds StrategPEA to an older Greed
project); `puzzle.html#p=<id>&variant=strategpea` plays every level as
StrategPEA (a test run).

**The solver for several rectangles** (`bestRects` in `board.js`) lists the
maximal rectangles (ones that can't grow a row or column either way without
taking something forbidden; any best choice can be grown into them), each
as a bit set of what it takes (a piece of value v is v bits), and searches
for the best union, dropping a branch as soon as it can't beat the best so
far. It works in whole cells, so it is what is surely possible (a player
stopping part way into a big tile may do better). A brute-force check on
small boards matched it; on 16 × 21 it takes about a millisecond.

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

Before each level a briefing card says the level, its plate, the target
(squares and % of the biggest rectangle), which try it is and the lives left;
"Ready ▶" starts it. Later level rule variants will be announced here too.
The target is marked on the board meter, which turns green once reached.

Each level starts with a countdown (default 3.0 s, with tenths) in a
semi-transparent circle, so the player can half see the board and plan. The
time limit (default 3 s) starts at "Go". After a cleared level the tally adds
up board %, time % and the points, and the best possible rectangle is shown
dashed for a moment.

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
             { id: 'strategpea', name: 'StrategPEA', every: [3, 5], from: 3, rects: 3, timeLimitMs: 30000,
               target: { share: 0.6, shareTo: 0.9, rampTo: 40 } }],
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
its rectangles and the solver's best ones), which try it was and
the lives left, the points, bonus and streak, the
reaction and drag times, and a sampled pointer path. The session
list returns runs without their paths.

**High scores:** a finished run's session carries `scores: [entry]`, and the
server records it (each run once) in `puzzlescores/<token>.json` for a share
link or `projects/<id>/puzzlescores.json` for the test bench. It keeps the
best 100 of each table. As with card games, scores are not checked against
the game.

* `GET /api/play/<token>/puzzle-scores` (no login)
* `GET /api/projects/<id>/puzzle-scores`

## Not yet

* Offline play for `puzzle.html` (the service worker covers the card player only).
* Placement rules beyond the five above, e.g. "no rectangle bigger than N".
* More mechanics (paths, flood fills, swaps) on the same board and widgets.
* Daily-challenge tables.
