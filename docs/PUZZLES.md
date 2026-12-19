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
| Board | `puzzle/board.js` | A grid made from a level spec and a seed: shapes (`rect`, `corners`, `diamond`, `hole`, or a text mask), placement rules for special tiles (`random`, `spaced`, `even`, `edges`, `centre`), and per-icon size and colour variety. It also holds the exact solver `bestRect`. |
| Tiles and icons | `puzzle/icons.js` | Tile roles: **target** (score these), **forbidden** (selecting one loses) and **neutral**. Icons are SVG (`pea`, `sprout`, `dot`, `square`, `diamond`, `star`, `cross`, `emoji`), tinted per cell. |
| Levels | `puzzle/model.js` | A list of levels, then **endless** rules that keep making harder ones: bigger boards, more special tiles, more variety, and a "surprise" every N levels (a smaller board, a stretched one or another shape). `levelSpec(puzzle, n)` always gives the same spec for the same n. |
| Scoring | `puzzle/scoring.js` | A safe formula (the same `expr.js` language card games use). Default: `round(gridPct * timePct / 10)`, the share of the board taken times the share of the time left. |
| Run | `puzzle/run.js` | One sitting, level after level: pure state, so tests and tools can play whole games. |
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
* A forbidden tile anywhere in the rectangle ends the game at once. The
  player keeps the total from before that level.
* Running out of time loses by default. Set **When time runs out mid-drag** to
  "fixes the rectangle" if you'd rather score with no time left.
* Every point the device reports is checked (coalesced pointer events), so a
  fast flick can't skip over a sprout between frames.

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
  * **Preview:** any level with any seed, the best rectangle and the par score.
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
    player's rectangle, pointer path and the best rectangle.
  * Share links that open `puzzle.html` (each link has its own high scores).

`node tools/puzzle_balance.mjs [project.json] --seeds 500` prints the same
difficulty curve from the command line.

## Data

```js
project.kind = 'puzzle'
project.puzzle = {
  mechanic: 'rectSweep',
  mechanicOptions: { lockOnShrink: true, shrinkTolerance: 0.5, onTimeout: 'fail', minCells: 1 },
  tiles: [{ id: 'pea', name: 'Pea', role: 'target', icon: 'pea', color: '#6cc24a', size: 0.56 },
          { id: 'sprout', name: 'Brussels sprout', role: 'forbidden', icon: 'sprout', color: '#4e8c2e', size: 0.74 }],
  fill: 'pea',
  timing: { countdownMs: 3000, timeLimitMs: 3000 },
  seeds: 'random',            // | 'fixed' | 'daily', with seed
  levels: [{ name, cols, rows, shape, mask, counts: { sprout: 4 /* or '6%' */ }, placement, vary: { size, hue, light }, timeLimitMs }],
  endless: { enabled, growEvery, colsStep, rowsStep, maxCols, maxRows, addCount, maxDensity,
             varySizeStep, maxVarySize, varyHueStep, maxVaryHue, timeStepMs, minTimeMs, surpriseEvery },
  scoring: { formula: 'round(gridPct * timePct / 10)' },
  highScores: { milestones: [250, 500, 1000, 2000] },
  look: { background, board, cell, accent, ink },
}
```

Formula names: `selected`, `cells`, `targets`, `forbidden`, `best`,
`gridPct`, `targetPct`, `bestPct`, `timePct`, `timeLeft`, `timeLimit` and
`level`, plus `round`, `floor`, `ceil`, `min`, `max` and `abs`.

**Sessions** (`kind: 'puzzle'`, ids `v_…`) hold `run`: the seed, total, play
time, milestone times and, for each level, the spec and seed (enough to draw
the board again), the rectangle, how it ended, the best possible, the
points, the reaction and drag times, and a sampled pointer path. The session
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
