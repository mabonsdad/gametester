// Puzzle games: seeded boards, the solver, the rectangle-sweep mechanic,
// scoring, runs, levels, high score tables, analysis and widget helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createBoard, bestRect, bestRects, bestBlast, blasted, cellsIn, countFor, PLACEMENTS, SHAPES, boardTotals, coverage, rectValues, exactTarget, bestPath, pathEnds, pathValue, slipped, bestSlip, EMPTY, refillTile } = await import('../../static/js/puzzle/board.js');
const { levelGrade, starsFor, gameRating, stampOf } = await import('../../static/js/puzzle/rating.js');
const { pathDraw } = await import('../../static/js/puzzle/mechanics/pathdraw.js');
const { rectSweep } = await import('../../static/js/puzzle/mechanics/rectsweep.js');
const { mechanicOptions } = await import('../../static/js/puzzle/mechanics/index.js');
const { normalizePuzzle, normalizePuzzleProject, levelSpec, gameSeed, levelSeed, isPuzzle, blankPuzzleProject, uprightSpec, introduced, variantOf, targetShare, timeLimitOf, findCount, scheduledVariant, firstLevelOf, variantPuzzle, normalizeVariant } = await import('../../static/js/puzzle/model.js');
const { greedProject: greedSample, updateFromGreed, isGreed } = await import('../../static/js/puzzle/samples.js');
// (Most tests here play each kind of level on its own first level; the test
// of new kinds coming in one at a time uses greedSample() as it is.)
const greedProject = () => { const g = greedSample(); g.puzzle.newKinds = { after: 0 }; return g; };
const { levelPoints, scoreVars, checkFormula } = await import('../../static/js/puzzle/scoring.js');
const { createRun, prepareLevel, startRound, finishLevel, levelsCleared, bestMarks, variantSpec, canRetry, retryLevel } = await import('../../static/js/puzzle/run.js');
const { runEntry, keepScores, scoreTables, placings } = await import('../../static/js/puzzle/scores.js');
const { analyseLevel, analyseLevels, playtestInsights } = await import('../../static/js/puzzle/analysis.js');
const { makeRng, seedFrom } = await import('../../static/js/puzzle/rng.js');
const { fmtSeconds, fmtDuration, countAt } = await import('../../static/js/widgets/loop.js');
const { normalizeProject, werewolfProject } = await import('../../static/js/model.js');

// A board drawn as text: '.' pea, 'S' sprout, ' ' hole.
const P = normalizePuzzle({
  tiles: [{ id: 'pea', role: 'target', icon: 'pea' }, { id: 'sprout', role: 'forbidden', icon: 'sprout' }],
  fill: 'pea',
});
function boardOf(rows) {
  const board = { cols: rows[0].length, rows: rows.length, cells: [], counts: {}, live: 0, seed: 0 };
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    const tile = ch === '.' ? 'pea' : ch === 'S' ? 'sprout' : null;
    board.cells.push({ i: y * board.cols + x, x, y, tile, scale: 1, hue: 0, light: 0 });
    if (tile) { board.live++; board.counts[tile] = (board.counts[tile] || 0) + 1; }
  }));
  return board;
}
const round = (board, opts = {}) => rectSweep.start(board, P, { ...mechanicOptions({ mechanic: 'rectSweep' }), ...opts });

// ---------------------------------------------------------------- boards
test('the same seed makes the same board; another seed another board', () => {
  const spec = { cols: 10, rows: 12, counts: { sprout: 6 }, placement: 'random', shape: 'rect', vary: { size: 0.2, hue: 10 } };
  const a = createBoard(P, spec, 99);
  const b = createBoard(P, spec, 99);
  const c = createBoard(P, spec, 100);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.cells.map((x) => x.tile), c.cells.map((x) => x.tile));
  assert.equal(a.counts.sprout, 6);
  assert.equal(a.counts.pea, 114);
  assert.equal(a.live, 120);
  assert.ok(a.cells.some((x) => x.scale !== 1), 'size variety applied');
});

test('counts can be a share of the board; shapes and masks make holes', () => {
  assert.equal(countFor('10%', 120), 12);
  assert.equal(countFor(500, 120), 120);
  const d = createBoard(P, { cols: 9, rows: 9, shape: 'diamond', counts: { sprout: '10%' } }, 1);
  assert.ok(d.live < 81 && d.live > 30);
  assert.equal(d.counts.sprout, Math.round(d.live * 0.1));
  assert.ok(d.cells.filter((c) => !c.tile).length === 81 - d.live);
  const m = createBoard(P, { cols: 4, rows: 2, mask: ['##..', '####'], counts: { sprout: 1 } }, 1);
  assert.equal(m.live, 6);
  assert.equal(m.cells[2].tile, null);
});

test('spaced placement keeps forbidden tiles apart when there is room', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = createBoard(P, { cols: 12, rows: 10, counts: { sprout: 10 }, placement: 'spaced' }, seed);
    const sp = b.cells.filter((c) => c.tile === 'sprout');
    assert.equal(sp.length, 10);
    for (const a of sp) for (const c of sp) if (a !== c) assert.ok(Math.max(Math.abs(a.x - c.x), Math.abs(a.y - c.y)) > 1, `seed ${seed}: touching`);
  }
  for (const k of Object.keys(PLACEMENTS)) {
    const b = createBoard(P, { cols: 8, rows: 12, counts: { sprout: 7 }, placement: k }, 5);
    assert.equal(b.counts.sprout, 7, k);
  }
});

test('bestRect finds the biggest rectangle without a forbidden tile (checked by brute force)', () => {
  const rng = makeRng(7);
  for (let k = 0; k < 40; k++) {
    const cols = 3 + rng.int(6);
    const rows = 3 + rng.int(6);
    const b = createBoard(P, { cols, rows, counts: { sprout: rng.int(8) } }, seedFrom('bf', k));
    let best = 0;
    for (let y0 = 0; y0 < rows; y0++) for (let y1 = y0; y1 < rows; y1++) for (let x0 = 0; x0 < cols; x0++) for (let x1 = x0; x1 < cols; x1++) {
      const cs = cellsIn(b, { x0, y0, x1, y1 });
      if (!cs.some((c) => c.tile === 'sprout')) best = Math.max(best, cs.filter((c) => c.tile === 'pea').length);
    }
    const r = bestRect(b, P);
    assert.equal(r.count, best);
    if (r.count) assert.ok(!cellsIn(b, r).some((c) => c.tile === 'sprout'));
  }
});

// ---------------------------------------------------------------- the mechanic
const B = boardOf([
  '......',
  '......',
  '....S.',
  '......',
  '......',
]);

test('a drag grows the rectangle into every cell it reaches; lifting fixes it', () => {
  const r = round(B);
  assert.equal(r.down({ x: 0.5, y: 0.5 }), true);
  assert.equal(r.selected, 1);
  r.move({ x: 2.1, y: 1.2 }); // reaches just into column 2, row 1
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 2, y1: 1 });
  assert.equal(r.selected, 6);
  r.up();
  assert.equal(r.phase, 'locked');
  assert.equal(r.reason, 'lift');
  assert.equal(r.selected, 6);
});

test('it works in any direction from the press', () => {
  const r = round(B);
  r.down({ x: 3.5, y: 4.5 });
  r.move({ x: 1.4, y: 3.2 });
  assert.deepEqual(r.rect, { x0: 1, y0: 3, x1: 3, y1: 4 });
  r.up();
  assert.equal(r.selected, 6);
});

test('pulling back more than the allowance past a cell edge fixes the rectangle as it was', () => {
  const r = round(B, { shrinkTolerance: 0.5 });
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 3.9, y: 1.5 }); // 4 x 2, deep into column 3
  r.move({ x: 3.05, y: 1.5 }); // still in column 3
  assert.equal(r.phase, 'dragging');
  r.move({ x: 2.6, y: 1.5 }); // 0.4 back past the edge of column 3: held
  assert.equal(r.phase, 'dragging');
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 3, y1: 1 }, 'the rectangle keeps its size while held');
  r.move({ x: 3.5, y: 1.5 }); // back out again: fine
  r.move({ x: 2.4, y: 1.5 }); // 0.6 back past the edge: shrinks
  assert.equal(r.phase, 'locked');
  assert.equal(r.reason, 'shrink');
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 3, y1: 1 });
  assert.equal(r.selected, 8);
  // The other way (up and to the left of the press).
  const l = round(B, { shrinkTolerance: 0.25 });
  l.down({ x: 5.5, y: 4.5 });
  l.move({ x: 2.2, y: 3.5 });
  assert.deepEqual(l.rect, { x0: 2, y0: 3, x1: 5, y1: 4 });
  l.move({ x: 3.2, y: 3.5 }); // 0.2 past the right edge of column 2: held
  assert.equal(l.phase, 'dragging');
  l.move({ x: 3.3, y: 3.5 });
  assert.equal(l.reason, 'shrink');
});

test('a shrink on one axis is not rescued by growth on the other', () => {
  const r = round(B, { shrinkTolerance: 0 });
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 2.5, y: 0.5 });
  r.move({ x: 1.5, y: 3.5 }); // x shrinks while y grows: fixed at 3 x 1
  assert.equal(r.reason, 'shrink');
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 2, y1: 0 });
});

test('with shrink-fixing off the rectangle follows the finger back', () => {
  const r = round(B, { lockOnShrink: false });
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 3.5, y: 1.5 });
  r.move({ x: 1.5, y: 1.5 });
  assert.equal(r.phase, 'dragging');
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 1, y1: 1 });
});

test('a forbidden tile in the rectangle loses at once, even on the press', () => {
  const r = round(B);
  r.down({ x: 2.5, y: 1.5 });
  r.move({ x: 4.2, y: 2.9 });
  assert.equal(r.phase, 'failed');
  assert.equal(r.reason, 'forbidden');
  assert.deepEqual(r.hits.map((c) => c.i), [16]);
  r.move({ x: 0, y: 0 });
  assert.equal(r.phase, 'failed', 'nothing changes after the end');
  const r2 = round(B);
  assert.equal(r2.down({ x: 4.5, y: 2.5 }), true);
  assert.equal(r2.phase, 'failed');
});

test('timing out loses, or fixes the rectangle with onTimeout: lock; empty selections lose', () => {
  const r = round(B);
  r.timeout();
  assert.equal(r.phase, 'failed');
  assert.equal(r.reason, 'timeout');
  const r2 = round(B, { onTimeout: 'lock' });
  r2.down({ x: 0.5, y: 0.5 }); r2.move({ x: 1.5, y: 0.5 }); r2.timeout();
  assert.equal(r2.phase, 'locked');
  assert.equal(r2.reason, 'timeout');
  const r3 = round(B, { minCells: 3 });
  r3.down({ x: 0.5, y: 0.5 }); r3.up();
  assert.equal(r3.phase, 'failed');
  assert.equal(r3.reason, 'empty');
});

test('presses outside the board or on a hole do not start; moves are clamped to the board', () => {
  const holes = boardOf([' ..', '...']);
  const r = round(holes);
  assert.equal(r.down({ x: 0.5, y: 0.5 }), false);
  assert.equal(r.down({ x: -1, y: 0.5 }), false);
  assert.equal(r.down({ x: 2.5, y: 1.5 }), true);
  r.move({ x: -5, y: -5 });
  assert.deepEqual(r.rect, { x0: 0, y0: 0, x1: 2, y1: 1 });
  assert.equal(r.selected, 5, 'holes are not counted');
});

