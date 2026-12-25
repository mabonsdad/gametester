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
// CarROTation (values) changes what tiles are worth (only carrots count);
// ExactliPEA (exact) asks one rectangle of exactly the number the solver
// picks; PEAthfinder (mechanic pathDraw) asks a path from a start square to
// an end one, holding at least a share of the longest the solver finds;
// SlipPEAry (gravity) asks several rectangles, the plate sliding down after
// each, against the most the solver finds one after another.
//
// Stars (rating.js): each cleared level gets 1-5 for how close it came to
// the best, and the game (run.rating) 1-5 for the mean over every try. Each
// 5-star level in a row earns a third of a bonus life (puzzle.extraLife.every:
// 3); a level with fewer stars, or a lost one, starts the count again.
//
// A level cleared with fewer than 5 stars can be played again for more
// (retryLevel), on a new board: its first score is taken off and the new
// one counts instead (falling short costs a life, as any level). Both
// streaks start again from that level, so a retry can begin a new run of 5
// stars but never carries on the one before.
//
// Bonuses (puzzle.bonus): taking the most there was to take on a level
// scores bonus.best, and every streakEvery such levels in a row scores
// streakBonus x the streak (3 in a row +30, 6 in a row +60...).
//
// "Play time" (run.playMs) adds up the time spent on each level, from "Go"
// to the rectangle being fixed; the countdowns and score screens are not
// counted. run.reach records the play time at which the total first reached
// each high-score milestone (the "quickest to N points" tables).
import { bestBlast, bestPath, bestRect, bestRects, bestSlip, createBoard, exactTarget, pathEnds, roles, tileDefs } from './board.js';
import { MECHANICS, mechanicOf } from './mechanics/index.js';
import { findCount, firstLevelOf, introduced, levelSeed, levelSpec, targetShare, timeLimitOf, uprightSpec, variantOf, variantPuzzle } from './model.js';
import { makeRng, seedFrom } from './rng.js';
import { levelPoints, scoreVars } from './scoring.js';
import { gameRating, levelGrade, starsFor } from './rating.js';

