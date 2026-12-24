// Puzzle projects: the data model.
//
// A puzzle project is a normal project (name, description, rules, sessions,
// share links: see static/js/model.js) with kind: 'puzzle' and a `puzzle`
// block that describes the game as data:
//
//   puzzle: {
//     mechanic: 'rectSweep',            the core interaction (mechanics/)
//     mechanicOptions: { ... },         its settings
//     tiles: [{ id, name, role, icon, color, size, w, h, value, turn }]
//                                       role: target (score these) | forbidden
//                                       (touching one ends the game) | neutral;
//                                       w x h: cells it covers (a "piece" when
//                                       bigger than 1 x 1), value: what it
//                                       scores (default w x h), turn: may be
//                                       placed on its side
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
//     specials: [{ id, label, every: [4, 6], from, set: { rotate, shape, size } }]
//                                       every 4-6 levels (at random, the same
//                                       for every game) a level is different:
//                                       turned 45 degrees, a cross...
//     introduce: [{ tile, from, min, max, growEvery }]
//                                       from level `from` on, each level has
//                                       min-max of the tile (max grows by one
//                                       every growEvery levels)
//     portrait: true,                   on a tall screen, wide boards are
//                                       turned upright (taller than wide)
//     scoring: { formula },             points for a level (expr.js formula)
//     bonus: { best, streakEvery, streakBonus }
//                                       extra points for the biggest rectangle,
//                                       and for every streakEvery in a row
//                                       (streak x streakBonus)
//     progression: { perGame },         each finished game starts perGame
//                                       levels later than the one before
//     target: { share },                each level's target: at least this
//                                       share of the biggest rectangle the
//                                       solver finds (0 = no target)
//     lives: 3,                         a lost level costs a life and is
//                                       played again on a new board; the
//                                       game ends with the last life
//     variants: [{ id, name, base, every, from, mechanic, rects, blasts,
//                  timeLimitMs, revealMs, find: { count, addEvery, max },
//                  target: { share, shareTo, rampTo }, values, counts,
//                  exact, options, size, gravity, introduce }]
//                                       rule variants: puzzle types on the same
//                                       board. The base one (Greed: sPEAd) is
//                                       every level's rules unless a scheduled
//                                       one (every 3-5 levels from `from`, like
//                                       specials) takes the level, e.g.
//                                       StrategPEA: 3 rectangles in 30 s, their
//                                       union against a target that rises from
//                                       `share` to `shareTo` by level `rampTo`;
//                                       TorPEAdo: blow up `blasts` forbidden
//                                       tiles, then one rectangle; DisaPEAr
//                                       (mechanic memoryTap): `find.count`
//                                       targets among forbidden tiles, shown
//                                       for revealMs, then tap them all.
//                                       CarROTation: `values` gives tiles
//                                       other worths (peas 0, carrots 1) and
//                                       `counts` adds tiles to the plate;
//                                       ExactliPEA (`exact`): one rectangle
//                                       of exactly the number the solver
//                                       picks, `options` overriding the
//                                       mechanic's (pulling back allowed);
//                                       PEAthfinder (mechanic pathDraw): a
//                                       path from a start square to an end
//                                       one, on a plate `size` times as big,
//                                       with `introduce` bringing in tiles
//                                       on its levels (courgettes);
//                                       SlipPEAry (`gravity`): after each
//                                       rectangle its squares clear and the
//                                       tiles above slide down (`refill`:
//                                       new ones sliding in from the top).
//                                       When two scheduled variants fall on
//                                       one level, one is picked at random
//                                       (the same in every game).
//     highScores: { milestones: [] },   "quickest to N points" tables
//     look: { background, board, cell, accent, ink },
//   }
//
// Card projects have no kind (or kind: 'cards') and are unaffected.
import { normalizeProject, uid } from '../model.js';
import { MECHANICS, mechanicOf, mechanicOptions } from './mechanics/index.js';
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

// The share of the biggest rectangle there was, times the share of the time left.
export const DEFAULT_FORMULA = 'round(bestPct * timePct / 10)';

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
    surprises: ['small', 'wide', 'tall', 'shape'],
    jitter: 0, // each level up to this many cells bigger or smaller each way
  };
}

export const SURPRISES = {
  small: 'A smaller board',
  wide: 'A wide board',
  tall: 'A tall board',
  shape: 'An odd shape',
};

