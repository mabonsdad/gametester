// Puzzle projects: the data model.
//
// A puzzle project is a normal project (name, description, rules, sessions,
// share links: see static/js/model.js) with kind: 'puzzle' and a `puzzle`
// block that describes the game as data:
//
//   puzzle: {
//     mechanic: 'rectSweep',            the core interaction (mechanics/)
//     mechanicOptions: { ... },         its settings
//     tiles: [{ id, name, role, icon, color, size }]
//                                       role: target (score these) | forbidden
//                                       (touching one ends the game) | neutral
//     fill: 'pea',                      the tile every cell starts as
//     timing: { countdownMs, timeLimitMs },
//     seeds: 'random' | 'fixed' | 'daily', seed,
//                                       random: new boards each game; fixed:
//                                       the same boards for everyone (fair
//                                       races); daily: the same for everyone
//                                       today
//     levels: [{ name, cols, rows, shape, mask, counts: { sprout: 4 | '6%' },
//                placement, vary: { size, hue, light }, timeLimitMs }],
//     endless: { ... },                 how levels carry on after the list
//     scoring: { formula },             points for a level (expr.js formula)
//     highScores: { milestones: [] },   "quickest to N points" tables
//     look: { background, board, cell, accent, ink },
//   }
//
// Card projects have no kind (or kind: 'cards') and are unaffected.
import { normalizeProject, uid } from '../model.js';
import { mechanicOf, mechanicOptions } from './mechanics/index.js';
import { makeRng, seedFrom } from './rng.js';
import { PLACEMENTS, SHAPES } from './board.js';

export const isPuzzle = (project) => project?.kind === 'puzzle';

export const ROLES = {
  target: 'Target: select these to score',
  forbidden: 'Forbidden: selecting one ends the game',
  neutral: 'Neutral: no effect',
};

export const SEED_MODES = {
  random: 'New boards every game',
  fixed: 'The same boards for everyone (fair races)',
  daily: 'The same boards for everyone, changing each day',
};

export const DEFAULT_FORMULA = 'round(gridPct * timePct / 10)';

export function defaultEndless() {
  return {
    enabled: true,
    growEvery: 2, // levels per step up in size
    colsStep: 1,
    rowsStep: 1,
    maxCols: 18,
    maxRows: 22,
    addCount: 1, // more of each special tile per level
    maxDensity: 0.22, // never more than this share of the board special
    varySizeStep: 0.02,
    maxVarySize: 0.4,
    varyHueStep: 2,
    maxVaryHue: 40,
    timeStepMs: 0, // less time per level
    minTimeMs: 1500,
    surpriseEvery: 4, // every Nth level: a smaller board or an odd shape (0 = never)
  };
}

export function defaultPuzzle() {
  return {
    mechanic: 'rectSweep',
    mechanicOptions: {},
    tiles: [
      { id: 'good', name: 'Good', role: 'target', icon: 'dot', color: '#5fbf4a', size: 0.6, emoji: '' },
      { id: 'bad', name: 'Bad', role: 'forbidden', icon: 'cross', color: '#d9534f', size: 0.7, emoji: '' },
    ],
    fill: 'good',
    timing: { countdownMs: 3000, timeLimitMs: 3000 },
    seeds: 'random',
    seed: 1,
    levels: [{ name: '', cols: 8, rows: 10, shape: 'rect', mask: null, counts: { bad: 4 }, placement: 'random', vary: { size: 0, hue: 0, light: 0 }, timeLimitMs: null }],
    endless: defaultEndless(),
    scoring: { formula: DEFAULT_FORMULA },
    highScores: { milestones: [250, 500, 1000, 2000] },
    look: { background: '#17211b', board: '#f4f1e6', cell: '#e7e1cc', accent: '#ffcf4a', ink: '#f4f1e6' },
  };
}

export function blankLevel(puzzle) {
  const last = puzzle.levels[puzzle.levels.length - 1];
  return normalizeLevel(last ? JSON.parse(JSON.stringify({ ...last, name: '' })) : {}, puzzle);
}

export function normalizeLevel(l = {}, puzzle) {
  const counts = {};
  for (const t of puzzle?.tiles || []) {
    if (t.id === puzzle.fill) continue;
    const v = l.counts?.[t.id];
    counts[t.id] = typeof v === 'string' && /%\s*$/.test(v) ? v.trim() : Math.max(0, Math.round(Number(v) || 0));
  }
  return {
    name: String(l.name || ''),
    cols: clampInt(l.cols, 2, 60, 8),
    rows: clampInt(l.rows, 2, 60, 10),
    shape: SHAPES[l.shape] ? l.shape : 'rect',
    mask: Array.isArray(l.mask) && l.mask.length ? l.mask.map(String) : null,
    counts,
    placement: PLACEMENTS[l.placement] ? l.placement : 'random',
    vary: { size: num(l.vary?.size, 0), hue: num(l.vary?.hue, 0), light: num(l.vary?.light, 0) },
    timeLimitMs: l.timeLimitMs == null || l.timeLimitMs === '' ? null : clampInt(l.timeLimitMs, 300, 120000, 3000),
  };
}

const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
const clampInt = (v, lo, hi, d) => Math.max(lo, Math.min(hi, Math.round(num(v, d))));