// variant: play every level with this rule variant (a designer's test).
// practice: a few rounds of one kind of level ({ variant, rounds }), from the
// level where it first comes in the game: each round is a level, cleared or
// not (no lives lost), and the run ends after the last. A test run.
export function createRun(project, { seed, name = '', startLevel = 1, now = Date.now(), test = false, variant = '', practice = null } = {}) {
  const P = project.puzzle;
  if (practice) {
    variant = practice.variant;
    startLevel = firstLevelOf(P, variant) || 1;
    test = true;
  }
  return {
    variant: variant || undefined,
    practice: practice ? { variant, rounds: practice.rounds || 3 } : undefined,
    seed: seed >>> 0,
    name,
    startLevel,
    test, // a designer's test run (started part way, or one level): kept off the high scores
    level: startLevel,
    total: 0,
    status: 'playing',
    end: null, // why it ended: forbidden | timeout | empty | short | complete | quit
    lives: project.puzzle.lives || 1,
    lifeParts: 0, // towards a bonus life (5-star levels)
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
  // (The puzzle as the variant plays it: CarROTation's tiles are worth other amounts.)
  const VP = variantPuzzle(P, spec);
  const board = createBoard(VP, spec, seed);
  return {
    n, spec, seed, board, attempt, puzzle: VP,
    retry: run.retry === n || undefined,
    ...solveLevel(VP, board, spec),
    timeLimitMs: timeLimitOf(P, spec),
    countdownMs: P.timing.countdownMs,
  };
}

// A level's spec as its variant plays it: DisaPEAr's plate is all forbidden
// tiles (the first one-cell kind) but a few targets (the filler), no big
// tiles; a variant's size makes the plate bigger or smaller (PEAthfinder's
// is smaller, with as crowded a plate), and its counts add tiles
// (CarROTation's carrots). (Done once: the spec is marked `varied`.)
export function variantSpec(puzzle, spec) {
  if (!spec || spec.varied) return spec;
  const v = variantOf(puzzle, spec);
  const defs = tileDefs(puzzle);
  if (v.mechanic === 'memoryTap') {
    const R = roles(puzzle);
    const bg = puzzle.tiles.find((t) => R.forbidden.has(t.id) && !defs[t.id].multi);
    if (!bg || spec.fill) return spec;
    return { ...spec, fill: bg.id, counts: { [puzzle.fill]: findCount(v, spec.n || 1, Math.min(spec.n || 1, firstLevelOf(puzzle, v.id) ?? v.from)) }, placement: 'random', varied: true };
  }
  if ((v.size || 1) === 1 && !v.counts && !v.gravity && !v.introduce) return spec;
  const out = { ...spec, counts: { ...spec.counts }, varied: true };
  // SlipPEAry: no big tiles (they can't slide), and never turned.
  if (v.gravity) {
    out.rotate = 0;
    // (New tiles slide in from the top as the plate slides down.)
    if (v.refill) out.refill = true;
    for (const id of Object.keys(out.counts)) if (defs[id]?.multi) out.counts[id] = 0;
  }
  if ((v.size || 1) !== 1) {
    out.cols = Math.max(5, Math.round(spec.cols * v.size));
    out.rows = Math.max(5, Math.round(spec.rows * v.size));
    out.mask = null;
    const k = (out.cols * out.rows) / (spec.cols * spec.rows);
    for (const [id, c] of Object.entries(out.counts)) {
      if (typeof c === 'number' && !defs[id]?.multi) out.counts[id] = Math.max(c ? 1 : 0, Math.round(c * k));
    }
  }
  for (const [id, c] of Object.entries(v.counts || {})) {
    if (defs[id]) out.counts[id] = (Number(out.counts[id]) || 0) + c;
  }
  // (PEAthfinder's courgettes: from its first level, more later.)
  for (const r of v.introduce || []) {
    const c = defs[r.tile] ? introduced({ ...r, tile: `${v.id}:${r.tile}` }, spec.n || 1) : 0;
    if (c) out.counts[r.tile] = (Number(out.counts[r.tile]) || 0) + c;
  }
  return out;
}

// What a level asks on this board: its variant, the rectangles it takes,
// the best the solver finds (best.count; best.rects with several) and the
// target.
//
// kind: sweep | memory | exact | path. meterMax: what the meter's 100% is
// (the plate, or the best when the level counts something else).
export function solveLevel(puzzle, board, spec) {
  const variant = variantOf(puzzle, spec);
  if (variant.mechanic === 'memoryTap') {
    // Every target must be found.
    const count = mechanicOf({ mechanic: 'memoryTap' }).start(board, puzzle, {}).need;
    return { variant, kind: 'memory', rects: 1, blasts: 0, best: { count }, share: 1, target: count, revealMs: variant.revealMs, meterMax: count };
  }
  if (variant.mechanic === 'pathDraw') {
    // From a start square near one end to an end square near the other.
    const rng = makeRng(seedFrom(board.seed, 'path'));
    const ends = pathEnds(board, puzzle, rng) || { start: null, end: null };
    const best = bestPath(board, puzzle, ends.start, ends.end, { rng });
    const share = targetShare(puzzle, spec);
    return { variant, kind: 'path', rects: 1, blasts: 0, best, share, target: targetFor(puzzle, best.count, share), ends, meterMax: best.count };
  }
  if (variant.exact) {
    // A number one rectangle can take, the same for the same board.
    const best = exactTarget(board, puzzle, { ...variant.exact, rng: makeRng(seedFrom(board.seed, 'exact')) });
    return { variant, kind: 'exact', rects: 1, blasts: 0, best, share: 1, target: best.count, exact: best.count, meterMax: best.count };
  }
  const rects = variant.rects || 1;
  if (variant.gravity) {
    // One after another, the plate sliding down after each.
    const best = bestSlip(board, puzzle, rects);
    const share = targetShare(puzzle, spec);
    return { variant, kind: 'slip', rects, blasts: 0, best, share, target: targetFor(puzzle, best.count, share), meterMax: best.count };
  }
  const blasts = rects === 1 ? variant.blasts || 0 : 0;
  const best = rects > 1 ? bestRects(board, puzzle, rects) : blasts ? bestBlast(board, puzzle) : bestRect(board, puzzle);
  const share = targetShare(puzzle, spec);
  // (CarROTation counts carrots, not squares: the meter is out of the best.)
  return { variant, kind: 'sweep', rects, blasts, best, share, target: targetFor(puzzle, best.count, share), meterMax: variant.values ? best.count : board.live };
}

// The least a level's selection must hold: a share of the best (rounded up).
export function targetFor(puzzle, best, share = puzzle.target?.share || 0) {
  return share > 0 && best > 0 ? Math.max(1, Math.ceil(best * share - 1e-9)) : 0;
}

export function startRound(project, lv) {
  const P = project.puzzle;
  const m = MECHANICS[lv.variant?.mechanic] || mechanicOf(P);
  return m.start(lv.board, lv.puzzle || P, {
    ...P.mechanicOptions, ...(lv.variant?.options || {}),
    target: lv.target || 0, rects: lv.rects || 1, blasts: lv.blasts || 0, exact: lv.exact || 0, gravity: lv.kind === 'slip',
    start: lv.ends?.start, end: lv.ends?.end,
  });
}

export function finishLevel(project, run, lv, round, { usedMs = 0, reactionMs = null, path = null } = {}) {
  const P = project.puzzle;
  const passed = round.phase === 'locked';
  const timeLeftMs = Math.max(0, lv.timeLimitMs - usedMs);
  const vars = scoreVars({ board: lv.board, puzzle: lv.puzzle || P, selected: passed ? round.selected : 0, best: lv.best.count, timeLeftMs, timeLimitMs: lv.timeLimitMs, level: lv.n });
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
    retry: lv.retry || undefined,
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
      special: lv.spec.special || [], upright: !!lv.spec.upright, variant: lv.spec.variant || '', fill: lv.spec.fill || undefined, varied: lv.spec.varied || undefined,
      refill: lv.spec.refill || undefined,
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
    exact: lv.exact || undefined,
    ends: lv.ends ? { ...lv.ends } : undefined,
    route: round.route ? [...round.route] : undefined,
    bestRoute: lv.best.route ? [...lv.best.route] : undefined,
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
  rec.round = run.practice ? run.levels.length : undefined;
  if (run.practice) {
    // Practice: on to the next round, cleared or not; the last ends it.
    if (passed) run.total += points + bonus.total;
    run.level = lv.n + 1;
    if (run.levels.length >= run.practice.rounds || !levelSpec(P, run.level)) { run.status = 'complete'; run.end = 'practice'; }
  } else if (passed) {
    run.total += points + bonus.total;
    run.retry = undefined;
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
  // Stars: this level's (when cleared) and the game's so far (every try).
  rec.kind = lv.kind || 'sweep';
  rec.grade = Math.round(levelGrade(rec, rec.kind) * 10) / 10;
  if (passed) rec.stars = starsFor(rec.grade);
  run.rating = gameRating(run.levels.filter((l) => !l.retried));
  // A part of a bonus life for 5 stars (puzzle.extraLife: a whole one every
  // `every` such levels). Not in practice.
  const every = P.extraLife?.every || 0;
  if (every && !run.practice) {
    if (rec.stars === 5) {
      run.lifeParts = (run.lifeParts || 0) + 1;
      if (run.lifeParts >= every) { run.lifeParts = 0; run.lives += 1; rec.extraLife = true; }
      rec.lifeParts = run.lifeParts;
      rec.livesLeft = run.lives;
    } else {
      if (run.lifeParts) rec.lifePartsLost = run.lifeParts;
      run.lifeParts = 0;
    }
  }
  return rec;
}

// Can the level just cleared be played again for more stars? (Not in
// practice, not after the last level, and only below 5 stars.)
export function canRetry(run, rec = run.levels[run.levels.length - 1]) {
  return !!rec && rec === run.levels[run.levels.length - 1] && !run.practice && run.status === 'playing'
    && rec.passed && rec.stars < 5 && run.level === rec.n + 1;
}

// Play the level just cleared again, on a new board: its score comes off
// (the new try's counts instead) and both streaks start again.
export function retryLevel(project, run) {
  const rec = run.levels[run.levels.length - 1];
  if (!canRetry(run, rec)) return false;
  rec.retried = true;
  run.total = rec.totalBefore;
  for (const m of Object.keys(run.reach || {})) if (run.total < Number(m)) delete run.reach[m];
  run.level = rec.n;
  run.retry = rec.n;
  run.tries = { ...(run.tries || {}), [rec.n]: (run.tries?.[rec.n] || 0) + 1 };
  run.retries = (run.retries || 0) + 1;
  run.streak = 0;
  run.lifeParts = 0;
  run.rating = gameRating(run.levels.filter((l) => !l.retried));
  return true;
}

const round1 = (x) => Math.round(x * 10) / 10;

// The best possible rectangle(s) of a level's record, for drawing dashed.
export const bestMarks = (rec) => rec?.bestRects || (rec?.bestRect ? [rec.bestRect] : []);

// The highest level cleared in this run (0 = none).
export const levelsCleared = (run) => run.levels.filter((l) => l.passed).reduce((m, l) => Math.max(m, l.n), 0);