export const defaultBonus = () => ({ best: 0, streakEvery: 3, streakBonus: 0 });
export const defaultProgression = () => ({ perGame: 0 });
export const defaultTarget = () => ({ share: 0 });
// The rules of a level with no variant.
export const PLAIN_VARIANT = Object.freeze({ id: '', name: '', base: true, mechanic: '', rects: 1, blasts: 0, timeLimitMs: null, revealMs: 5000, find: null, target: null, every: [5, 5], from: 1, values: null, counts: null, exact: null, options: null, size: 1, gravity: false, refill: false, introduce: null });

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
    specials: [],
    introduce: [],
    portrait: true,
    scoring: { formula: DEFAULT_FORMULA },
    bonus: defaultBonus(),
    progression: defaultProgression(),
    target: defaultTarget(),
    lives: 1,
    variants: [],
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
    rotate: num(l.rotate, 0) % 360,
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
    w: clampInt(t.w, 1, 4, 1),
    h: clampInt(t.h, 1, 4, 1),
    value: t.value == null || t.value === '' ? null : Math.max(0, num(t.value, 1)),
    turn: !!t.turn,
  }));
  if (!out.tiles.some((t) => t.id === out.fill)) out.fill = (out.tiles.find((t) => t.role === 'target') || out.tiles[0]).id;
  out.mechanic = mechanicOf(out).id;
  out.mechanicOptions = mechanicOptions(out);
  out.timing = { ...base.timing, ...(pz.timing || {}) };
  out.seeds = SEED_MODES[out.seeds] ? out.seeds : 'random';
  out.levels = (Array.isArray(pz.levels) && pz.levels.length ? pz.levels : base.levels).map((l) => normalizeLevel(l, out));
  out.endless = { ...defaultEndless(), ...(pz.endless || {}) };
  out.specials = (Array.isArray(pz.specials) ? pz.specials : []).map(normalizeSpecial);
  out.introduce = (Array.isArray(pz.introduce) ? pz.introduce : []).map(normalizeIntroduce).filter((r) => out.tiles.some((t) => t.id === r.tile));
  out.portrait = pz.portrait !== false;
  out.scoring = { ...base.scoring, ...(pz.scoring || {}) };
  out.bonus = { ...defaultBonus(), ...(pz.bonus || {}) };
  for (const k of Object.keys(out.bonus)) out.bonus[k] = Math.max(0, num(out.bonus[k], 0));
  out.bonus.streakEvery = Math.max(1, Math.round(out.bonus.streakEvery) || 3);
  out.progression = { ...defaultProgression(), ...(pz.progression || {}) };
  out.progression.perGame = clampInt(out.progression.perGame, 0, 50, 0);
  out.target = { ...defaultTarget(), ...(pz.target || {}) };
  out.target.share = Math.max(0, Math.min(1, num(out.target.share, 0)));
  out.lives = clampInt(pz.lives, 1, 9, 1);
  // A bonus life for every `every` levels with 5 stars (0: none).
  out.extraLife = { every: clampInt(pz.extraLife?.every, 0, 20, 3) };
  out.variants = (Array.isArray(pz.variants) ? pz.variants : []).map(normalizeVariant);
  // New kinds of level one at a time (see scheduledVariant): after = plays of
  // the last one first (0: each on its own first level), every = its gaps
  // until then.
  const ia = clampInt(pz.newKinds?.after, 0, 20, 3);
  const ie0 = clampInt(pz.newKinds?.every?.[0], 1, 50, 2);
  out.newKinds = { after: ia, every: [ie0, Math.max(ie0, clampInt(pz.newKinds?.every?.[1], 1, 50, 3))] };
  out.highScores = { ...base.highScores, ...(pz.highScores || {}) };
  out.highScores.milestones = [...new Set((out.highScores.milestones || []).map(Number).filter((n) => n > 0))].sort((a, b) => a - b);
  out.look = { ...base.look, ...(pz.look || {}) };
  return out;
}

export function normalizeSpecial(sp = {}, i = 0) {
  const lo = clampInt(sp.every?.[0], 2, 200, 5);
  const hi = Math.max(lo, clampInt(sp.every?.[1], 2, 200, lo));
  const set = sp.set || {};
  return {
    id: String(sp.id || `special${i + 1}`),
    label: String(sp.label || ''),
    every: [lo, hi],
    from: clampInt(sp.from, 1, 1000, 1),
    set: {
      rotate: num(set.rotate, 0) % 360,
      shape: SHAPES[set.shape] ? set.shape : '',
      size: Math.max(0.3, Math.min(2, num(set.size, 1))),
    },
  };
}