// ---------------------------------------------------------------- scoring and runs
test('level points: the default is % of the best x time % / 10; formulas can change it', () => {
  const vars = scoreVars({ board: B, puzzle: P, selected: 15, best: 20, timeLeftMs: 1500, timeLimitMs: 3000, level: 1 });
  assert.equal(vars.gridPct, 50);
  assert.equal(vars.timePct, 50);
  assert.equal(vars.bestPct, 75);
  assert.equal(levelPoints(P, vars).points, 375);
  assert.equal(levelPoints({ scoring: { formula: 'round(gridPct * timePct / 10)' } }, vars).points, 250);
  assert.equal(levelPoints({ scoring: { formula: 'selected * 10 + level' } }, vars).points, 151);
  assert.equal(scoreVars({ board: B, puzzle: P, selected: 25, best: 20, timeLeftMs: 0, timeLimitMs: 3000, level: 1 }).bestPct, 100, 'beating the solver counts as 100%');
  const bad = levelPoints({ scoring: { formula: 'nope * 2' } }, vars);
  assert.equal(bad.points, 375);
  assert.match(bad.error, /nope/);
  assert.equal(checkFormula('round(gridPct * timePct / 10)'), '');
  assert.match(checkFormula('gridPct *'), /end/);
  assert.match(checkFormula('foo + 1'), /foo/);
});

// Play a level perfectly (the best rectangle) in usedMs.
// Press on a rectangle's corner and drag to the far edge of the opposite one.
function dragRect(r, rect, [px, py] = [rect.x0, rect.y0]) {
  r.down({ x: px + 0.5, y: py + 0.5 });
  r.move({ x: px === rect.x0 ? rect.x1 + 0.98 : rect.x0 + 0.02, y: py === rect.y0 ? rect.y1 + 0.98 : rect.y0 + 0.02 });
  r.up();
}

// A path drawn through squares' centres, pressing on the first.
function walk(r, board, route) {
  const at = (i) => ({ x: board.cells[i].x + 0.5, y: board.cells[i].y + 0.5 });
  r.down(at(route[0]));
  for (const i of route.slice(1)) r.move(at(i));
  r.up();
}

// The solver's best (one rectangle, a StrategPEA level's several, a path...).
function playBest(project, run, usedMs = 1500) {
  const lv = prepareLevel(project, run);
  const r = startRound(project, lv);
  const b = lv.best;
  if (lv.kind === 'memory') {
    for (const c of lv.board.cells) if (c.tile === project.puzzle.fill) r.down({ x: c.x + 0.5, y: c.y + 0.5 });
  } else if (lv.kind === 'path') {
    walk(r, lv.board, b.route);
  } else if (lv.kind === 'exact') {
    dragRect(r, b, b.press);
  } else if (b.rects) for (const x of b.rects) dragRect(r, x, x.press);
  else {
    // (TorPEAdo: blow up the solver's tile first.)
    if (b.blast != null) { const c = lv.board.cells[b.blast]; r.down({ x: c.x + 0.5, y: c.y + 0.5 }); r.up(); }
    // (From the solver's corner, as far into the last column and row as it says.)
    const p = b.press || { x: b.x0, y: b.y0, dx: 1, dy: 1 };
    r.down({ x: p.x + 0.5, y: p.y + 0.5 });
    const [dx, dy] = [p.dx ?? 1, p.dy ?? 1];
    r.move({ x: p.x === b.x0 ? b.x1 + dx - 0.001 : b.x0 + 1 - dx + 0.001, y: p.y === b.y0 ? b.y1 + dy - 0.001 : b.y0 + 1 - dy + 0.001 });
    r.up();
  }
  return finishLevel(project, run, lv, r, { usedMs, reactionMs: 300 });
}

test('a run: cleared levels add up; losing a level ends it with the total from before', () => {
  // (One life, as puzzles without lives play.)
  const g = greedProject();
  g.puzzle.lives = 1;
  const run = createRun(g, { seed: 5, name: 'Ann' });
  const a = playBest(g, run);
  assert.equal(a.passed, true);
  assert.equal(a.efficiency, 100);
  assert.equal(run.level, 2);
  assert.equal(a.bonus.best, 10, 'the biggest rectangle scores a bonus');
  assert.equal(run.total, a.points + a.bonus.total);
  const lv = prepareLevel(g, run);
  const r = startRound(g, lv);
  const sprout = lv.board.cells.find((c) => c.tile === 'sprout');
  r.down({ x: sprout.x + 0.5, y: sprout.y + 0.5 });
  const rec = finishLevel(g, run, lv, r, { usedMs: 400 });
  assert.equal(rec.passed, false);
  assert.equal(rec.points, 0);
  assert.equal(run.status, 'over');
  assert.equal(run.end, 'forbidden');
  assert.equal(run.total, a.points + a.bonus.total);
  assert.equal(levelsCleared(run), 1);
  assert.equal(run.playMs, 1900);
  assert.ok(rec.spec && rec.seed, 'enough to draw the board again');
  assert.deepEqual(createBoard(g.puzzle, rec.spec, rec.seed).cells.map((c) => c.tile), lv.board.cells.map((c) => c.tile));
});

test('milestones record the play time when the total first reaches them', () => {
  const g = greedProject();
  g.puzzle.highScores.milestones = [100, 400, 999999];
  const run = createRun(g, { seed: 11 });
  while (run.total < 400 && run.status === 'playing') playBest(g, run, 1000);
  assert.ok(run.reach[100] <= run.reach[400]);
  assert.equal(run.reach[400], run.playMs);
  assert.equal(run.reach[999999], undefined);
});

test('a run without endless levels is complete after the last level', () => {
  const g = greedProject();
  g.puzzle.levels = g.puzzle.levels.slice(0, 2);
  g.puzzle.endless.enabled = false;
  const run = createRun(g, { seed: 3 });
  playBest(g, run);
  playBest(g, run);
  assert.equal(run.status, 'complete');
  assert.equal(prepareLevel(g, run), null);
});

// ---------------------------------------------------------------- levels and the model
test('Greed starts between 8 x 12 and 12 x 10, with sprouts, and grows after the list', () => {
  const g = greedProject();
  assert.equal(isPuzzle(g), true);
  const listed = g.puzzle.levels;
  assert.equal(listed.length, 10);
  for (const l of listed) {
    assert.ok(l.cols >= 8 && l.cols <= 12 && l.rows >= 8 && l.rows <= 12, `${l.cols}x${l.rows}`);
    assert.ok(l.counts.sprout > 0);
  }
  const spec = levelSpec(g.puzzle, 20);
  assert.equal(spec.generated, true);
  assert.deepEqual(levelSpec(g.puzzle, 20), spec, 'the same every time');
  assert.ok(spec.cols * spec.rows > 120);
  assert.ok(spec.counts.sprout <= Math.floor(g.puzzle.endless.maxDensity * spec.cols * spec.rows));
  assert.ok(spec.vary.size > 0.25 && spec.vary.size <= g.puzzle.endless.maxVarySize);
  const far = levelSpec(g.puzzle, 400);
  assert.ok(far.cols <= g.puzzle.endless.maxCols && far.rows <= g.puzzle.endless.maxRows);
  g.puzzle.endless.enabled = false;
  assert.equal(levelSpec(g.puzzle, 11), null);
});

test('puzzle projects keep every card-project field; card projects are untouched', () => {
  const p = blankPuzzleProject('X');
  assert.equal(p.kind, 'puzzle');
  assert.ok(Array.isArray(p.cards) && p.rules && p.zones, 'storage, sessions and share links see a normal project');
  const back = normalizePuzzleProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(back.puzzle, p.puzzle);
  const w = normalizeProject(werewolfProject());
  assert.equal(w.kind, undefined);
  assert.equal(isPuzzle(w), false);
  // Bad or missing values are filled in.
  const n = normalizePuzzle({ tiles: [{ id: 'a', role: 'weird' }], fill: 'zzz', levels: [{ cols: 'x', counts: { a: 3 } }], mechanic: 'nope' });
  assert.equal(n.tiles[0].role, 'neutral');
  assert.equal(n.fill, 'a');
  assert.equal(n.mechanic, 'rectSweep');
  assert.equal(n.levels[0].cols, 8);
  assert.equal(n.mechanicOptions.shrinkTolerance, 0.5);
});

test('seeds: random each game, fixed for everyone, or daily', () => {
  const pz = normalizePuzzle({ seeds: 'fixed', seed: 4 });
  assert.equal(gameSeed(pz), gameSeed(pz));
  const day = normalizePuzzle({ seeds: 'daily', seed: 4 });
  const t0 = Date.UTC(2026, 11, 19, 9);
  assert.equal(gameSeed(day, { now: t0 }), gameSeed(day, { now: t0 + 3600e3 }));
  assert.notEqual(gameSeed(day, { now: t0 }), gameSeed(day, { now: t0 + 86400e3 }));
  assert.notEqual(levelSeed(1, 1), levelSeed(1, 2));
});

