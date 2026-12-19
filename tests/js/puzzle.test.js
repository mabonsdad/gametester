// Puzzle games: seeded boards, the solver, the rectangle-sweep mechanic,
// scoring, runs, levels, high score tables, analysis and widget helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createBoard, bestRect, cellsIn, countFor, PLACEMENTS } = await import('../../static/js/puzzle/board.js');
const { rectSweep } = await import('../../static/js/puzzle/mechanics/rectsweep.js');
const { mechanicOptions } = await import('../../static/js/puzzle/mechanics/index.js');
const { normalizePuzzle, normalizePuzzleProject, levelSpec, gameSeed, levelSeed, isPuzzle, blankPuzzleProject } = await import('../../static/js/puzzle/model.js');
const { greedProject } = await import('../../static/js/puzzle/samples.js');
const { levelPoints, scoreVars, checkFormula } = await import('../../static/js/puzzle/scoring.js');
const { createRun, prepareLevel, startRound, finishLevel, levelsCleared } = await import('../../static/js/puzzle/run.js');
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
test('level points: the default is board % x time % / 10; formulas can change it', () => {
  const vars = scoreVars({ board: B, puzzle: P, selected: 15, best: 20, timeLeftMs: 1500, timeLimitMs: 3000, level: 1 });
  assert.equal(vars.gridPct, 50);
  assert.equal(vars.timePct, 50);
  assert.equal(vars.bestPct, 75);
  assert.equal(levelPoints(P, vars).points, 250);
  assert.equal(levelPoints({ scoring: { formula: 'selected * 10 + level' } }, vars).points, 151);
  const bad = levelPoints({ scoring: { formula: 'nope * 2' } }, vars);
  assert.equal(bad.points, 250);
  assert.match(bad.error, /nope/);
  assert.equal(checkFormula('round(gridPct * timePct / 10)'), '');
  assert.match(checkFormula('gridPct *'), /end/);
  assert.match(checkFormula('foo + 1'), /foo/);
});

// Play a level perfectly (the best rectangle) in usedMs.
function playBest(project, run, usedMs = 1500) {
  const lv = prepareLevel(project, run);
  const r = startRound(project, lv);
  const b = lv.best;
  r.down({ x: b.x0 + 0.5, y: b.y0 + 0.5 });
  r.move({ x: b.x1 + 0.5, y: b.y1 + 0.5 });
  r.up();
  return finishLevel(project, run, lv, r, { usedMs, reactionMs: 300 });
}

test('a run: cleared levels add up; losing a level ends it with the total from before', () => {
  const g = greedProject();
  const run = createRun(g, { seed: 5, name: 'Ann' });
  const a = playBest(g, run);
  assert.equal(a.passed, true);
  assert.equal(a.efficiency, 100);
  assert.equal(run.level, 2);
  assert.equal(run.total, a.points);
  const lv = prepareLevel(g, run);
  const r = startRound(g, lv);
  const sprout = lv.board.cells.find((c) => c.tile === 'sprout');
  r.down({ x: sprout.x + 0.5, y: sprout.y + 0.5 });
  const rec = finishLevel(g, run, lv, r, { usedMs: 400 });
  assert.equal(rec.passed, false);
  assert.equal(rec.points, 0);
  assert.equal(run.status, 'over');
  assert.equal(run.end, 'forbidden');
  assert.equal(run.total, a.points);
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
  assert.ok(a[0].bestPct.mean > a[9].bestPct.mean, 'later levels leave less to take');
  assert.ok(a.every((x) => x.bestPct.min <= x.bestPct.mean && x.par >= 0));
  assert.deepEqual(analyseLevel(g.puzzle, 3, { seeds: 5 }), analyseLevel(g.puzzle, 3, { seeds: 5 }), 'reproducible');
});

test('playtest insights: a funnel of levels played, cleared and lost', () => {
  const g = greedProject();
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