export function normalizeVariant(v = {}, i = 0) {
  const lo = clampInt(v.every?.[0], 1, 200, 5);
  const hi = Math.max(lo, clampInt(v.every?.[1], 1, 200, lo));
  const T = v.target;
  const share = (x) => Math.max(0, Math.min(1, num(x, 0)));
  return {
    id: String(v.id || `variant${i + 1}`),
    name: String(v.name || v.id || `Variant ${i + 1}`),
    base: !!v.base,
    every: [lo, hi],
    from: clampInt(v.from, 1, 1000, 1),
    // '' = the puzzle's own mechanic; memoryTap = DisaPEAr; pathDraw = PEAthfinder.
    mechanic: MECHANICS[v.mechanic] ? v.mechanic : '',
    rects: clampInt(v.rects, 1, 9, 1),
    blasts: clampInt(v.blasts, 0, 5, 0),
    timeLimitMs: v.timeLimitMs == null || v.timeLimitMs === '' ? null : clampInt(v.timeLimitMs, 300, 600000, 3000),
    revealMs: clampInt(v.revealMs, 500, 60000, 5000),
    find: {
      count: clampInt(v.find?.count, 1, 100, 3),
      addEvery: clampInt(v.find?.addEvery, 0, 1000, 6),
      max: Math.max(clampInt(v.find?.count, 1, 100, 3), clampInt(v.find?.max, 1, 100, 10)),
    },
    // null: the puzzle's own target (puzzle.target).
    target: T && T.share != null && T.share !== '' ? {
      share: share(T.share),
      shareTo: T.shareTo == null || T.shareTo === '' ? null : share(T.shareTo),
      rampTo: clampInt(T.rampTo, 1, 1000, 40),
    } : null,
    // CarROTation: what tiles are worth on its levels ({ pea: 0, carrot: 1 }),
    // and tiles added to its plates ({ carrot: 6, courgette: 1 }).
    values: tileMap(v.values, 0, 1000),
    counts: tileMap(v.counts, 0, 200, true),
    // ExactliPEA: take exactly the number the solver picks, between
    // exact.min and exact.max of the biggest rectangle.
    exact: v.exact ? {
      min: share(v.exact.min ?? 0.3),
      max: Math.max(share(v.exact.min ?? 0.3), share(v.exact.max ?? 0.7)),
    } : null,
    // The mechanic's options on these levels (ExactliPEA: { lockOnShrink: false }).
    options: v.options && typeof v.options === 'object' && Object.keys(v.options).length ? { ...v.options } : null,
    // The plate's size, times the level's (PEAthfinder: smaller).
    size: Math.max(0.3, Math.min(2, num(v.size, 1))),
    // SlipPEAry: after each rectangle its squares clear and the tiles above
    // slide down (no big tiles on its plates, none turned).
    gravity: !!v.gravity,
    // (SlipPEAry: new tiles slide in from the top, as many sprouts as the plate has.)
    refill: !!v.gravity && !!v.refill,
    // Tiles brought in on its levels, like puzzle.introduce (PEAthfinder:
    // 1-2 courgettes, more later).
    introduce: Array.isArray(v.introduce) && v.introduce.length ? v.introduce.map(normalizeIntroduce).filter((r) => r.tile) : null,
  };
}

// { tileId: number } with the numbers clamped (null when empty).
function tileMap(m, lo, hi, whole = false) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(m)) {
    if (v === '' || v == null || !Number.isFinite(Number(v))) continue;
    const x = Math.max(lo, Math.min(hi, Number(v)));
    out[String(k)] = whole ? Math.round(x) : x;
  }
  return Object.keys(out).length ? out : null;
}

// The puzzle as a level's variant plays it: its tiles worth what the
// variant says (CarROTation: peas nothing, carrots 1 each). The same object
// for the same variant, so boards, solvers and mechanics agree.
const VARIANT_PUZZLES = new WeakMap();
export function variantPuzzle(puzzle, spec) {
  const v = variantOf(puzzle, spec);
  if (!v.values) return puzzle;
  let byId = VARIANT_PUZZLES.get(puzzle);
  if (!byId) VARIANT_PUZZLES.set(puzzle, (byId = new Map()));
  if (!byId.has(v.id)) {
    byId.set(v.id, { ...puzzle, tiles: puzzle.tiles.map((t) => (v.values[t.id] != null ? { ...t, value: v.values[t.id] } : t)) });
  }
  return byId.get(v.id);
}

