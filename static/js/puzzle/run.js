// A run: one sitting of a puzzle game, level after level until a level is
// lost (or the levels run out). Pure state, no DOM or timers: the page tells
// it what happened, so tests and tools can play whole runs.
//
//   const run = createRun(project, { seed, name })
//   const lv = prepareLevel(project, run)      board, spec, time limit, best
//   ... the player plays lv.board with the mechanic (a round) ...
//   finishLevel(project, run, lv, round, { usedMs, reactionMs })
//   run.status: 'playing' | 'over' (lost a level) | 'complete' (no more levels)
//
// "Play time" (run.playMs) adds up the time spent on each level, from "Go"
// to the rectangle being fixed; the countdowns and score screens are not
// counted. run.reach records the play time at which the total first reached
// each high-score milestone (the "quickest to N points" tables).
import { bestRect, createBoard } from './board.js';
import { mechanicOf } from './mechanics/index.js';
import { levelSeed, levelSpec, timeLimitOf } from './model.js';
import { levelPoints, scoreVars } from './scoring.js';

export function createRun(project, { seed, name = '', startLevel = 1, now = Date.now(), test = false } = {}) {
  return {
    seed: seed >>> 0,
    name,
    startLevel,
    test, // a designer's test run (started part way, or one level): kept off the high scores
    level: startLevel,
    total: 0,
    status: 'playing',
    end: null, // why it ended: forbidden | timeout | empty | complete | quit
    levels: [],
    playMs: 0,
    reach: {},
    started: now,
  };
}

export function prepareLevel(project, run, n = run.level) {
  const P = project.puzzle;
  const spec = levelSpec(P, n);
  if (!spec) return null;
  const seed = levelSeed(run.seed, n);
  const board = createBoard(P, spec, seed);
  return {
    n, spec, seed, board,
    timeLimitMs: timeLimitOf(P, spec),
    countdownMs: P.timing.countdownMs,
    best: bestRect(board, P),
  };
}

export const startRound = (project, lv) => mechanicOf(project.puzzle).start(lv.board, project.puzzle, project.puzzle.mechanicOptions);

export function finishLevel(project, run, lv, round, { usedMs = 0, reactionMs = null, path = null } = {}) {
  const P = project.puzzle;
  const passed = round.phase === 'locked';
  const timeLeftMs = Math.max(0, lv.timeLimitMs - usedMs);
  const vars = scoreVars({ board: lv.board, puzzle: P, selected: passed ? round.selected : 0, best: lv.best.count, timeLeftMs, timeLimitMs: lv.timeLimitMs, level: lv.n });
  const { points, error } = passed ? levelPoints(P, vars) : { points: 0, error: '' };
  const before = run.total;
  const rec = {
    n: lv.n,
    cols: lv.board.cols,
    rows: lv.board.rows,
    shape: lv.spec.shape,
    seed: lv.seed,
    // The level as played (so a replay draws the same board even after the
    // project's levels change).
    spec: { cols: lv.spec.cols, rows: lv.spec.rows, shape: lv.spec.shape, mask: lv.spec.mask, counts: { ...lv.spec.counts }, placement: lv.spec.placement, vary: { ...lv.spec.vary }, generated: lv.spec.generated },
    counts: { ...lv.board.counts },
    best: lv.best.count,
    bestRect: lv.best.count ? { x0: lv.best.x0, y0: lv.best.y0, x1: lv.best.x1, y1: lv.best.y1 } : null,
    passed,
    reason: round.reason,
    selected: round.selected,
    peak: round.peak,
    rect: round.rect,
    hits: (round.hits || []).map((c) => c.i),
    gridPct: round1(vars.gridPct),
    timePct: round1(vars.timePct),
    efficiency: lv.best.count ? round1((100 * round.selected) / lv.best.count) : null,
    points,
    totalBefore: before,
    usedMs: Math.round(usedMs),
    reactionMs: reactionMs == null ? null : Math.round(reactionMs),
    path,
    formulaError: error || undefined,
  };
  run.levels.push(rec);
  run.playMs += Math.round(Math.min(usedMs, lv.timeLimitMs));
  if (passed) {
    run.total += points;
    for (const m of P.highScores.milestones) {
      if (before < m && run.total >= m && run.reach[m] == null) run.reach[m] = run.playMs;
    }
    run.level = lv.n + 1;
    if (!levelSpec(P, run.level)) { run.status = 'complete'; run.end = 'complete'; }
  } else {
    run.status = 'over';
    run.end = round.reason;
  }
  return rec;
}

const round1 = (x) => Math.round(x * 10) / 10;

// The highest level cleared in this run (0 = none).
export const levelsCleared = (run) => run.levels.filter((l) => l.passed).reduce((m, l) => Math.max(m, l.n), 0);
