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
// Targets and lives: each level's target is puzzle.target.share of the
// biggest rectangle the solver finds on its board; a fixed rectangle short
// of it loses the level. A lost level costs a life (puzzle.lives) and is
// played again on a new board; the game is over when the lives run out.
//
// Rule variants (puzzle.variants): a level's variant can ask for several
// rectangles (StrategPEA: 3 in 30 s). Then the solver finds the most that
// many could take together, and the target is a share of that. TorPEAdo
// (blasts: 1) lets the first press blow up a forbidden tile: the solver
// tries each one. DisaPEAr (mechanic memoryTap) turns the plate over - all
// forbidden tiles but a few targets - and every target must be found.
//
// Bonuses (puzzle.bonus): taking the most there was to take on a level
// scores bonus.best, and every streakEvery such levels in a row scores
// streakBonus x the streak (3 in a row +30, 6 in a row +60...).
//
// "Play time" (run.playMs) adds up the time spent on each level, from "Go"
// to the rectangle being fixed; the countdowns and score screens are not
// counted. run.reach records the play time at which the total first reached
// each high-score milestone (the "quickest to N points" tables).
import { bestBlast, bestRect, bestRects, createBoard, roles, tileDefs } from './board.js';
import { MECHANICS, mechanicOf } from './mechanics/index.js';
import { findCount, levelSeed, levelSpec, targetShare, timeLimitOf, uprightSpec, variantOf } from './model.js';
import { seedFrom } from './rng.js';
import { levelPoints, scoreVars } from './scoring.js';

// variant: play every level with this rule variant (a designer's test).
export function createRun(project, { seed, name = '', startLevel = 1, now = Date.now(), test = false, variant = '' } = {}) {
  return {
    variant: variant || undefined,
    seed: seed >>> 0,
    name,
    startLevel,
    test, // a designer's test run (started part way, or one level): kept off the high scores
    level: startLevel,
    total: 0,
    status: 'playing',
    end: null, // why it ended: forbidden | timeout | empty | short | complete | quit
    lives: project.puzzle.lives || 1,
    tries: {}, // level -> lost attempts (each retry gets a new board)
    levels: [],
    streak: 0, // levels in a row with the biggest rectangle
    playMs: 0,
    reach: {},
    started: now,
  };
}

// upright: the screen is taller than wide, so a wide board is turned on its
// side (if the puzzle allows it).
export function prepareLevel(project, run, n = run.level, { upright = false } = {}) {
  const P = project.puzzle;
  let spec = levelSpec(P, n);
  if (!spec) return null;
  if (run.variant && P.variants.some((v) => v.id === run.variant)) spec = { ...spec, variant: run.variant };
  spec = variantSpec(P, spec);
  if (upright && P.portrait) spec = uprightSpec(spec);
  const attempt = run.tries?.[n] || 0;
  const seed = attempt ? seedFrom(levelSeed(run.seed, n), 'try', attempt) : levelSeed(run.seed, n);
  const board = createBoard(P, spec, seed);
  return {
    n, spec, seed, board, attempt,
    ...solveLevel(P, board, spec),
    timeLimitMs: timeLimitOf(P, spec),
    countdownMs: P.timing.countdownMs,
  };
}

// A level's spec as its variant plays it: DisaPEAr's plate is all forbidden
// tiles (the first one-cell kind) but a few targets (the filler), no big tiles.
export function variantSpec(puzzle, spec) {
  const v = variantOf(puzzle, spec);
  if (v.mechanic !== 'memoryTap' || spec.fill) return spec;
  const defs = tileDefs(puzzle);
  const R = roles(puzzle);
  const bg = puzzle.tiles.find((t) => R.forbidden.has(t.id) && !defs[t.id].multi);
  if (!bg) return spec;
  return { ...spec, fill: bg.id, counts: { [puzzle.fill]: findCount(v, spec.n || 1) }, placement: 'random' };
}

// What a level asks on this board: its variant, the rectangles it takes,
// the best the solver finds (best.count; best.rects with several) and the
// target.
export function solveLevel(puzzle, board, spec) {
  const variant = variantOf(puzzle, spec);
  if (variant.mechanic === 'memoryTap') {
    // Every target must be found.
    const count = mechanicOf({ mechanic: 'memoryTap' }).start(board, puzzle, {}).need;
    return { variant, kind: 'memory', rects: 1, blasts: 0, best: { count }, share: 1, target: count, revealMs: variant.revealMs };
  }
  const rects = variant.rects || 1;
  const blasts = rects === 1 ? variant.blasts || 0 : 0;
  const best = rects > 1 ? bestRects(board, puzzle, rects) : blasts ? bestBlast(board, puzzle) : bestRect(board, puzzle);
  const share = targetShare(puzzle, spec);
  return { variant, kind: 'sweep', rects, blasts, best, share, target: targetFor(puzzle, best.count, share) };
}

// The least a level's selection must hold: a share of the best (rounded up).
export function targetFor(puzzle, best, share = puzzle.target?.share || 0) {
  return share > 0 && best > 0 ? Math.max(1, Math.ceil(best * share - 1e-9)) : 0;
}