// The rule variant a level is played with (the base one, or PLAIN_VARIANT
// when the puzzle has none).
export function variantOf(puzzle, spec) {
  const list = puzzle.variants || [];
  return list.find((v) => v.id === spec?.variant) || list.find((v) => v.base) || PLAIN_VARIANT;
}

// The scheduled variant of level n (not the base one), or null.
//
// New kinds come in one at a time, in order of `from` (puzzle.newKinds): one
// starts on its `from` level at the earliest, and only once the last one
// to start (the base one at first) has been played newKinds.after times; it
// then comes back every newKinds.every[0]-[1] levels until it has been played
// that often itself, so the player learns it before the next one. After
// that, every `every[0]`-`every[1]` levels (the gaps picked at random, the
// same for every game). With newKinds.after 0 each starts on its own `from`.
// When several are due on one level, a new one takes it, else the most
// overdue - the longest since its last level, counted in its own usual gaps
// (ties picked at random) - and the others are due again the next level,
// so none is crowded out for long and the common ones stay common.
// (Worked out level by level from 1 and kept per puzzle object.)
const PICKS = new WeakMap();
export function scheduledVariant(puzzle, n) {
  return variantSchedule(puzzle, n).picks[n] || null;
}

// The level a variant is first played on (the base one: 1), or null.
export function firstLevelOf(puzzle, id, upTo = 400) {
  const v = (puzzle.variants || []).find((x) => x.id === id);
  if (!v) return null;
  if (v.base) return 1;
  const memo = variantSchedule(puzzle, Math.max(upTo, v.from));
  return memo.first[id] ?? null;
}

function variantSchedule(puzzle, n) {
  const list = (puzzle.variants || []).filter((v) => !v.base);
  // (Worked out again when the editor changes what it depends on.)
  const key = JSON.stringify([puzzle.newKinds, list.map((v) => [v.id, v.from, v.every])]);
  let memo = PICKS.get(puzzle);
  if (!memo || memo.key !== key) {
    PICKS.set(puzzle, (memo = { key, upTo: 0, picks: [], last: {}, first: {}, count: { '': 0 }, next: {}, anchor: {}, newest: '' }));
  }
  if (!list.length) return memo;
  const I = puzzle.newKinds || { after: 0, every: [2, 3] };
  while (memo.upTo < n) {
    const m = ++memo.upTo;
    const open = memo.count[memo.newest] >= I.after;
    // A new kind; the one being learnt (its next of newKinds.after plays); the
    // ones already learnt, each on its own timetable from its last learning
    // play. (With newKinds.after 0, each is on its timetable from its `from`.)
    const fresh = I.after ? list.filter((v) => memo.first[v.id] == null && m >= v.from && open) : [];
    const learning = list.filter((v) => memo.anchor[v.id] == null && memo.first[v.id] != null && memo.next[v.id] <= m);
    const due = list.filter((v) => {
      const at = I.after ? memo.anchor[v.id] : v.from;
      return at != null && (m === at ? !I.after : m > at && isSpecialLevel({ ...v, id: `variant:${v.id}`, from: at + 1 }, m));
    });
    let pick = null;
    if (fresh.length) pick = fresh.reduce((a, b) => (b.from < a.from ? b : a));
    else if (learning.length) pick = learning[0];
    else if (due.length) {
      // (How overdue: levels since its last, over its usual gap.)
      const since = (v) => (m - (memo.last[v.id] ?? -1e9)) / ((v.every[0] + v.every[1]) / 2);
      const longest = Math.max(...due.map(since));
      const tied = due.filter((v) => since(v) === longest);
      pick = tied[makeRng(seedFrom('variant-pick', m)).int(tied.length)];
    }
    memo.picks[m] = pick;
    if (!pick) { memo.count['']++; continue; }
    if (memo.first[pick.id] == null) { memo.first[pick.id] = m; memo.newest = pick.id; }
    memo.last[pick.id] = m;
    const k = (memo.count[pick.id] = (memo.count[pick.id] || 0) + 1);
    if (!I.after || memo.anchor[pick.id] != null) continue;
    if (k >= I.after) memo.anchor[pick.id] = m;
    else memo.next[pick.id] = m + I.every[0] + makeRng(seedFrom('intro', pick.id, k)).int(I.every[1] - I.every[0] + 1);
  }
  return memo;
}