export function normalizePuzzle(pz = {}) {
  const base = defaultPuzzle();
  const out = { ...base, ...pz };
  out.tiles = (Array.isArray(pz.tiles) && pz.tiles.length ? pz.tiles : base.tiles).map((t, i) => ({
    id: String(t.id || `t${i + 1}`),
    name: String(t.name || t.id || `Tile ${i + 1}`),
    role: ROLES[t.role] ? t.role : 'neutral',
    icon: String(t.icon || 'dot'),
    emoji: String(t.emoji || ''),
    color: /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#888888',
    size: Math.max(0.2, Math.min(1, num(t.size, 0.6))),
  }));
  if (!out.tiles.some((t) => t.id === out.fill)) out.fill = (out.tiles.find((t) => t.role === 'target') || out.tiles[0]).id;
  out.mechanic = mechanicOf(out).id;
  out.mechanicOptions = mechanicOptions(out);
  out.timing = { ...base.timing, ...(pz.timing || {}) };
  out.seeds = SEED_MODES[out.seeds] ? out.seeds : 'random';
  out.levels = (Array.isArray(pz.levels) && pz.levels.length ? pz.levels : base.levels).map((l) => normalizeLevel(l, out));
  out.endless = { ...defaultEndless(), ...(pz.endless || {}) };
  out.scoring = { ...base.scoring, ...(pz.scoring || {}) };
  out.highScores = { ...base.highScores, ...(pz.highScores || {}) };
  out.highScores.milestones = [...new Set((out.highScores.milestones || []).map(Number).filter((n) => n > 0))].sort((a, b) => a - b);
  out.look = { ...base.look, ...(pz.look || {}) };
  return out;
}

// A full puzzle project (the card project's fields too, so every existing
// tool - storage, sessions, share links - works with it unchanged).
export function normalizePuzzleProject(p) {
  const out = normalizeProject(p);
  out.kind = 'puzzle';
  out.players = { min: 1, max: 1, default: 1 };
  out.puzzle = normalizePuzzle(p.puzzle);
  return out;
}

export function blankPuzzleProject(name = 'Untitled puzzle') {
  return normalizePuzzleProject({ id: uid('p_'), name, kind: 'puzzle', created: Date.now(), updated: Date.now(), puzzle: defaultPuzzle(), cards: [] });
}

// ---------------------------------------------------------------- levels
// The spec of level n (1-based): from the list, then made up by the endless
// rules, growing from the last listed level. The same n always gives the
// same spec (the board inside it depends on the game's seed).
export function levelSpec(puzzle, n) {
  const list = puzzle.levels;
  if (n <= list.length) return { ...list[n - 1], n, generated: false };
  const E = puzzle.endless;
  if (!E.enabled) return null;
  const last = list[list.length - 1];
  const k = n - list.length;
  const steps = Math.floor(k / Math.max(1, E.growEvery));
  let cols = Math.min(E.maxCols, last.cols + steps * E.colsStep);
  let rows = Math.min(E.maxRows, last.rows + steps * E.rowsStep);
  let shape = last.shape;
  // Every so often, a surprise: a smaller board, a stretched one or a new shape.
  const rng = makeRng(seedFrom('surprise', n));
  if (E.surpriseEvery > 0 && k % E.surpriseEvery === 0) {
    const kind = rng.pick(['small', 'wide', 'tall', 'shape']);
    if (kind === 'small') { cols = Math.max(5, Math.round(cols * 0.7)); rows = Math.max(5, Math.round(rows * 0.7)); }
    if (kind === 'wide') { const c = cols; cols = Math.min(E.maxCols, Math.round(rows * 1.3)); rows = Math.max(5, Math.round(c * 0.6)); }
    if (kind === 'tall') { cols = Math.max(5, Math.round(cols * 0.6)); rows = Math.min(E.maxRows, Math.round(rows * 1.3)); }
    if (kind === 'shape') shape = rng.pick(Object.keys(SHAPES).filter((s) => s !== 'rect'));
  }
  const cells = cols * rows;
  const counts = {};
  for (const [id, v] of Object.entries(last.counts)) {
    let c = typeof v === 'string' ? (parseFloat(v) / 100) * cells : Number(v) * (cells / (last.cols * last.rows));
    c = Math.round(c + k * E.addCount);
    counts[id] = Math.min(Math.floor(E.maxDensity * cells), c);
  }
  const time = (last.timeLimitMs ?? puzzle.timing.timeLimitMs) - k * (E.timeStepMs || 0);
  return {
    name: '', cols, rows, shape, mask: null, counts, placement: last.placement,
    vary: {
      size: Math.min(E.maxVarySize, last.vary.size + k * E.varySizeStep),
      hue: Math.min(E.maxVaryHue, last.vary.hue + k * E.varyHueStep),
      light: last.vary.light,
    },
    timeLimitMs: last.timeLimitMs == null && !E.timeStepMs ? null : Math.max(E.minTimeMs, time),
    n,
    generated: true,
  };
}

export const timeLimitOf = (puzzle, spec) => spec?.timeLimitMs ?? puzzle.timing.timeLimitMs;

// The seed for a game: random, the project's fixed seed, or today's.
export function gameSeed(puzzle, { now = Date.now(), random = Math.random } = {}) {
  if (puzzle.seeds === 'fixed') return seedFrom('fixed', puzzle.seed);
  if (puzzle.seeds === 'daily') return seedFrom('daily', puzzle.seed, new Date(now).toISOString().slice(0, 10));
  return (random() * 2 ** 32) >>> 0;
}

// The board seed for level n of a game.
export const levelSeed = (gameSeedValue, n) => seedFrom(gameSeedValue, 'level', n);
