// Points for a level, from the project's formula (a safe expr.js formula,
// the same language card games use for their scoring rules).
import { check, run } from '../expr.js';
import { roles } from './board.js';
import { DEFAULT_FORMULA } from './model.js';

// The names a scoring formula can use (shown in the editor).
export const SCORE_VARS = {
  selected: 'target tiles in the rectangle',
  cells: 'cells on the board (not counting holes)',
  targets: 'target tiles on the board',
  forbidden: 'forbidden tiles on the board',
  best: 'the most target tiles any rectangle could hold on this board',
  gridPct: 'selected as a % of the board (0-100)',
  targetPct: 'selected as a % of the target tiles (0-100)',
  bestPct: 'selected as a % of the best possible (0-100)',
  timePct: 'time left as a % of the time limit (0-100)',
  timeLeft: 'seconds left',
  timeLimit: 'the time limit in seconds',
  level: 'the level number',
};

export function scoreVars({ board, puzzle, selected, best = 0, timeLeftMs, timeLimitMs, level }) {
  const R = roles(puzzle);
  let targets = 0;
  let forbidden = 0;
  for (const c of board.cells) {
    if (R.target.has(c.tile)) targets++;
    else if (R.forbidden.has(c.tile)) forbidden++;
  }
  const pct = (a, b) => (b ? (100 * a) / b : 0);
  const left = Math.max(0, Math.min(timeLimitMs, timeLeftMs));
  return {
    selected,
    cells: board.live,
    targets,
    forbidden,
    best,
    gridPct: pct(selected, board.live),
    targetPct: pct(selected, targets),
    bestPct: pct(selected, best),
    timePct: pct(left, timeLimitMs),
    timeLeft: left / 1000,
    timeLimit: timeLimitMs / 1000,
    level,
  };
}

// -> { points, error } (a broken formula falls back to the default, and says so).
export function levelPoints(puzzle, vars) {
  const formula = puzzle.scoring?.formula || DEFAULT_FORMULA;
  try {
    const v = Number(run(formula, vars));
    return { points: Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0, error: '' };
  } catch (e) {
    return { points: Math.max(0, Math.round(run(DEFAULT_FORMULA, vars))), error: e.message };
  }
}

// An error message for a formula ('' when it is fine), checked against the names above.
export function checkFormula(src) {
  const err = check(src);
  if (err) return err;
  try {
    run(src, Object.fromEntries(Object.keys(SCORE_VARS).map((k) => [k, 1])));
    return '';
  } catch (e) { return e.message; }
}