// ---------------------------------------------------------------- high scores
test('high score tables: top score, highest level and quickest to each milestone', () => {
  const e = (id, score, level, reach = {}, when = 1) => ({ id, name: id, score, level, ms: 1, reach, end: 'forbidden', when });
  const list = keepScores([], [e('a', 900, 5, { 250: 4000, 500: 9000 }), e('b', 700, 7, { 250: 2500, 500: 7000 }), e('c', 300, 2, { 250: 1200 })]);
  const T = scoreTables(list, [250, 500]);
  assert.deepEqual(T.score.map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(T.level.map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(T.fastest[0].rows.map((x) => x.id), ['c', 'b', 'a']);
  assert.deepEqual(T.fastest[1].rows.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(placings(list, 'c', [250, 500]), { score: 3, level: 3, fastest: { 250: 1, 500: null } });
  // Trimming keeps what each table needs: a low score that was quickest stays.
  const many = Array.from({ length: 30 }, (_, i) => e(`x${i}`, 1000 + i, 1));
  const kept = keepScores([...many, e('quick', 1, 1, { 250: 10 })], [], 10);
  assert.ok(kept.some((x) => x.id === 'quick'));
  assert.ok(kept.length <= 21);
  assert.equal(keepScores(list, [e('a', 1, 1)]).find((x) => x.id === 'a').score, 900, 'each run once');
  const g = greedProject();
  const run = createRun(g, { seed: 1, name: 'A very long name that goes on' });
  playBest(g, run);
  const entry = runEntry(run, { sid: 'v_1', when: 5 });
  assert.equal(entry.name.length, 24);
  assert.equal(entry.level, 1);
  assert.equal(entry.score, run.total);
});

// ---------------------------------------------------------------- analysis
test('level analysis gives a falling difficulty curve for Greed', () => {
  const g = greedProject();
  const a = analyseLevels(g.puzzle, { seeds: 20, to: 12 });
  assert.equal(a.length, 12);
  // (Played as sPEAd: other kinds of level take more than one rectangle.)
  const plain = analyseLevels(g.puzzle, { seeds: 20, to: 12, variant: 'spead' });
  assert.ok(plain[0].bestPct.mean > plain[9].bestPct.mean, 'later levels leave less to take');
  assert.ok(a.every((x) => x.bestPct.min <= x.bestPct.mean && x.par >= 0));
  assert.deepEqual(analyseLevel(g.puzzle, 3, { seeds: 5 }), analyseLevel(g.puzzle, 3, { seeds: 5 }), 'reproducible');
});

test('playtest insights: a funnel of levels played, cleared and lost', () => {
  const g = greedProject();
  g.puzzle.lives = 1;
  g.puzzle.extraLife = { every: 0 };
  const runs = [];
  for (let k = 0; k < 3; k++) {
    const run = createRun(g, { seed: k + 1, name: `P${k}` });
    for (let i = 0; i <= k; i++) playBest(g, run);
    const lv = prepareLevel(g, run);
    const r = startRound(g, lv);
    r.timeout();
    finishLevel(g, run, lv, r, { usedMs: 3000 });
    runs.push({ run });
  }
  runs.push({ run: { ...createRun(g, { seed: 9, test: true }), levels: [{ n: 1, passed: false, reason: 'forbidden' }] } });
  const I = playtestInsights(runs);
  assert.equal(I.runs, 3);
  assert.deepEqual(I.levels.map((l) => [l.n, l.played, l.cleared]), [[1, 3, 3], [2, 3, 2], [3, 2, 1], [4, 1, 0]]);
  assert.deepEqual(I.levels[1].fails, { timeout: 1 });
  assert.equal(I.levels[0].efficiency, 100);
  assert.deepEqual(I.ends, { timeout: 3 });
  assert.equal(playtestInsights(runs, { includeTests: true }).runs, 4);
});

// ---------------------------------------------------------------- widgets
test('widget helpers: seconds with tenths, durations and counting up', () => {
  assert.equal(fmtSeconds(3000), '3.0');
  assert.equal(fmtSeconds(2351), '2.4');
  assert.equal(fmtSeconds(1), '0.1', 'rounds up: 0.0 only when time is up');
  assert.equal(fmtSeconds(0), '0.0');
  assert.equal(fmtSeconds(-50), '0.0');
  assert.equal(fmtDuration(12345), '12.3 s');
  assert.equal(fmtDuration(83450), '1:23.5');
  assert.equal(countAt(0, 100, 0, 500), 0);
  assert.equal(countAt(0, 100, 500, 500), 100);
  const mid = countAt(0, 100, 250, 500);
  assert.ok(mid > 50 && mid < 100, 'eases out');
});

// ---------------------------------------------------------------- big tiles, special levels, bonuses
// Tiles of several cells: a 1 x 2 bean (worth 5), a 2 x 2 big pea (worth 8)
// and a 2 x 2 rock (forbidden).
const PB = normalizePuzzle({
  tiles: [
    { id: 'pea', role: 'target', icon: 'pea' }, { id: 'sprout', role: 'forbidden', icon: 'sprout' },
    { id: 'bean', role: 'target', icon: 'dot', w: 1, h: 2, value: 5 },
    { id: 'bigpea', role: 'target', icon: 'pea', w: 2, h: 2, value: 8 },
    { id: 'rock', role: 'forbidden', icon: 'cross', w: 2, h: 2 },
  ],
  fill: 'pea',
});
function withPieces(rows, pieces) {
  const board = boardOf(rows);
  board.pieces = [];
  for (const [tile, x, y, w, h] of pieces) {
    const d = PB.tiles.find((t) => t.id === tile);
    const p = { i: board.pieces.length, tile, x, y, w, h, value: d.value ?? w * h, cells: [], scale: 1, hue: 0, light: 0 };
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      const c = board.cells[yy * board.cols + xx];
      c.tile = tile; c.piece = p.i; p.cells.push(c.i);
    }
    board.pieces.push(p);
  }
  return board;
}
const roundB = (board, opts = {}) => rectSweep.start(board, PB, { ...mechanicOptions({ mechanic: 'rectSweep' }), ...opts });

test('a big tile is taken whole, for its value, once the drag covers more than 30% of it', () => {
  const board = withPieces(['......', '......', '......'], [['bigpea', 3, 0, 2, 2]]);
  const r = roundB(board);
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 3.5, y: 0.5 }); // half a column into it, one row: 12.5%
  assert.deepEqual(r.taken, []);
  assert.deepEqual(r.touched, [0]);
  assert.equal(r.selected, 3);
  r.move({ x: 3.5, y: 1.5 }); // 0.5 x 1.5 of 2 x 2: 18.75%
  assert.deepEqual(r.taken, []);
  r.move({ x: 4.3, y: 1.5 }); // 1.3 x 1.5: 48.75%
  assert.deepEqual(r.taken, [0]);
  assert.equal(r.selected, 6 + 8, 'six peas and the big pea');
  r.up();
  assert.equal(r.phase, 'locked');
  assert.equal(r.selected, 14);
  assert.equal(boardTotals(board, PB).targets, 14 + 8, 'the board: 14 peas and a big pea worth 8');
  assert.equal(coverage(board.pieces[0], { x0: 3, y0: 0, x1: 4, y1: 1 }), 0.25);
});

test('a forbidden big tile only loses once more than 30% of it is taken', () => {
  const board = withPieces(['......', '......'], [['rock', 3, 0, 2, 2]]);
  const r = roundB(board);
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 3.5, y: 1.9 }); // 0.5 x 1.9 of 2 x 2: 23.75%
  assert.equal(r.phase, 'dragging');
  assert.equal(r.selected, 6);
  r.move({ x: 4.2, y: 1.9 });
  assert.equal(r.phase, 'failed');
  assert.equal(r.reason, 'forbidden');
  assert.equal(r.hits.length, 4, 'all of the rock is shown');
  // Stopping short keeps the peas.
  const r2 = roundB(board);
  r2.down({ x: 0.5, y: 0.5 });
  r2.move({ x: 3.4, y: 1.9 });
  r2.up();
  assert.equal(r2.phase, 'locked');
  assert.equal(r2.selected, 6);
});

test('the solver counts big tiles, and stops part way into the last column when it pays', () => {
  // Column 3: a bean (worth 5) above the left half of a rock. Going 30-60%
  // into column 3 takes the bean but not the rock...
  const board = withPieces(['....', '....', '....', '....'], [['bean', 3, 0, 1, 2], ['rock', 2, 2, 2, 2]]);
  const r = roundB(board);
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 1.5, y: 3.9 });
  r.move({ x: 3.5, y: 3.9 }); // rock: 1.5 x 1.9 of 2 x 2 = 71%
  assert.equal(r.phase, 'failed');
  // The best: the top two rows with the bean, and a little way into row 2
  // (under 60% of the way, so under 30% of the rock) for two more peas.
  assert.equal(bestRect(board, PB).count, 6 + 5 + 2);
  // Here the rock pokes into the last column and row only a little: stopping
  // 5% into each takes four more peas and the bean, not the rock.
  const board2 = withPieces(['.....', '.....', '.....', '.....'], [['bean', 3, 0, 1, 2], ['rock', 3, 2, 2, 2]]);
  const b = bestRect(board2, PB);
  assert.equal(b.count, 12 + 2 + 5);
  assert.deepEqual([b.x0, b.y0, b.x1, b.y1], [0, 0, 4, 3]);
  const r2 = roundB(board2);
  r2.down({ x: 0.5, y: 0.5 });
  r2.move({ x: 4.05, y: 3.05 });
  r2.up();
  assert.equal(r2.phase, 'locked');
  assert.equal(r2.selected, 19);
  // Going 30-60% into column 3 takes the bean and not the rock.
  const r3 = roundB(board2);
  r3.down({ x: 0.5, y: 0.5 });
  r3.move({ x: 3.5, y: 3.9 });
  r3.up();
  assert.equal(r3.phase, 'locked');
  assert.equal(r3.selected, 17);
  // A big pea counts its value in the best rectangle.
  const board3 = withPieces(['S...', '....', 'S...'], [['bigpea', 2, 0, 2, 2]]);
  assert.equal(bestRect(board3, PB).count, 1 + 4 + 8, 'rows 0-1 of columns 1-3, or columns 1-3 all the way down');
});

test('boards place big tiles where they fit, the same for the same seed', () => {
  const spec = { cols: 12, rows: 12, counts: { sprout: 8, bean: 2, bigpea: 2, rock: 1 }, placement: 'random', shape: 'cross', vary: { size: 0.2 } };
  const a = createBoard(PB, spec, 7);
  assert.deepEqual(createBoard(PB, spec, 7), a);
  assert.equal(a.pieces.length, 5);
  assert.deepEqual(a.counts.bean, 2);
  assert.deepEqual(a.counts.rock, 1);
  for (const p of a.pieces) {
    assert.equal(p.cells.length, p.w * p.h);
    for (const i of p.cells) {
      assert.equal(a.cells[i].piece, p.i);
      assert.equal(a.cells[i].tile, p.tile);
    }
  }
  assert.equal(a.cells.filter((c) => c.tile === 'sprout').length, 8);
  assert.ok(a.cells.every((c) => c.tile !== 'sprout' || c.piece == null));
});