// DisaPEAr: how many targets to find on level n (counted from its first
// level, `first`, when the puzzle says).
export function findCount(variant, n, first = variant.from) {
  const f = variant.find || { count: 3, addEvery: 0, max: 3 };
  const more = f.addEvery ? Math.floor(Math.max(0, n - first) / f.addEvery) : 0;
  return Math.min(f.max, f.count + more);
}

// The share of the best a level must take: the variant's (rising from
// share to shareTo between its first level and rampTo), else the puzzle's.
export function targetShare(puzzle, spec) {
  const v = variantOf(puzzle, spec);
  const T = v.target;
  if (!T) return puzzle.target?.share || 0;
  if (T.shareTo == null || !spec?.n) return T.share;
  // (From the level it first comes on: later than `from` when new kinds come one at a time.)
  const from = Math.min(spec.n, firstLevelOf(puzzle, v.id) ?? v.from);
  const k = T.rampTo > from ? Math.max(0, Math.min(1, (spec.n - from) / (T.rampTo - from))) : 1;
  return T.share + (T.shareTo - T.share) * k;
}

export function normalizeIntroduce(r = {}) {
  const min = clampInt(r.min, 0, 50, 0);
  return {
    tile: String(r.tile || ''),
    from: clampInt(r.from, 1, 1000, 1),
    min,
    max: Math.max(min, clampInt(r.max, 0, 50, 1)),
    growEvery: clampInt(r.growEvery, 0, 1000, 0),
  };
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
// rules, growing from the last listed level; then the special levels and
// new tiles are worked in. The same n always gives the same spec (the board
// inside it depends on the game's seed).
export function levelSpec(puzzle, n) {
  const base = baseSpec(puzzle, n);
  return base && decorate(puzzle, base, n);
}

function baseSpec(puzzle, n) {
  const list = puzzle.levels;
  if (n <= list.length) return { ...list[n - 1], counts: { ...list[n - 1].counts }, n, generated: false };
  const E = puzzle.endless;
  if (!E.enabled) return null;
  const last = list[list.length - 1];
  const k = n - list.length;
  const steps = Math.floor(k / Math.max(1, E.growEvery));
  let cols = Math.min(E.maxCols, last.cols + steps * E.colsStep);
  let rows = Math.min(E.maxRows, last.rows + steps * E.rowsStep);
  let shape = last.shape;
  const rng = makeRng(seedFrom('surprise', n));
  // A little bigger or smaller each level, so sizes vary as they grow.
  if (E.jitter > 0) {
    const j = Math.round(E.jitter);
    cols = Math.max(4, Math.min(E.maxCols, cols + rng.int(2 * j + 1) - j));
    rows = Math.max(4, Math.min(E.maxRows, rows + rng.int(2 * j + 1) - j));
  }
  // Every so often, a surprise: a smaller board, a stretched one or a new shape.
  const kinds = (E.surprises || []).filter((x) => SURPRISES[x]);
  if (E.surpriseEvery > 0 && k % E.surpriseEvery === 0 && kinds.length) {
    const kind = rng.pick(kinds);
    if (kind === 'small') { cols = Math.max(5, Math.round(cols * 0.7)); rows = Math.max(5, Math.round(rows * 0.7)); }
    if (kind === 'wide') { const c = cols; cols = Math.min(E.maxCols, Math.round(rows * 1.3)); rows = Math.max(5, Math.round(c * 0.6)); }
    if (kind === 'tall') { cols = Math.max(5, Math.round(cols * 0.6)); rows = Math.min(E.maxRows, Math.round(rows * 1.3)); }
    if (kind === 'shape') shape = rng.pick(Object.keys(SHAPES).filter((x) => x !== 'rect'));
  }
  const cells = cols * rows;
  const counts = {};
  const big = new Set(puzzle.tiles.filter((t) => (t.w || 1) * (t.h || 1) > 1).map((t) => t.id));
  for (const [id, v] of Object.entries(last.counts)) {
    let c = typeof v === 'string' ? (parseFloat(v) / 100) * cells : Number(v) * (cells / (last.cols * last.rows));
    // (Big tiles keep their number: more of them come from `introduce`.)
    c = Math.round(c + (big.has(id) ? 0 : k * E.addCount));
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

// Is level n one of this special's levels? They come every `every[0]` to
// `every[1]` levels from `from`, the gaps picked at random but the same for
// every game.
export function isSpecialLevel(sp, n) {
  let at = sp.from - 1;
  for (let k = 0; at < n; k++) {
    const [lo, hi] = sp.every;
    at += lo + makeRng(seedFrom('special', sp.id, k)).int(hi - lo + 1);
    if (at === n) return true;
  }
  return false;
}

// Cells a shape keeps out of cols x rows.
function liveCount(shape, cols, rows) {
  const live = (SHAPES[shape] || SHAPES.rect).live(cols, rows);
  let n = 0;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (live(x, y)) n++;
  return n;
}

// How many of a tile level n brings in (the same for every game).
export function introduced(rule, n) {
  if (n < rule.from) return 0;
  const max = rule.max + (rule.growEvery ? Math.floor((n - rule.from) / rule.growEvery) : 0);
  const c = rule.min + makeRng(seedFrom('introduce', rule.tile, n)).int(max - rule.min + 1);
  // (The first level it can appear on always has one, so it gets noticed.)
  return n === rule.from ? Math.max(1, c) : c;
}

function decorate(puzzle, spec, n) {
  const out = { ...spec, n, rotate: spec.rotate || 0, special: [] };
  const v = scheduledVariant(puzzle, n) || (puzzle.variants || []).find((x) => x.base);
  out.variant = v ? v.id : '';
  const big = new Set(puzzle.tiles.filter((t) => (t.w || 1) * (t.h || 1) > 1).map((t) => t.id));
  const labels = [];
  for (const sp of puzzle.specials || []) {
    if (!isSpecialLevel(sp, n)) continue;
    out.special.push(sp.id);
    if (sp.label) labels.push(sp.label);
    const before = out.mask ? null : liveCount(out.shape, out.cols, out.rows);
    if (sp.set.size !== 1) {
      out.cols = Math.max(4, Math.round(out.cols * sp.set.size));
      out.rows = Math.max(4, Math.round(out.rows * sp.set.size));
      out.mask = null;
    }
    if (sp.set.shape) { out.shape = sp.set.shape; out.mask = null; }
    if (sp.set.rotate) out.rotate = (out.rotate + sp.set.rotate) % 360;
    // Fewer cells, so fewer special tiles: the board stays as crowded.
    if (before && !out.mask) {
      const k = liveCount(out.shape, out.cols, out.rows) / before;
      if (k !== 1) {
        out.counts = { ...out.counts };
        for (const [id, v] of Object.entries(out.counts)) {
          if (typeof v === 'number' && !big.has(id)) out.counts[id] = Math.max(v ? 1 : 0, Math.round(v * k));
        }
      }
    }
  }
  if (labels.length) out.name = [out.name, ...labels].filter(Boolean).join(' · ');
  for (const r of puzzle.introduce || []) {
    const c = introduced(r, n);
    if (c) out.counts = { ...out.counts, [r.tile]: (Number(out.counts[r.tile]) || 0) + c };
  }
  return out;
}

// A spec turned on its side (columns become rows), for tall screens.
export function uprightSpec(spec) {
  if (!spec || spec.cols <= spec.rows) return spec;
  const mask = spec.mask ? Array.from({ length: spec.cols }, (_, x) => spec.mask.map((row) => row[x] ?? '.').join('')) : null;
  return { ...spec, cols: spec.rows, rows: spec.cols, mask, upright: true };
}

// (A variant's own time limit comes first: StrategPEA's 30 s on any level.)
export const timeLimitOf = (puzzle, spec) => variantOf(puzzle, spec).timeLimitMs ?? spec?.timeLimitMs ?? puzzle.timing.timeLimitMs;

// The seed for a game: random, the project's fixed seed, or today's.
export function gameSeed(puzzle, { now = Date.now(), random = Math.random } = {}) {
  if (puzzle.seeds === 'fixed') return seedFrom('fixed', puzzle.seed);
  if (puzzle.seeds === 'daily') return seedFrom('daily', puzzle.seed, new Date(now).toISOString().slice(0, 10));
  return (random() * 2 ** 32) >>> 0;
}

// The board seed for level n of a game.
export const levelSeed = (gameSeedValue, n) => seedFrom(gameSeedValue, 'level', n);
