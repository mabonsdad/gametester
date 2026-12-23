// Puzzle design tools: how hard each level is (before anyone plays it), and
// how real players got on (from saved sessions).
//
// Level analysis solves many random boards of each level exactly (see
// bestRect and bestRects in board.js), so a designer can see the difficulty curve: how
// much of the board the best possible selection takes, how many ways there
// are to get it, and the "par" score for a player who finds it in a given
// share of the time.
import { createBoard } from './board.js';
import { levelSpec, timeLimitOf, variantOf, variantPuzzle } from './model.js';
import { seedFrom } from './rng.js';
import { levelPoints, scoreVars } from './scoring.js';
import { solveLevel, variantSpec } from './run.js';

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const quantile = (xs, q) => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};
export const median = (xs) => quantile(xs, 0.5);

export function analyseLevel(puzzle, n, { seeds = 40, timeFraction = 0.5, salt = 'analysis', variant = '', blastSeeds = 12 } = {}) {
  let spec = levelSpec(puzzle, n);
  if (!spec) return null;
  if (variant && puzzle.variants?.some((v) => v.id === variant)) spec = { ...spec, variant };
  spec = variantSpec(puzzle, spec);
  // (TorPEAdo solves a board once per forbidden tile: fewer boards.)
  if (variantOf(puzzle, spec).blasts) seeds = Math.min(seeds, blastSeeds);
  const timeLimitMs = timeLimitOf(puzzle, spec);
  const bests = [];
  const pcts = [];
  const pars = [];
  const targets = [];
  const ways = [];
  let live = 0;
  let variantName = '';
  const counts = {};
  for (let i = 0; i < seeds; i++) {
    // (CarROTation's tiles are worth other amounts.)
    const vp = variantPuzzle(puzzle, spec);
    const board = createBoard(vp, spec, seedFrom(salt, n, i));
    const { best: b, target, variant } = solveLevel(vp, board, spec);
    variantName = variant.name;
    live += board.live;
    for (const [k, v] of Object.entries(board.counts)) counts[k] = (counts[k] || 0) + v;
    bests.push(b.count);
    ways.push(b.ways ?? 1);
    const vars = scoreVars({ board, puzzle: vp, selected: b.count, best: b.count, timeLeftMs: timeLimitMs * timeFraction, timeLimitMs, level: n });
    pcts.push(vars.gridPct);
    // The level's target (a share of the best), as a % of the board.
    targets.push(board.live ? (100 * target) / board.live : 0);
    pars.push(levelPoints(puzzle, vars).points);
  }
  const avg = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round((v / seeds) * 10) / 10]));
  return {
    n,
    spec,
    cells: Math.round(live / seeds),
    counts: avg(counts),
    timeLimitMs,
    best: { mean: mean(bests), min: Math.min(...bests), max: Math.max(...bests) },
    bestPct: { mean: mean(pcts), p10: quantile(pcts, 0.1), min: Math.min(...pcts), max: Math.max(...pcts) },
    ways: median(ways),
    variant: spec.variant || '',
    variantName,
    targetPct: mean(targets),
    par: Math.round(mean(pars)),
  };
}

export function analyseLevels(puzzle, { from = 1, to = puzzle.levels.length + 4, ...opts } = {}) {
  const out = [];
  for (let n = from; n <= to; n++) {
    const a = analyseLevel(puzzle, n, opts);
    if (!a) break;
    out.push(a);
  }
  return out;
}

// ---------------------------------------------------------------- playtests
// sessions: saved puzzle sessions (each with session.run). Test runs (a
// designer starting part way) are left out unless includeTests.
export function playtestInsights(sessions, { includeTests = false } = {}) {
  const runs = sessions.map((s) => s.run).filter((r) => r && (includeTests || !r.test));
  const byLevel = new Map();
  for (const r of runs) {
    for (const l of r.levels || []) {
      if (!byLevel.has(l.n)) byLevel.set(l.n, []);
      byLevel.get(l.n).push(l);
    }
  }
  const levels = [...byLevel.keys()].sort((a, b) => a - b).map((n) => {
    const ls = byLevel.get(n);
    const won = ls.filter((l) => l.passed);
    const fails = {};
    for (const l of ls) if (!l.passed) fails[l.reason || 'unknown'] = (fails[l.reason || 'unknown'] || 0) + 1;
    const locks = {};
    for (const l of won) locks[l.reason || 'lift'] = (locks[l.reason || 'lift'] || 0) + 1;
    return {
      n,
      played: ls.length,
      cleared: won.length,
      clearRate: ls.length ? (100 * won.length) / ls.length : 0,
      fails,
      locks, // how cleared levels were fixed: lift | shrink | timeout
      gridPct: mean(won.map((l) => l.gridPct)),
      efficiency: mean(won.filter((l) => l.efficiency != null).map((l) => l.efficiency)),
      timePct: mean(won.map((l) => l.timePct)),
      points: mean(won.map((l) => l.points)),
      reactionMs: median(ls.map((l) => l.reactionMs).filter((x) => x != null)),
      usedMs: median(ls.map((l) => l.usedMs)),
    };
  });
  const finals = runs.filter((r) => r.status !== 'playing');
  return {
    runs: runs.length,
    finished: finals.length,
    players: new Set(runs.map((r) => r.name || '')).size,
    levelsCleared: median(finals.map((r) => (r.levels || []).filter((l) => l.passed).length)),
    bestScore: Math.max(0, ...runs.map((r) => r.total || 0)),
    medianScore: median(finals.map((r) => r.total || 0)),
    ends: finals.reduce((o, r) => ({ ...o, [r.end || 'unknown']: (o[r.end || 'unknown'] || 0) + 1 }), {}),
    levels,
  };
}