test('a fat cross cuts a quarter from each corner', () => {
  const live = SHAPES.cross.live(12, 8);
  assert.equal(live(0, 0), false);
  assert.equal(live(2, 1), false);
  assert.equal(live(3, 0), true);
  assert.equal(live(0, 2), true);
  assert.equal(live(6, 4), true);
  assert.equal(live(11, 7), false);
  // The solver never needs a press on a hole: one corner is always a cell.
  const board = createBoard(P, { cols: 12, rows: 12, shape: 'cross', counts: { sprout: 0 } }, 1);
  const b = bestRect(board, P);
  assert.ok([[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].some(([x, y]) => board.cells[y * 12 + x].tile));
});

test('Greed: a diagonal board every 4-6 levels and a fat cross every 7-9', () => {
  const g = greedProject().puzzle;
  const at = (id) => Array.from({ length: 120 }, (_, i) => i + 1).filter((n) => levelSpec(g, n).special.includes(id));
  for (const [id, lo, hi] of [['diagonal', 4, 6], ['cross', 7, 9]]) {
    const ns = at(id);
    assert.ok(ns[0] >= lo && ns[0] <= hi, `${id} first at ${ns[0]}`);
    for (let i = 1; i < ns.length; i++) assert.ok(ns[i] - ns[i - 1] >= lo && ns[i] - ns[i - 1] <= hi, `${id} gap ${ns[i] - ns[i - 1]}`);
  }
  const d = levelSpec(g, at('diagonal')[0]);
  assert.equal(d.rotate, 45);
  assert.match(d.name, /Diagonal/);
  const c = levelSpec(g, at('cross')[1]);
  assert.equal(c.shape, 'cross');
  assert.match(c.name, /Fat cross/);
  assert.deepEqual(levelSpec(g, 33), levelSpec(g, 33), 'the same for every game');
  // A turned board is drawn again the same from its spec.
  const board = createBoard(g, d, 5);
  assert.equal(board.rotate, 45);
});

test('Greed brings in big peas and giant sprouts after 20, carrots after 30, courgettes at 40', () => {
  const g = greedProject().puzzle;
  const count = (n, id) => levelSpec(g, n).counts[id] || 0;
  for (let n = 1; n <= 20; n++) assert.equal(count(n, 'bigpea') + count(n, 'bigsprout') + count(n, 'carrot') + count(n, 'courgette'), 0, `level ${n}`);
  assert.ok(count(21, 'bigpea') >= 1 && count(21, 'bigsprout') >= 1);
  for (let n = 21; n <= 30; n++) assert.equal(count(n, 'carrot'), 0);
  assert.ok(count(31, 'carrot') >= 1);
  for (let n = 31; n < 40; n++) assert.equal(count(n, 'courgette'), 0);
  assert.ok(count(40, 'courgette') >= 1);
  const tile = (id) => g.tiles.find((t) => t.id === id);
  assert.deepEqual([tile('bigpea').w, tile('bigpea').h, tile('bigpea').value], [2, 2, 8]);
  assert.deepEqual([tile('carrot').w, tile('carrot').h, tile('carrot').value, tile('carrot').role], [3, 1, 9, 'target']);
  assert.deepEqual([tile('courgette').w, tile('courgette').role], [3, 'forbidden']);
  assert.equal(tile('bigsprout').role, 'forbidden');
  // "The odd one": sometimes none, never many.
  const later = Array.from({ length: 20 }, (_, i) => count(41 + i, 'bigpea'));
  assert.ok(later.includes(0) && Math.max(...later) <= 3);
  assert.equal(introduced({ tile: 'x', from: 5, min: 0, max: 0, growEvery: 0 }, 5), 1, 'always one on its first level');
  // Boards of those levels hold the pieces, and the solver handles them.
  const spec = levelSpec(g, 41);
  const board = createBoard(g, spec, 3);
  assert.ok(board.pieces.length >= 2);
  assert.ok(bestRect(board, g).count > 0);
});

test('the biggest rectangle scores a bonus; 3 in a row 30 more, 6 in a row 60 more', () => {
  const g = greedProject();
  const run = createRun(g, { seed: 21 });
  const recs = [];
  for (let i = 0; i < 6; i++) recs.push(playBest(g, run, 1000));
  assert.deepEqual(recs.map((r) => r.streak), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(recs.map((r) => r.bonus.total), [10, 10, 40, 10, 10, 70]);
  assert.equal(run.total, recs.reduce((t, r) => t + r.points + r.bonus.total, 0));
  // Missing the best breaks the streak (and gets no bonus).
  g.puzzle.target.share = 0;
  for (const v of g.puzzle.variants) v.target = null;
  run.variant = 'spead';
  const lv = prepareLevel(g, run);
  const r = startRound(g, lv);
  const c = lv.board.cells.find((x) => x.tile === 'pea');
  // (Level 7 is a StrategPEA one: three one-pea rectangles.)
  for (let k = 0; k < lv.rects; k++) { r.down({ x: c.x + 0.5, y: c.y + 0.5 }); r.up(); }
  const rec = finishLevel(g, run, lv, r, { usedMs: 500 });
  assert.equal(rec.passed, true);
  assert.equal(rec.bonus, undefined);
  assert.equal(run.streak, 0);
  // Projects without a bonus score none.
  const plain = normalizePuzzleProject({ name: 'x', kind: 'puzzle', puzzle: { ...g.puzzle, bonus: undefined } });
  const run2 = createRun(plain, { seed: 21 });
  assert.equal(playBest(plain, run2).bonus, undefined);
});

test('on a tall screen wide boards are turned upright', () => {
  const g = greedProject();
  const run = createRun(g, { seed: 1, startLevel: 5 });
  assert.equal(levelSpec(g.puzzle, 5).cols, 12);
  const lv = prepareLevel(g, run, 5, { upright: true });
  assert.deepEqual([lv.board.cols, lv.board.rows], [8, 12]);
  assert.deepEqual([prepareLevel(g, run, 5).board.cols, prepareLevel(g, run, 1, { upright: true }).board.cols], [12, 8], 'not on a wide screen; tall boards stay as they are');
  assert.deepEqual(uprightSpec({ cols: 3, rows: 2, mask: ['##.', '#..'] }).mask, ['##', '#.', '..']);
  g.puzzle.portrait = false;
  assert.equal(prepareLevel(g, run, 5, { upright: true }).board.cols, 12, 'unless the puzzle says not to');
});

test('old puzzle projects get the new settings switched off', () => {
  const pz = normalizePuzzle({ tiles: [{ id: 'a', role: 'target' }, { id: 'b', role: 'forbidden' }] });
  assert.deepEqual(pz.specials, []);
  assert.deepEqual(pz.introduce, []);
  assert.equal(pz.bonus.best, 0);
  assert.equal(pz.bonus.streakBonus, 0);
  assert.equal(pz.progression.perGame, 0);
  assert.deepEqual([pz.tiles[0].w, pz.tiles[0].h, pz.tiles[0].value, pz.tiles[0].turn], [1, 1, null, false]);
  assert.equal(levelSpec(pz, 1).rotate, 0);
  assert.equal(greedProject().puzzle.progression.perGame, 1);
});

test('the solver says how to make its best selection, and doing that scores it', () => {
  const g = greedProject().puzzle;
  for (const n of [3, 6, 8, 21, 31, 41, 46]) {
    for (let seed = 1; seed <= 6; seed++) {
      const board = createBoard(g, levelSpec(g, n), seed);
      const b = bestRect(board, g);
      const { x, y, dx, dy } = b.press;
      const r = rectSweep.start(board, g, g.mechanicOptions);
      assert.ok(r.down({ x: x + 0.5, y: y + 0.5 }), `level ${n} seed ${seed}: press on a cell`);
      const tx = x === b.x0 ? b.x1 + dx - 0.01 : b.x0 + 1 - dx + 0.01;
      const ty = y === b.y0 ? b.y1 + dy - 0.01 : b.y0 + 1 - dy + 0.01;
      r.move({ x: tx, y: ty });
      r.up();
      assert.equal(r.phase, 'locked', `level ${n} seed ${seed}`);
      assert.equal(r.selected, b.count, `level ${n} seed ${seed}`);
    }
  }
});

// ---------------------------------------------------------------- targets and lives
test('each level has a target of two thirds of the best; falling short loses the level', () => {
  const g = greedProject();
  const run = createRun(g, { seed: 8 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.target, Math.ceil((lv.best.count * 2) / 3));
  // A selection one short of the target: lost, as "short".
  const r = startRound(g, lv);
  const b = lv.best;
  const { x, y } = b.press;
  r.down({ x: x + 0.5, y: y + 0.5 });
  // Grow cell by cell along the best rectangle until just below the target.
  const cells = [];
  for (let yy = b.y0; yy <= b.y1; yy++) for (let xx = b.x0; xx <= b.x1; xx++) cells.push([xx, yy]);
  let last = null;
  for (const [cx, cy] of cells.sort((p, q) => Math.max(Math.abs(p[0] - x), Math.abs(p[1] - y)) - Math.max(Math.abs(q[0] - x), Math.abs(q[1] - y)))) {
    const probe = startRound(g, lv);
    probe.down({ x: x + 0.5, y: y + 0.5 });
    probe.move({ x: cx + 0.5, y: cy + 0.5 });
    if (probe.selected < lv.target && probe.phase === 'dragging') last = [cx, cy];
  }
  r.move({ x: last[0] + 0.5, y: last[1] + 0.5 });
  assert.ok(r.selected < lv.target);
  r.up();
  assert.equal(r.phase, 'failed');
  assert.equal(r.reason, 'short');
  const rec = finishLevel(g, run, lv, r, { usedMs: 900 });
  assert.equal(rec.passed, false);
  assert.equal(rec.target, lv.target);
  // No target when the puzzle sets none.
  g.puzzle.target.share = 0;
  assert.equal(prepareLevel(g, run).target, 0);
});

test('three lives: a lost level is played again on a new board, until the lives run out', () => {
  const g = greedProject();
  assert.equal(g.puzzle.lives, 3);
  const run = createRun(g, { seed: 4 });
  const first = playBest(g, run);
  const loseOnce = () => {
    const lv = prepareLevel(g, run);
    const r = startRound(g, lv);
    r.timeout();
    return [lv, finishLevel(g, run, lv, r, { usedMs: 3000 })];
  };
  const [lv1, rec1] = loseOnce();
  assert.equal(rec1.livesLeft, 2);
  assert.equal(run.status, 'playing');
  assert.equal(run.level, 2, 'the same level again');
  const [lv2, rec2] = loseOnce();
  assert.equal(lv2.attempt, 1);
  assert.notEqual(lv2.seed, lv1.seed, 'on a new board');
  assert.equal(rec2.livesLeft, 1);
  assert.equal(run.streak, 0, 'a lost level breaks the streak');
  // Clearing it on the third try carries on, with the lives left.
  const third = playBest(g, run);
  assert.equal(third.passed, true);
  assert.equal(third.attempt, 2);
  assert.equal(run.level, 3);
  assert.equal(run.lives, 1);
  const [, last] = loseOnce();
  assert.equal(last.livesLeft, 0);
  assert.equal(run.status, 'over');
  assert.equal(run.end, 'timeout');
  assert.equal(run.total, first.points + first.bonus.total + third.points + (third.bonus?.total || 0));
  // The board of a retry is drawn again from its record.
  assert.deepEqual(createBoard(g.puzzle, rec2.spec, rec2.seed).cells.map((c) => c.tile), lv2.board.cells.map((c) => c.tile));
});

// ---------------------------------------------------------------- rule variants
test('several rectangles: the best n together, each square once (checked against every choice)', () => {
  const b = boardOf([
    '..S...',
    '..S...',
    'SSSS..',
    '......',
    '...S..',
  ]);
  const r = bestRects(b, P, 3);
  // Every sprout-free rectangle, and the best union of up to 3 of them.
  const rects = [];
  for (let y0 = 0; y0 < b.rows; y0++) for (let y1 = y0; y1 < b.rows; y1++) for (let x0 = 0; x0 < b.cols; x0++) for (let x1 = x0; x1 < b.cols; x1++) {
    const cells = cellsIn(b, { x0, y0, x1, y1 });
    if (!cells.some((c) => c.tile === 'sprout')) rects.push(new Set(cells.map((c) => c.i)));
  }
  const best = (k) => {
    let top = 0;
    const go = (start, u, d) => {
      top = Math.max(top, u.size);
      if (d === k) return;
      for (let i = start; i < rects.length; i++) go(i + 1, new Set([...u, ...rects[i]]), d + 1);
    };
    go(0, new Set(), 0);
    return top;
  };
  assert.deepEqual(r.byCount, [best(1), best(2), best(3)]);
  assert.equal(r.count, best(3));
  assert.equal(r.rects.length, 3);
  // Big tiles too: Greed's boards, the solver's rectangles really take that much.
  const g = greedProject();
  for (const n of [41, 44]) {
    const spec = { ...levelSpec(g.puzzle, n), variant: 'strategpea' };
    const board = createBoard(g.puzzle, spec, 7 + n);
    const s = bestRects(board, g.puzzle, 3);
    const rd = rectSweep.start(board, g.puzzle, { ...g.puzzle.mechanicOptions, rects: 3 });
    for (const x of s.rects) dragRect(rd, x, x.press);
    assert.equal(rd.phase, 'locked', `level ${n}`);
    assert.equal(rd.selected, s.count, `level ${n}`);
  }
});

test('three rectangles: squares count once, a shrink keeps it and moves on, the third ends it', () => {
  const b = boardOf([
    '......',
    '......',
    '..S...',
    '......',
  ]);
  const r = round(b, { rects: 3 });
  dragRect(r, { x0: 0, y0: 0, x1: 2, y1: 1 }); // 6
  assert.equal(r.phase, 'ready');
  assert.equal(r.selected, 6);
  assert.equal(r.rects.length, 1);
  dragRect(r, { x0: 1, y0: 0, x1: 5, y1: 1 }); // 10, 4 of them already taken
  assert.equal(r.selected, 12, 'overlapping squares count once');
  // Pulled back: fixed at its biggest, and one more to make.
  r.down({ x: 3.5, y: 3.5 });
  r.move({ x: 0.2, y: 3.5 });
  assert.equal(r.selected, 16);
  r.move({ x: 2.5, y: 3.5 });
  assert.equal(r.phase, 'locked');
  assert.equal(r.reason, 'shrink');
  assert.equal(r.selected, 16);
  assert.equal(r.rects.length, 3);
  // A sprout in any rectangle loses at once; time running out before the third loses.
  const f = round(b, { rects: 3 });
  dragRect(f, { x0: 0, y0: 0, x1: 1, y1: 1 });
  f.down({ x: 0.5, y: 3.5 });
  f.move({ x: 3.5, y: 2.5 });
  assert.equal(f.phase, 'failed');
  assert.equal(f.reason, 'forbidden');
  const t = round(b, { rects: 3, onTimeout: 'lock' });
  dragRect(t, { x0: 0, y0: 0, x1: 5, y1: 1 });
  t.down({ x: 0.5, y: 3.5 });
  t.timeout();
  assert.equal(t.phase, 'failed');
  assert.equal(t.reason, 'timeout');
  // Short of the target together: lost.
  const s = round(b, { rects: 2, target: 13 });
  dragRect(s, { x0: 0, y0: 0, x1: 5, y1: 1 });
  dragRect(s, { x0: 0, y0: 0, x1: 0, y1: 0 });
  assert.equal(s.phase, 'failed');
  assert.equal(s.reason, 'short');
});

test('Greed: sPEAd levels, and StrategPEA from level 3 every 4-6 levels, with 28 s and a rising target', () => {
  const g = greedProject();
  const P2 = g.puzzle;
  const strat = [];
  for (let n = 1; n <= 60; n++) if (levelSpec(P2, n).variant === 'strategpea') strat.push(n);
  assert.equal(strat[0], 3);
  // (Another variant due on the same level can take it: then the gap is
  // longer, and with seven kinds that can happen twice running.)
  for (let i = 1; i < strat.length; i++) assert.ok(strat[i] - strat[i - 1] >= 4 && strat[i] - strat[i - 1] <= 16, String(strat));
  assert.equal(levelSpec(P2, 1).variant, 'spead');
  assert.equal(variantOf(P2, levelSpec(P2, 1)).name, 'sPEAd');
  assert.equal(timeLimitOf(P2, levelSpec(P2, 1)), 3500);
  assert.equal(timeLimitOf(P2, levelSpec(P2, 3)), 28000);
  assert.equal(targetShare(P2, levelSpec(P2, 1)), 2 / 3);
  assert.ok(Math.abs(targetShare(P2, levelSpec(P2, 3)) - 0.6) < 1e-9);
  const late = strat.find((n) => n >= 40);
  assert.ok(Math.abs(targetShare(P2, levelSpec(P2, late)) - 0.9) < 1e-9);
  const mid = strat.find((n) => n > 15 && n < 30);
  assert.ok(targetShare(P2, levelSpec(P2, mid)) > 0.6 && targetShare(P2, levelSpec(P2, mid)) < 0.9);
  // A run plays a StrategPEA level with three rectangles, against its target.
  const run = createRun(g, { seed: 3, startLevel: 3 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.rects, 3);
  assert.equal(lv.timeLimitMs, 28000);
  assert.equal(lv.best.rects.length, 3);
  assert.equal(lv.target, Math.ceil(lv.best.count * 0.6 - 1e-9));
  const rec = playBest(g, createRun(g, { seed: 3, startLevel: 3 }), 11200);
  assert.equal(rec.passed, true);
  assert.equal(rec.variant, 'strategpea');
  assert.equal(rec.rects.length, 3);
  assert.equal(bestMarks(rec).length, 3);
  assert.equal(rec.selected, rec.best);
  assert.equal(rec.timePct, 60);
  // A designer's test: every level as StrategPEA.
  const t = createRun(g, { seed: 3, variant: 'strategpea' });
  assert.equal(prepareLevel(g, t).rects, 3);
  // Projects without variants play as before.
  const plain = normalizePuzzle({ tiles: P.tiles, fill: 'pea' });
  assert.deepEqual(plain.variants, []);
  assert.equal(variantOf(plain, levelSpec(plain, 1)).rects, 1);
});

test('TorPEAdo: the first press on a sprout blows it up; the solver tries each sprout', () => {
  const b = boardOf([
    '...S..',
    '......',
    '..S...',
    '......',
  ]);
  const r = round(b, { blasts: 1 });
  assert.equal(r.down({ x: 2.5, y: 2.5 }), true);
  assert.equal(r.phase, 'ready', 'a blast, not a rectangle');
  assert.deepEqual(r.blasts, [14]);
  // The crater is neither taken nor forbidden.
  dragRect(r, { x0: 0, y0: 1, x1: 5, y1: 3 });
  assert.equal(r.phase, 'locked');
  assert.equal(r.selected, 17);
  // No blasts left: pressing a sprout takes it.
  const r2 = round(b, { blasts: 1 });
  r2.down({ x: 0.5, y: 0.5 });
  r2.move({ x: 4.5, y: 0.5 });
  assert.equal(r2.reason, 'forbidden');
  // The solver: the best rectangle after blowing up the best sprout.
  const best = bestBlast(b, P);
  const each = [3, 14].map((i) => bestRect(blasted(b, i), P).count);
  assert.equal(best.count, Math.max(...each, bestRect(b, P).count));
  assert.equal(best.count, 17, 'blow up (2, 2): rows 1-3, less the crater');
  assert.equal(best.blast, 14);
  // Greed's TorPEAdo levels: 10 s, one blast, and the solver's answer plays.
  const g = greedProject();
  assert.equal(levelSpec(g.puzzle, 5).variant, 'torpeado');
  const rec = playBest(g, createRun(g, { seed: 8, startLevel: 5 }), 5000);
  assert.equal(rec.passed, true);
  assert.equal(rec.selected, rec.best);
  assert.ok(rec.best > bestRect(createBoard(g.puzzle, rec.spec, rec.seed), g.puzzle).count || rec.bestBlast == null);
  assert.equal(rec.timePct, 50);
});

test('DisaPEAr: a plate of sprouts with a few peas; tap them all, a sprout loses', () => {
  const g = greedProject();
  const v = g.puzzle.variants.find((x) => x.id === 'disapear');
  assert.equal(levelSpec(g.puzzle, 7).variant, 'disapear');
  assert.deepEqual([7, 12, 13, 18, 31, 60, 100].map((n) => findCount(v, n)), [3, 3, 4, 4, 7, 10, 10]);
  const spec = variantSpec(g.puzzle, levelSpec(g.puzzle, 7));
  assert.equal(spec.fill, 'sprout');
  const run = createRun(g, { seed: 4, startLevel: 7 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'memory');
  assert.equal(lv.timeLimitMs, 10000);
  assert.equal(lv.revealMs, 5000);
  const peas = lv.board.cells.filter((c) => c.tile === 'pea');
  assert.equal(peas.length, 3);
  assert.equal(lv.board.pieces.length, 0);
  assert.equal(lv.best.count, 3);
  assert.equal(lv.target, 3);
  const r = startRound(g, lv);
  assert.equal(r.down({ x: peas[0].x + 0.5, y: peas[0].y + 0.5 }), true);
  assert.equal(r.down({ x: peas[0].x + 0.5, y: peas[0].y + 0.5 }), false, 'the same pea twice counts once');
  r.down({ x: peas[1].x + 0.5, y: peas[1].y + 0.5 });
  assert.equal(r.phase, 'ready');
  r.down({ x: peas[2].x + 0.5, y: peas[2].y + 0.5 });
  assert.equal(r.phase, 'locked');
  assert.equal(r.selected, 3);
  const rec = finishLevel(g, run, lv, r, { usedMs: 4000 });
  assert.equal(rec.passed, true);
  assert.deepEqual(rec.found, peas.map((c) => c.i));
  assert.equal(rec.bestPct, 100);
  assert.equal(rec.timePct, 60);
  assert.equal(rec.spec.fill, 'sprout', 'a replay draws the same plate');
  // A sprout tapped loses at once; time running out before the last loses.
  const lv2 = prepareLevel(g, createRun(g, { seed: 4, startLevel: 7 }));
  const r2 = startRound(g, lv2);
  const sprout = lv2.board.cells.find((c) => c.tile === 'sprout');
  r2.down({ x: sprout.x + 0.5, y: sprout.y + 0.5 });
  assert.equal(r2.reason, 'forbidden');
  const r3 = startRound(g, lv2);
  r3.down({ x: peas[0].x + 0.5, y: peas[0].y + 0.5 });
  r3.timeout();
  assert.equal(r3.reason, 'timeout');
});

test('variants due on the same level: one is picked, the same in every game', () => {
  const pz = normalizePuzzle({ tiles: P.tiles, fill: 'pea', variants: [
    { id: 'a', name: 'A', base: true }, { id: 'b', name: 'B', from: 2, every: [2, 2] }, { id: 'c', name: 'C', from: 2, every: [2, 2] },
  ], newKinds: { after: 0 } });
  const picks = [2, 4, 6, 8, 10, 12, 14, 16].map((n) => scheduledVariant(pz, n).id);
  assert.ok(picks.includes('b') && picks.includes('c'), String(picks));
  assert.deepEqual([2, 4, 6, 8, 10, 12, 14, 16].map((n) => scheduledVariant(pz, n).id), picks);
  assert.equal(levelSpec(pz, 3).variant, 'a');
});

// ---------------------------------------------------------------- CarROTation, ExactliPEA, PEAthfinder
test('PEAthfinder: a path from the start square to the end one; sprouts, revisits and a closed flag stop it', () => {
  const b = boardOf([
    '....',
    '.S..',
    '....',
  ]);
  const at = (x, y) => ({ x: x + 0.5, y: y + 0.5 });
  const start = 0;
  const end = 11; // bottom right
  const r = pathDraw.start(b, P, { start, end, target: 6 });
  assert.equal(r.down(at(3, 0)), false, 'the first press must be on the start');
  assert.equal(r.down(at(0, 0)), true);
  // A quick drag fills in the squares between, one step at a time.
  r.move(at(3, 0));
  assert.deepEqual(r.route, [0, 1, 2, 3]);
  assert.equal(r.selected, 4);
  // Coming back onto the square before steps back.
  r.move(at(2, 0));
  assert.deepEqual(r.route, [0, 1, 2]);
  r.move(at(3, 0));
  r.move(at(3, 1));
  // The flag is closed short of the target: the path waits beside it.
  r.move(at(3, 2));
  assert.deepEqual(r.route, [0, 1, 2, 3, 7]);
  assert.equal(r.phase, 'dragging');
  // Lifting pauses; only a press at the path's end picks it up.
  r.up();
  assert.equal(r.phase, 'ready');
  assert.equal(r.down(at(0, 2)), false);
  assert.equal(r.down(at(3, 1)), true);
  // Its own squares block it; cutting across a sprout's corner waits...
  r.move(at(2, 1));
  assert.deepEqual(r.route, [0, 1, 2, 3, 7, 6]);
  r.move({ x: 1.95, y: 1.5 });
  assert.equal(r.phase, 'dragging');
  // ...round by the bottom row, then the flag opens.
  r.move(at(2, 2));
  r.move(at(1, 2));
  assert.equal(r.selected, 8);
  assert.equal(r.open, true);
  r.move(at(0, 2));
  r.move(at(0, 1));
  assert.deepEqual(r.route.slice(-4), [10, 9, 8, 4]);
  // A finger well inside a sprout loses.
  const r2 = pathDraw.start(b, P, { start, end, target: 3 });
  r2.down(at(0, 0));
  r2.move(at(1, 0));
  r2.move(at(1, 1));
  assert.equal(r2.phase, 'failed');
  assert.equal(r2.reason, 'forbidden');
  // Reaching the open flag ends it.
  const r3 = pathDraw.start(b, P, { start, end, target: 3 });
  r3.down(at(0, 0));
  r3.move(at(0, 2));
  r3.move(at(3, 2));
  assert.equal(r3.phase, 'locked');
  assert.equal(r3.reason, 'end');
  assert.equal(r3.selected, 6);
  const r4 = pathDraw.start(b, P, { start, end, target: 3 });
  r4.down(at(0, 0));
  r4.timeout();
  assert.equal(r4.reason, 'timeout');
  // The solver goes the long way round, and its path is a real one.
  const best = bestPath(b, P, start, end, { rng: makeRng(1) });
  // (10 of the 11 peas: start and end are on different colours of a
  // chessboard, so a path between them visits an even number of squares.)
  assert.equal(best.count, 10);
  assert.equal(best.route[0], start);
  assert.equal(best.route.at(-1), end);
  assert.equal(new Set(best.route).size, best.route.length);
  for (let k = 1; k < best.route.length; k++) {
    const [a, c] = [b.cells[best.route[k - 1]], b.cells[best.route[k]]];
    assert.equal(Math.abs(a.x - c.x) + Math.abs(a.y - c.y), 1);
  }
  assert.equal(pathValue(b, P, best.route), 10);
});

test('Greed: PEAthfinder from level 4, on a smaller plate, against a share of the solver\'s path', () => {
  const g = greedProject();
  assert.equal(levelSpec(g.puzzle, 4).variant, 'peathfinder');
  const base = levelSpec(g.puzzle, 4);
  const spec = variantSpec(g.puzzle, base);
  assert.equal(spec.cols, Math.round(base.cols * 0.7));
  assert.equal(spec.rows, Math.round(base.rows * 0.7));
  assert.equal(variantSpec(g.puzzle, spec), spec, 'only once');
  const run = createRun(g, { seed: 8, startLevel: 4 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'path');
  assert.equal(lv.timeLimitMs, 25000);
  assert.equal(lv.target, Math.ceil(lv.best.count * 0.5 - 1e-9));
  assert.equal(lv.meterMax, lv.best.count);
  // Near opposite ends of the plate's long side.
  const [s, e] = [lv.board.cells[lv.ends.start], lv.board.cells[lv.ends.end]];
  const tall = lv.board.rows >= lv.board.cols;
  assert.ok(Math.abs(tall ? e.y - s.y : e.x - s.x) >= (tall ? lv.board.rows : lv.board.cols) / 2);
  assert.deepEqual(prepareLevel(g, createRun(g, { seed: 8, startLevel: 4 })).ends, lv.ends, 'the same board, the same ends');
  const rec = playBest(g, run, 10000);
  assert.equal(rec.passed, true);
  assert.equal(rec.reason, 'end');
  assert.equal(rec.selected, rec.best);
  assert.deepEqual(rec.route, rec.bestRoute);
  assert.equal(rec.timePct, 60);
  // A path shorter than the target can't finish: time runs out.
  const run2 = createRun(g, { seed: 8, startLevel: 4 });
  const lv2 = prepareLevel(g, run2);
  const r = startRound(g, lv2);
  const short = lv2.best.route.slice(0, Math.max(2, lv2.target - 2));
  r.down({ x: lv2.board.cells[short[0]].x + 0.5, y: lv2.board.cells[short[0]].y + 0.5 });
  for (const i of short.slice(1)) r.move({ x: lv2.board.cells[i].x + 0.5, y: lv2.board.cells[i].y + 0.5 });
  r.timeout();
  const rec2 = finishLevel(g, run2, lv2, r, { usedMs: 25000 });
  assert.equal(rec2.reason, 'timeout');
  assert.equal(run2.lives, 2);
});

test('ExactliPEA: one rectangle of exactly the number asked; pulling back takes fewer', () => {
  const b = boardOf([
    '...S',
    '....',
    'S...',
  ]);
  // Every value a rectangle can take, checked against every rectangle.
  const vals = rectValues(b, P);
  const brute = new Map();
  for (let y0 = 0; y0 < 3; y0++) for (let y1 = y0; y1 < 3; y1++) for (let x0 = 0; x0 < 4; x0++) for (let x1 = x0; x1 < 4; x1++) {
    const cells = cellsIn(b, { x0, y0, x1, y1 });
    if (cells.some((c) => c.tile === 'sprout')) continue;
    const n = cells.filter((c) => c.tile === 'pea').length;
    brute.set(n, (brute.get(n) || 0) + 1);
  }
  assert.deepEqual([...vals.keys()].sort((a, c) => a - c), [...brute.keys()].sort((a, c) => a - c));
  for (const [n, ways] of brute) assert.equal(vals.get(n).ways, ways);
  const ex = exactTarget(b, P, { min: 0.3, max: 0.7, rng: makeRng(3) });
  assert.ok(ex.count >= Math.ceil(ex.top * 0.3) && ex.count <= Math.floor(ex.top * 0.7), String(ex.count));
  // Too many, then pulled back to exactly the number: kept on the lift.
  const r = round(b, { exact: 4, target: 4, lockOnShrink: false });
  r.down({ x: 0.5, y: 0.5 });
  r.move({ x: 2.5, y: 1.5 });
  assert.equal(r.selected, 6);
  assert.equal(r.phase, 'dragging', 'pulling back does not fix it');
  r.move({ x: 1.5, y: 1.5 });
  assert.equal(r.selected, 4);
  r.up();
  assert.equal(r.phase, 'locked');
  const r2 = round(b, { exact: 4, target: 4, lockOnShrink: false });
  r2.down({ x: 0.5, y: 0.5 });
  r2.move({ x: 2.5, y: 0.5 });
  r2.up();
  assert.equal(r2.phase, 'failed');
  assert.equal(r2.reason, 'exact');
  // Greed: from level 25, now and then.
  const g = greedProject();
  assert.equal(levelSpec(g.puzzle, 25).variant, 'exactlipea');
  const ns = [];
  for (let n = 1; n <= 80; n++) if (levelSpec(g.puzzle, n).variant === 'exactlipea') ns.push(n);
  assert.ok(ns[0] === 25 && ns.length >= 3 && ns.length <= 7, String(ns));
  const run = createRun(g, { seed: 6, startLevel: 25 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'exact');
  assert.equal(lv.target, lv.exact);
  assert.equal(lv.timeLimitMs, 15000);
  assert.equal(startRound(g, lv).opts.lockOnShrink, false);
  const top = bestRect(lv.board, g.puzzle).count;
  assert.ok(lv.exact >= Math.ceil(top * 0.3) - 8 && lv.exact <= top, `${lv.exact} of ${top}`);
  const rec = playBest(g, run, 5000);
  assert.equal(rec.passed, true);
  assert.equal(rec.selected, rec.exact);
  assert.ok(rec.bestRect, 'one way to do it, for showing after');
});

test('CarROTation: from level 30 only carrots count (1 each), with 8 more of them on the plate', () => {
  const g = greedProject();
  const P2 = g.puzzle;
  assert.equal(levelSpec(P2, 30).variant, 'carrotation');
  const run = createRun(g, { seed: 2, startLevel: 30 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'sweep');
  assert.equal(lv.puzzle.tiles.find((t) => t.id === 'pea').value, 0);
  assert.equal(lv.puzzle.tiles.find((t) => t.id === 'carrot').value, 1);
  assert.equal(P2.tiles.find((t) => t.id === 'pea').value, null, 'the project itself is unchanged');
  assert.equal(variantPuzzle(P2, lv.spec), lv.puzzle, 'the same puzzle each time');
  assert.equal(lv.spec.counts.carrot, (levelSpec(P2, 30).counts.carrot || 0) + 8);
  assert.ok(lv.board.pieces.filter((p) => p.tile === 'carrot').length >= 7);
  assert.ok(lv.best.count >= 1 && lv.best.count <= 8, String(lv.best.count));
  assert.equal(lv.meterMax, lv.best.count);
  assert.equal(lv.target, Math.ceil(lv.best.count * 0.5 - 1e-9));
  const rec = playBest(g, run, 5000);
  assert.equal(rec.passed, true);
  assert.equal(rec.selected, rec.best);
  assert.equal(rec.bestPct, 100);
  // Variants keep only real numbers.
  const v = normalizeVariant({ values: { pea: '0', carrot: 'x' }, counts: { carrot: 2.6 } });
  assert.deepEqual(v.values, { pea: 0 });
  assert.deepEqual(v.counts, { carrot: 3 });
});

// ---------------------------------------------------------------- SlipPEAry, courgettes, picks, stars
test('sliding: a rectangle\'s squares clear and the tiles above slide down into them', () => {
  const b = boardOf([
    '.S..',
    '..S.',
    '....',
    '....',
  ]);
  const { board, removed, moves } = slipped(b, { x0: 1, y0: 2, x1: 2, y1: 3 });
  const rows = (bd) => Array.from({ length: bd.rows }, (_, y) => bd.cells.slice(y * bd.cols, (y + 1) * bd.cols).map((c) => (c.tile === EMPTY ? '_' : c.tile === 'sprout' ? 'S' : '.')).join(''));
  assert.deepEqual(rows(board), [
    '.__.',
    '.__.',
    '.S..',
    '..S.',
  ]);
  assert.deepEqual(removed.sort((a, c) => a - c), [9, 10, 13, 14]);
  assert.deepEqual(moves.sort((a, c) => a[0] - c[0]), [[1, 9], [5, 13], [6, 14], [2, 10]].sort((a, c) => a[0] - c[0]));
  assert.equal(b.cells[1].tile, 'sprout', 'the board given is unchanged');
});

test('SlipPEAry: three rectangles one after another, the plate sliding down after each', () => {
  const b = boardOf([
    '..S...',
    '......',
    'S.....',
    '......',
  ]);
  const r = round(b, { rects: 3, gravity: true, lockOnShrink: true });
  // The bottom two rows: 12 peas; then the top's tiles have slid down.
  r.down({ x: 0.5, y: 2.5 });
  r.move({ x: 0.5, y: 3.5 });
  r.move({ x: 5.5, y: 3.5 });
  // (A sprout at 0,2 is in it: lost. Again from a clean start.)
  assert.equal(r.phase, 'failed');
  const r2 = round(b, { rects: 3, gravity: true });
  r2.down({ x: 0.5, y: 3.5 });
  r2.move({ x: 5.5, y: 3.5 });
  r2.up();
  assert.equal(r2.selected, 6);
  assert.equal(r2.phase, 'ready');
  assert.deepEqual(r2.falls.length, 1);
  // The bottom row now holds what was above it: a sprout at 0,3.
  assert.equal(b.cells[3 * 6].tile, 'sprout');
  assert.equal(b.cells[0].tile, EMPTY);
  // The same squares again, new peas in them: they count again.
  r2.down({ x: 1.5, y: 3.5 });
  r2.move({ x: 5.5, y: 3.5 });
  r2.up();
  assert.equal(r2.selected, 11);
  r2.down({ x: 3.5, y: 3.5 });
  r2.move({ x: 5.5, y: 3.5 });
  r2.up();
  assert.equal(r2.phase, 'locked');
  assert.equal(r2.selected, 14);
  assert.equal(r2.falls.length, 2, 'the last one does not slide');
  // The solver's moves are real ones, and do as well as it says.
  const fresh = boardOf(['..S...', '......', 'S.....', '......']);
  const best = bestSlip(fresh, P, 3);
  assert.equal(best.rects.length, 3);
  assert.equal(best.byStep.reduce((a, c) => a + c, 0), best.count);
  const r3 = round(fresh, { rects: 3, gravity: true });
  for (const x of best.rects) dragRect(r3, x, x.press);
  assert.equal(r3.phase, 'locked');
  assert.equal(r3.selected, best.count);
  assert.ok(best.count >= 18, String(best.count));
});

test('Greed: SlipPEAry from level 10, no big tiles, never turned; the solver\'s moves clear it', () => {
  const g = greedProject();
  assert.equal(levelSpec(g.puzzle, 10).variant, 'slippeary');
  const run = createRun(g, { seed: 9, startLevel: 10 });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'slip');
  assert.equal(lv.rects, 3);
  assert.equal(lv.timeLimitMs, 30000);
  assert.equal(lv.target, Math.ceil(lv.best.count * 0.6 - 1e-9));
  assert.equal(lv.meterMax, lv.best.count);
  const late = createRun(g, { seed: 9, startLevel: 43 });
  const lv2 = prepareLevel(g, late);
  assert.equal(lv2.kind, 'slip');
  assert.equal(lv2.board.pieces.length, 0);
  assert.equal(lv2.spec.rotate, 0);
  const rec = playBest(g, run, 15000);
  assert.equal(rec.passed, true);
  assert.equal(rec.selected, rec.best);
  assert.equal(rec.kind, 'slip');
  assert.equal(rec.rects.length, 3);
});

test('PEAthfinder plates have 1-2 courgettes at first, more later; paths go round them', () => {
  const g = greedProject();
  const P2 = g.puzzle;
  const early = [];
  const late = [];
  for (let n = 4; n <= 90; n++) {
    const spec = levelSpec(P2, n);
    if (spec.variant !== 'peathfinder') continue;
    const c = variantSpec(P2, spec).counts.courgette - (spec.counts.courgette || 0);
    (n <= 23 ? early : late).push(c);
  }
  assert.ok(early.length >= 4 && early.every((c) => c >= 1 && c <= 2), String(early));
  assert.ok(Math.max(...late) >= 3, String(late));
  const run = createRun(g, { seed: 5, startLevel: 4 });
  const lv = prepareLevel(g, run);
  const courgettes = lv.board.pieces.filter((p) => p.tile === 'courgette');
  assert.ok(courgettes.length >= 1);
  const on = new Set(courgettes.flatMap((p) => p.cells));
  assert.ok(lv.best.route.every((i) => !on.has(i)), 'the solver\'s path never crosses one');
  // Walking into a courgette loses, like a sprout.
  const r = startRound(g, lv);
  const c = lv.board.cells[courgettes[0].cells[0]];
  r.down({ x: lv.board.cells[lv.ends.start].x + 0.5, y: lv.board.cells[lv.ends.start].y + 0.5 });
  r.step(c.i, { x: c.x + 0.5, y: c.y + 0.5 }, c);
  assert.equal(r.reason, 'forbidden');
  assert.equal(r.hits.length, 3, 'the whole courgette');
  // The tile list says when it first turns up.
  assert.ok(P2.variants.find((v) => v.id === 'peathfinder').introduce[0].from === 4);
});

test('two variants due together: the most overdue (for its own gap) takes the level', () => {
  const pz = normalizePuzzle({ tiles: P.tiles, fill: 'pea', variants: [
    { id: 'a', name: 'A', base: true }, { id: 'often', name: 'O', from: 2, every: [2, 2] }, { id: 'rare', name: 'R', from: 2, every: [6, 6] },
  ], newKinds: { after: 0 } });
  const ids = Array.from({ length: 30 }, (_, k) => scheduledVariant(pz, k + 1)?.id || '-');
  // Both first due on 2: one plays, the other waits but is not lost for ever.
  const count = (id) => ids.filter((x) => x === id).length;
  // (Due on 2, 8, 14, 20 and 26: a tie on 2 and 26, each overdue the same.)
  assert.ok(count('rare') >= 3, ids.join(' '));
  assert.ok([2, 8].some((n) => ids[n - 1] === 'rare'), 'it plays on its next level at the latest');
  assert.ok(count('often') > count('rare') * 2, ids.join(' '));
  // Worked out the same however the levels are asked for.
  const pz2 = normalizePuzzle(JSON.parse(JSON.stringify(pz)));
  assert.equal(scheduledVariant(pz2, 29)?.id || '-', ids[28]);
});

test('stars: a level for how close it came to the best, a game for every try', () => {
  assert.equal(levelGrade({ passed: true, selected: 30, best: 40 }), 75);
  assert.equal(levelGrade({ passed: true, selected: 50, best: 40 }), 100);
  assert.equal(levelGrade({ passed: false, selected: 30, best: 40 }), 0);
  assert.equal(levelGrade({ passed: true, selected: 3, best: 3, timePct: 60 }, 'memory'), 80);
  assert.deepEqual([0, 49, 50, 69.9, 70, 85, 94, 95, 100].map(starsFor), [1, 1, 2, 2, 3, 4, 4, 5, 5]);
  assert.deepEqual(gameRating([{ grade: 100 }, { grade: 90 }, { grade: 0 }]), { grade: 63.3, stars: 2 });
  assert.equal(stampOf({ passed: true, selected: 40, best: 40 }, 'sweep'), 'perfect');
  assert.equal(stampOf({ passed: true, selected: 41, best: 40 }, 'path'), 'perfect');
  assert.equal(stampOf({ passed: true, selected: 39, best: 40 }, 'sweep'), null);
  assert.equal(stampOf({ passed: true, selected: 14, best: 14 }, 'exact'), 'exact');
  assert.equal(stampOf({ passed: false, selected: 40, best: 40 }, 'sweep'), null);
  // A run keeps them: per level, and the game's so far (on the high score too).
  const g = greedProject();
  const run = createRun(g, { seed: 5 });
  const a = playBest(g, run);
  assert.equal(a.stars, 5);
  assert.equal(a.grade, 100);
  const lv = prepareLevel(g, run);
  const r = startRound(g, lv);
  r.timeout();
  const b = finishLevel(g, run, lv, r, { usedMs: 3000 });
  assert.equal(b.stars, undefined);
  assert.deepEqual(run.rating, { grade: 50, stars: 2 });
  assert.equal(runEntry(run, { sid: 'v_x' }).stars, 2);
});

test('painted courgettes: yellow early, green creeping in from level 20, all green by 60', async () => {
  const { ICONS, artFor } = await import('../../static/js/puzzle/icons.js');
  const art = ICONS.courgette.art;
  const picks = Array.from({ length: 200 }, (_, k) => (k + 0.5) / 200);
  const green = (n) => picks.filter((p) => artFor(art, p, n).includes('green')).length / picks.length;
  assert.equal(green(4), 0);
  assert.equal(green(20), 0);
  assert.ok(green(40) > 0.3 && green(40) < 0.7, String(green(40)));
  assert.equal(green(60), 1);
  // Every face turns up.
  for (const n of [4, 80]) assert.equal(new Set(picks.map((p) => artFor(art, p, n))).size, 3);
  assert.equal(new Set(picks.map((p) => artFor(ICONS.carrot.art, p, 50))).size, 3);
});

test('painted peas and sprouts: shades widen and faces grow with the level; scared sprouts; mascots', async () => {
  const { ICONS, spriteFor, mascotFor } = await import('../../static/js/puzzle/icons.js');
  const pea = ICONS.pea.art;
  const sprout = ICONS.sprout.art;
  const draw = (art, level, mood = '', n = 2000) => {
    const rng = makeRng(seedFrom('sprites', level, mood));
    return Array.from({ length: n }, () => spriteFor(art, rng, level, mood));
  };
  const share = (list, f) => list.filter(f).length / list.length;
  // Early: mostly blank, light and mid peas, dark sprouts.
  const p1 = draw(pea, 1);
  assert.ok(share(p1, (x) => x.face === 'blank') > 0.9);
  assert.ok(p1.every((x) => x.face !== 'blank' || [3, 4].includes(x.shade)), 'light and mid blank peas');
  assert.ok(draw(sprout, 1).every((x) => x.shade <= 3));
  // Later: faces on about half, darker peas and lighter sprouts.
  const p60 = draw(pea, 60);
  assert.ok(Math.abs(share(p60, (x) => x.face !== 'blank') - 0.5) < 0.05);
  assert.ok(p60.some((x) => x.shade === 1) && draw(sprout, 60).some((x) => x.shade >= 4));
  // Left and right in balance.
  const looks = pea.sprites.concat(sprout.sprites);
  assert.equal(looks.filter((x) => x.look === 'left').length, looks.filter((x) => x.look === 'right').length);
  // TorPEAdo: every sprout scared or upset.
  assert.ok(draw(sprout, 5, 'scared').every((x) => ['scared', 'worried', 'sad', 'crying'].includes(x.face)));
  // Results: a happy pea, a sad or crying sprout, nothing in between.
  const G = normalizePuzzle(greedProject().puzzle);
  assert.match(mascotFor(G, 'happy'), /pea-\d-happy/);
  assert.match(mascotFor(G, 'crying'), /sprout-\d-crying/);
  assert.match(mascotFor(G, 'sad'), /sprout-\d-sad/);
  assert.equal(mascotFor(G, ''), '');
});

test('new kinds of level one at a time: each after 3 plays of the one before, then on its own gaps', () => {
  const G = normalizePuzzle(greedSample().puzzle);
  assert.deepEqual(G.newKinds, { after: 3, every: [2, 3] });
  const ids = Array.from({ length: 120 }, (_, k) => scheduledVariant(G, k + 1)?.id || 'spead');
  const order = G.variants.filter((v) => !v.base).sort((a, b) => a.from - b.from).map((v) => v.id);
  const firsts = order.map((id) => ids.indexOf(id) + 1);
  // In order of `from`, none before its own `from`, each a new level.
  firsts.forEach((n, i) => {
    assert.ok(n >= G.variants.find((v) => v.id === order[i]).from, `${order[i]} on ${n}`);
    assert.equal(firstLevelOf(G, order[i]), n);
    if (i) assert.ok(n > firsts[i - 1], String(firsts));
    // Everything played before it: the one before at least 3 times.
    const before = ids.slice(0, n - 1);
    assert.ok(before.filter((x) => x === (i ? order[i - 1] : 'spead')).length >= 3, `${order[i]} on ${n}: ${before.join(' ')}`);
    // ...and every 2-3 levels until it has had its own 3.
    const at = ids.map((x, k) => (x === order[i] ? k + 1 : 0)).filter(Boolean).slice(0, 3);
    for (let k = 1; k < 3; k++) assert.ok(at[k] - at[k - 1] >= 2 && at[k] - at[k - 1] <= 3, `${order[i]}: ${at}`);
  });
  // Every kind has come in by level 50, and keeps coming.
  assert.ok(firsts.at(-1) <= 50, String(firsts));
  for (const id of order) assert.ok(ids.slice(60).includes(id), id);
  // Turned off, each starts on its own `from` (as before).
  const off = normalizePuzzle({ ...greedSample().puzzle, newKinds: { after: 0 } });
  for (const v of off.variants.filter((x) => !x.base)) assert.ok(Math.abs(firstLevelOf(off, v.id) - v.from) <= 2, v.id);
  // A rising target and DisaPEAr's peas count from its first level.
  const tp = G.variants.find((v) => v.id === 'torpeado');
  assert.equal(targetShare(G, { n: firstLevelOf(G, 'torpeado'), variant: 'torpeado' }), tp.target.share);
  const dis = firstLevelOf(G, 'disapear');
  const lv = prepareLevel(greedSample(), createRun(greedSample(), { seed: 3, startLevel: dis }));
  assert.equal(lv.spec.variant, 'disapear');
  assert.equal(lv.board.cells.filter((c) => c.tile === 'pea').length, 3);
});

test('practice: a few rounds of one kind from its first level, cleared or not, off the high scores', () => {
  const g = greedSample();
  const first = firstLevelOf(normalizePuzzle(g.puzzle), 'torpeado');
  const run = createRun(g, { seed: 5, name: 'Pip', practice: { variant: 'torpeado', rounds: 3 } });
  assert.equal(run.level, first);
  assert.equal(run.test, true);
  assert.deepEqual(run.practice, { variant: 'torpeado', rounds: 3 });
  // Round 1 cleared, round 2 lost (nothing taken): no life lost, on to round 3.
  const r1 = playBest(g, run);
  assert.equal(r1.passed, true);
  assert.equal(r1.round, 1);
  const lv = prepareLevel(g, run);
  assert.equal(lv.spec.variant, 'torpeado');
  const rd = startRound(g, lv);
  rd.timeout();
  const r2 = finishLevel(g, run, lv, rd, { usedMs: lv.timeLimitMs });
  assert.equal(r2.passed, false);
  assert.equal(run.lives, g.puzzle.lives);
  assert.equal(run.status, 'playing');
  assert.equal(run.level, first + 2);
  playBest(g, run);
  assert.equal(run.status, 'complete');
  assert.equal(run.end, 'practice');
});

test('SlipPEAry refills: new tiles slide in from the top, sprouts as often as the plate has them, the same for solver and player', () => {
  const g = greedSample();
  const G = normalizePuzzle(g.puzzle);
  assert.equal(G.variants.find((v) => v.id === 'slippeary').refill, true);
  const n = firstLevelOf(G, 'slippeary');
  const run = createRun(g, { seed: 4, startLevel: n, variant: 'slippeary' });
  const lv = prepareLevel(g, run);
  assert.equal(lv.kind, 'slip');
  assert.equal(lv.spec.refill, true);
  const B = lv.board;
  assert.ok(B.refill.share > 0 && B.refill.share < 0.5, String(B.refill.share));
  assert.equal(B.refill.good, 'pea');
  assert.equal(B.refill.bad, 'sprout');
  // A rectangle cleared: the plate stays full, the new tiles on top.
  const r = lv.best.rects[0];
  const s1 = slipped(B, r);
  assert.equal(s1.board.cells.filter((c) => c.tile === EMPTY).length, 0);
  const width = r.x1 - r.x0 + 1;
  const height = r.y1 - r.y0 + 1;
  assert.equal(s1.added.length, width * height);
  assert.equal(s1.removed.length, width * height);
  for (const a of s1.added) {
    const c = s1.board.cells[a.i];
    assert.ok(c.y < height && a.from >= 1 && a.from <= height, JSON.stringify(a));
    assert.equal(c.tile, refillTile(B, c.x, c.fed - 1));
  }
  // The k-th tile into a column is the same whatever came before.
  assert.deepEqual(s1.board.fed.slice(r.x0, r.x1 + 1), new Array(width).fill(height));
  // Over many, sprouts come about as often as the plate has them.
  let bad = 0;
  for (let k = 0; k < 4000; k++) if (refillTile(B, k % B.cols, Math.floor(k / B.cols)) === 'sprout') bad++;
  assert.ok(Math.abs(bad / 4000 - B.refill.share) < 0.03, `${bad / 4000} vs ${B.refill.share}`);
  // The solver's moves, played, take what it said.
  const rec = playBest(g, run, 15000);
  assert.equal(rec.passed, true);
  assert.equal(rec.selected, rec.best);
  // Turned off: empty squares at the top, as before.
  const off = greedSample();
  off.puzzle.variants.find((v) => v.id === 'slippeary').refill = false;
  const lv2 = prepareLevel(off, createRun(off, { seed: 4, startLevel: n, variant: 'slippeary' }));
  assert.equal(lv2.board.refill, undefined);
  assert.ok(slipped(lv2.board, lv2.best.rects[0]).board.cells.some((c) => c.tile === EMPTY));
});

test('bonus lives: 5-star levels in a row each earn a third of a life; three give one back (not in practice)', () => {
  const g = greedSample();
  assert.equal(normalizePuzzle(g.puzzle).extraLife.every, 3);
  const run = createRun(g, { seed: 2, name: 'Pip' });
  const lives = run.lives;
  const recs = [1, 2, 3].map(() => playBest(g, run));
  assert.ok(recs.every((r) => r.stars === 5), recs.map((r) => r.stars).join());
  assert.deepEqual(recs.map((r) => r.lifeParts), [1, 2, 0]);
  assert.deepEqual(recs.map((r) => !!r.extraLife), [false, false, true]);
  assert.equal(run.lives, lives + 1);
  assert.equal(recs[2].livesLeft, lives + 1);
  // A level with fewer stars earns nothing.
  const lv = prepareLevel(g, run);
  const rd = startRound(g, lv);
  rd.timeout();
  const lost = finishLevel(g, run, lv, rd, { usedMs: lv.timeLimitMs });
  assert.equal(lost.lifeParts, undefined);
  assert.equal(run.lives, lives);
  // Practice: none.
  const pr = createRun(g, { seed: 2, practice: { variant: 'spead', rounds: 3 } });
  for (let k = 0; k < 3; k++) playBest(g, pr);
  assert.equal(pr.lifeParts, 0);
  // Turned off.
  const off = greedSample();
  off.puzzle.extraLife = { every: 0 };
  const r2 = createRun(off, { seed: 2 });
  for (let k = 0; k < 3; k++) playBest(off, r2);
  assert.equal(r2.lives, off.puzzle.lives);
});

test('an older saved Greed brought up to date: rules text, times, kinds of level; tiles and levels kept', () => {
  const old = greedSample();
  old.rules.objective = 'SlipPEAry (from level 10): ...';
  old.puzzle.timing.timeLimitMs = 3000;
  const sp = old.puzzle.variants.find((v) => v.id === 'strategpea');
  sp.timeLimitMs = 30000;
  const sl = old.puzzle.variants.find((v) => v.id === 'slippeary');
  sl.refill = false;
  old.puzzle.variants = old.puzzle.variants.filter((v) => v.id !== 'carrotation');
  old.puzzle.levels[0].cols = 7;
  delete old.puzzle.extraLife;
  const p = normalizePuzzleProject(JSON.parse(JSON.stringify(old)));
  p.puzzle.extraLife = { every: 0 };
  assert.ok(isGreed(p));
  const changes = updateFromGreed(p);
  assert.deepEqual(changes, ['Rules text: Aim', 'Time limit: 3 s → 3.5 s', 'StrategPEA: 30 s → 28 s', 'SlipPEAry: new tiles slide in', 'CarROTation: added', 'Bonus lives for 5 stars']);
  const G = greedSample();
  assert.equal(p.rules.objective, G.rules.objective);
  assert.equal(p.puzzle.levels[0].cols, 7, 'levels kept');
  assert.equal(normalizePuzzle(p.puzzle).variants.find((v) => v.id === 'torpeado').timeLimitMs, 10000);
  assert.deepEqual(updateFromGreed(p), [], 'then up to date');
  assert.equal(isGreed(blankPuzzleProject()), false);
});

test('bonus lives come from 5-star levels in a row; a level with fewer stars starts the count again', () => {
  const g = greedSample();
  const run = createRun(g, { seed: 2, name: 'Pip' });
  const a = playBest(g, run);
  assert.equal(a.lifeParts, 1);
  const b = playShort(g, run);
  assert.ok(b.passed && b.stars < 5, `stars ${b.stars}`);
  assert.equal(b.lifePartsLost, 1);
  assert.equal(run.lifeParts, 0);
  assert.equal(playBest(g, run).lifeParts, 1, 'a new run of 5 stars');
});

// Cleared, but one row short of the solver's best rectangle.
function playShort(project, run) {
  const lv = prepareLevel(project, run);
  const r = startRound(project, lv);
  const b = lv.best;
  assert.ok(b.y1 > b.y0, 'a best rectangle more than one row high');
  r.down({ x: b.x0 + 0.5, y: b.y0 + 0.5 });
  r.move({ x: b.x1 + 0.999, y: b.y1 - 0.001 });
  r.up();
  return finishLevel(project, run, lv, r, { usedMs: 1500, reactionMs: 300 });
}

test('a level cleared below 5 stars can be played again: a new plate, the new score counts, streaks start again', () => {
  const g = greedSample();
  const run = createRun(g, { seed: 2, name: 'Pip' });
  playBest(g, run);
  const first = playShort(g, run);
  assert.ok(first.passed && first.stars < 5);
  assert.equal(canRetry(run), true);
  const total = run.total;
  run.streak = 2;
  assert.equal(retryLevel(g, run), true);
  assert.equal(run.total, first.totalBefore);
  assert.ok(run.total < total);
  assert.equal(run.level, first.n);
  assert.equal(run.streak, 0);
  assert.equal(run.lifeParts, 0);
  assert.equal(first.retried, true);
  const lv = prepareLevel(g, run);
  assert.equal(lv.retry, true);
  assert.notEqual(lv.seed, first.seed, 'a new plate');
  const again = playBest(g, run);
  assert.equal(again.n, first.n);
  assert.equal(again.retry, true);
  assert.equal(again.stars, 5);
  assert.equal(again.lifeParts, 1, 'starts a new run towards a bonus life, not carrying on the one before');
  assert.equal(again.streak, 1);
  assert.equal(run.total, first.totalBefore + again.points + (again.bonus?.total || 0));
  assert.equal(run.level, first.n + 1);
  assert.equal(run.retry, undefined);
  assert.equal(canRetry(run), false, 'not at 5 stars');
  assert.equal(run.rating.stars, 5, 'the retried try is left out of the game rating');
  // Not in practice, nor for a lost level.
  const pr = createRun(g, { seed: 2, practice: { variant: 'spead', rounds: 3 } });
  playShort(g, pr);
  assert.equal(canRetry(pr), false);
  const lvl = prepareLevel(g, run);
  const rd = startRound(g, lvl);
  rd.timeout();
  finishLevel(g, run, lvl, rd, { usedMs: lvl.timeLimitMs });
  assert.equal(canRetry(run), false);
  assert.equal(retryLevel(g, run), false);
});