export function startRound(project, lv) {
  const P = project.puzzle;
  const m = MECHANICS[lv.variant?.mechanic] || mechanicOf(P);
  return m.start(lv.board, P, { ...P.mechanicOptions, target: lv.target || 0, rects: lv.rects || 1, blasts: lv.blasts || 0 });
}

export function finishLevel(project, run, lv, round, { usedMs = 0, reactionMs = null, path = null } = {}) {
  const P = project.puzzle;
  const passed = round.phase === 'locked';
  const timeLeftMs = Math.max(0, lv.timeLimitMs - usedMs);
  const vars = scoreVars({ board: lv.board, puzzle: P, selected: passed ? round.selected : 0, best: lv.best.count, timeLeftMs, timeLimitMs: lv.timeLimitMs, level: lv.n });
  const { points, error } = passed ? levelPoints(P, vars) : { points: 0, error: '' };
  const before = run.total;
  // The biggest rectangle there was (or better: the solver steps through
  // depths into big tiles, so a player can beat it).
  const top = passed && lv.best.count > 0 && round.selected >= lv.best.count;
  run.streak = top ? (run.streak || 0) + 1 : 0;
  const B = P.bonus || {};
  const bonus = { best: top ? B.best || 0 : 0, streak: top && run.streak % (B.streakEvery || 3) === 0 ? (B.streakBonus || 0) * run.streak : 0 };
  bonus.total = bonus.best + bonus.streak;
  const rec = {
    n: lv.n,
    attempt: lv.attempt || 0,
    target: lv.target || 0,
    variant: lv.spec.variant || undefined,
    cols: lv.board.cols,
    rows: lv.board.rows,
    shape: lv.spec.shape,
    seed: lv.seed,
    // The level as played (so a replay draws the same board even after the
    // project's levels change).
    spec: {
      name: lv.spec.name || '', cols: lv.spec.cols, rows: lv.spec.rows, shape: lv.spec.shape, mask: lv.spec.mask, rotate: lv.spec.rotate || 0,
      counts: { ...lv.spec.counts }, placement: lv.spec.placement, vary: { ...lv.spec.vary }, generated: lv.spec.generated,
      special: lv.spec.special || [], upright: !!lv.spec.upright, variant: lv.spec.variant || '', fill: lv.spec.fill || undefined,
    },
    counts: { ...lv.board.counts },
    best: lv.best.count,
    bestRect: lv.best.count && lv.best.x0 != null ? { x0: lv.best.x0, y0: lv.best.y0, x1: lv.best.x1, y1: lv.best.y1 } : null,
    bestRects: lv.best.rects ? lv.best.rects.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 })) : undefined,
    passed,
    reason: round.reason,
    selected: round.selected,
    peak: round.peak,
    rect: round.rect,
    rects: (lv.rects || 1) > 1 ? round.rects : undefined,
    blasts: round.blasts?.length ? [...round.blasts] : undefined,
    bestBlast: lv.best.blast ?? undefined,
    found: round.found ? [...round.found] : undefined,
    hits: (round.hits || []).map((c) => c.i),
    taken: round.taken?.length ? [...round.taken] : undefined,
    pieces: lv.board.pieces?.length || undefined,
    gridPct: round1(vars.gridPct),
    bestPct: round1(vars.bestPct),
    timePct: round1(vars.timePct),
    efficiency: lv.best.count ? round1((100 * round.selected) / lv.best.count) : null,
    points,
    bonus: bonus.total ? bonus : undefined,
    streak: passed ? run.streak : 0,
    totalBefore: before,
    usedMs: Math.round(usedMs),
    reactionMs: reactionMs == null ? null : Math.round(reactionMs),
    path,
    formulaError: error || undefined,
  };
  run.levels.push(rec);
  run.playMs += Math.round(Math.min(usedMs, lv.timeLimitMs));
  if (passed) {
    run.total += points + bonus.total;
    for (const m of P.highScores.milestones) {
      if (before < m && run.total >= m && run.reach[m] == null) run.reach[m] = run.playMs;
    }
    run.level = lv.n + 1;
    if (!levelSpec(P, run.level)) { run.status = 'complete'; run.end = 'complete'; }
  } else {
    // A life lost: the same level again on a new board, or the end.
    run.lives = Math.max(0, (run.lives ?? 1) - 1);
    if (run.lives > 0) {
      run.tries = { ...(run.tries || {}), [lv.n]: (lv.attempt || 0) + 1 };
    } else {
      run.status = 'over';
      run.end = round.reason;
    }
  }
  rec.livesLeft = run.lives;
  return rec;
}

const round1 = (x) => Math.round(x * 10) / 10;

// The best possible rectangle(s) of a level's record, for drawing dashed.
export const bestMarks = (rec) => rec?.bestRects || (rec?.bestRect ? [rec.bestRect] : []);

// The highest level cleared in this run (0 = none).
export const levelsCleared = (run) => run.levels.filter((l) => l.passed).reduce((m, l) => Math.max(m, l.n), 0);
