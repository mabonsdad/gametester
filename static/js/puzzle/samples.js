// Sample puzzle games.
import { uid } from '../model.js';
import { normalizePuzzleProject } from './model.js';

// Greed: sweep up as many peas as you can in one drag, before the time runs
// out, without touching a Brussels sprout.
export function greedProject() {
  const L = (cols, rows, sprouts, extra = {}) => ({ cols, rows, counts: { sprout: sprouts }, placement: 'random', ...extra });
  const p = {
    id: uid('p_'),
    kind: 'puzzle',
    name: 'Greed',
    description: 'A speed puzzle: in one quick drag, sweep up as many peas as you can without touching a Brussels sprout.',
    created: Date.now(),
    updated: Date.now(),
    cards: [],
    rules: {
      intro: 'Your plate is full of peas. You want them all, as fast as you can, but there are Brussels sprouts hiding among them. You have 3 lives.',
      overview: 'Press on a pea and drag. A rectangle grows from where you pressed to your finger, in any direction, and takes every square it reaches into. Lift your finger to keep it. If you pull back and the rectangle would get smaller, it is kept as it was.',
      objective: 'There are eight kinds of level, and the card before each one says which. sPEAd: take as much of the plate as you can in one drag, in 3.5 seconds; each level sets a target, at least two thirds of the most you could take, and a Brussels sprout in the rectangle loses the level. StrategPEA: draw 3 rectangles in 28 seconds; together they must reach the target (a square inside two of them counts once). TorPEAdo: tap a sprout to blow it up, then drag one rectangle, in 10 seconds; get close to the best there is. DisaPEAr: the plate is all sprouts but a few peas; remember where the peas are before they hide, then tap every one in 10 seconds. PEAthfinder: on a smaller plate, drag a path from the ring to the flag through side-by-side squares, never onto a sprout or a courgette or through a square twice, in 25 seconds; the flag opens once your path reaches the target. SlipPEAry (later on): draw 3 rectangles one after another in 30 seconds; after each one its squares are cleared, everything above slides down and new peas and sprouts slide in at the top, so plan for the plate to come. ExactliPEA (now and then, later on): one rectangle of exactly the number of peas on the card, in 15 seconds; you can pull back to take fewer. CarROTation (later on): only carrots count; catch as many as you can in one rectangle, in 10 seconds. Later on come big peas (worth 8 squares), carrots (worth 9), giant sprouts and courgettes: a big one is taken once your rectangle covers more than 30% of it.',
      scoring: 'Your level score is how close you came to the biggest rectangle there was, times the share of the time you had left. Take the biggest rectangle there was for a bonus 10 points; do it three levels in a row for 30 more, six in a row for 60 more, and so on. The levels get bigger, with more sprouts, and some plates are turned or cross-shaped.',
      endGame: 'You lose a life if you take or tap a sprout, run out of time (on StrategPEA levels: before your third rectangle; on DisaPEAr levels: before you find every pea; on PEAthfinder levels: before you reach the flag), fall short of the target or miss the exact number, and then try that level again on a new plate. When your last life is gone the game ends, and you keep your score. Three levels in a row with 5 stars give you a bonus life. A level cleared with fewer than 5 stars can be played again on a new plate: the new score replaces the old one, and a new run of 5 stars can start from there. Each game you finish starts one level further on.',
      turnRules: '',
      setup: '',
      turnEnd: '',
      aiHints: '',
    },
    puzzle: {
      mechanic: 'rectSweep',
      mechanicOptions: { lockOnShrink: true, shrinkTolerance: 0.5, onTimeout: 'fail', minCells: 1, pieceThreshold: 0.3 },
      tiles: [
        { id: 'pea', name: 'Pea', role: 'target', icon: 'pea', color: '#6cc24a', size: 0.56 },
        { id: 'sprout', name: 'Brussels sprout', role: 'forbidden', icon: 'sprout', color: '#4e8c2e', size: 0.74 },
        // Big tiles (brought in by `introduce` below).
        { id: 'bigpea', name: 'Big pea', role: 'target', icon: 'pea', color: '#79c94f', size: 0.7, w: 2, h: 2, value: 8 },
        { id: 'bigsprout', name: 'Giant sprout', role: 'forbidden', icon: 'sprout', color: '#4e8c2e', size: 0.8, w: 2, h: 2 },
        { id: 'carrot', name: 'Carrot', role: 'target', icon: 'carrot', color: '#f0892a', size: 0.62, w: 3, h: 1, value: 9, turn: true },
        { id: 'courgette', name: 'Courgette', role: 'forbidden', icon: 'courgette', color: '#3f7f34', size: 0.66, w: 3, h: 1, turn: true },
      ],
      fill: 'pea',
      timing: { countdownMs: 3000, timeLimitMs: 3500 },
      seeds: 'random',
      seed: 1,
      // Between 8 x 12 and 12 x 10 to start with; sometimes smaller, or an odd shape.
      levels: [
        L(8, 12, 3),
        L(9, 10, 3),
        L(10, 10, 3),
        L(9, 12, 4),
        L(12, 8, 3, { name: 'Long plate' }),
        L(10, 12, 4, { vary: { size: 0.1, hue: 0, light: 0 } }),
        L(11, 10, 4, { vary: { size: 0.15, hue: 0, light: 0 } }),
        L(8, 9, 3, { name: 'Side plate', vary: { size: 0.15, hue: 10, light: 0 } }),
        L(12, 10, 5, { vary: { size: 0.2, hue: 15, light: 4 } }),
        L(12, 10, 5, { placement: 'even', vary: { size: 0.25, hue: 20, light: 6 } }),
      ],
      // Sprouts: about one more every 10 levels (and in step with the board's
      // size), never more than 10% of the plate; the plate's shapes make it harder.
      // Slowly bigger boards (so smaller squares), a cell bigger or smaller
      // each way from level to level, and now and then a surprise size.
      endless: {
        enabled: true, growEvery: 3, colsStep: 1, rowsStep: 1, maxCols: 16, maxRows: 22,
        addCount: 0.1, maxDensity: 0.1, varySizeStep: 0.02, maxVarySize: 0.4, varyHueStep: 2, maxVaryHue: 40,
        timeStepMs: 0, minTimeMs: 1500, surpriseEvery: 4, surprises: ['small', 'wide', 'tall'], jitter: 1,
      },
      // Every 4-6 levels a diagonal plate (a little smaller, as it takes more
      // room turned), and every 7-9 a fat cross.
      specials: [
        { id: 'diagonal', label: 'Diagonal', every: [4, 6], set: { rotate: 45, size: 0.8 } },
        { id: 'cross', label: 'Fat cross', every: [7, 9], set: { shape: 'cross' } },
      ],
      introduce: [
        { tile: 'bigpea', from: 21, min: 0, max: 1, growEvery: 15 },
        { tile: 'bigsprout', from: 21, min: 0, max: 1, growEvery: 15 },
        { tile: 'carrot', from: 31, min: 0, max: 1, growEvery: 15 },
        { tile: 'courgette', from: 40, min: 0, max: 1, growEvery: 15 },
      ],
      portrait: true,
      // How close to the biggest rectangle there was x the share of time left.
      scoring: { formula: 'round(bestPct * timePct / 10)' },
      bonus: { best: 10, streakEvery: 3, streakBonus: 10 },
      progression: { perGame: 1 },
      // Each level: take at least two thirds of the most there was to take.
      target: { share: 2 / 3 },
      lives: 3,
      // A bonus life for 3 levels in a row with 5 stars.
      extraLife: { every: 3 },
      // New kinds of level one at a time: each waits until the last one has
      // been played 3 times, and comes every 2-3 levels until it has been
      // too (first levels 4, 9, 15, 21, 26, 33 and 39 below, not their
      // `from` levels; then each on its own gaps).
      newKinds: { after: 3, every: [2, 3] },
      // Rule variants: the same plates, different puzzles, mixed in. sPEAd is
      // the usual one. ("level 3" below: the earliest it can come.)
      // * StrategPEA (level 3, then every 4-6): 3 rectangles in 28 s, together
      //   at least a share of the most 3 could take, from 60% (two good
      //   rectangles will do) to 90% by level 40 (the two best and most of
      //   the third).
      // * TorPEAdo (level 5, then every 4-7): blow up one sprout, then one
      //   rectangle in 10 s, close to the best there is (85%, then 95%).
      // * DisaPEAr (level 7, then every 5-8): all sprouts but 3 peas (one
      //   more every 6 levels, up to 10), shown for 5 s; then tap them all
      //   in 10 s.
      // * PEAthfinder (level 4, then every 3-5): a plate 70% the size; a path
      //   from the ring to the flag in 25 s, at least half the longest path
      //   the solver finds, rising to 65% by level 40.
      //   Courgettes on its plates from the first: 1-2, one more possible
      //   every 20 levels.
      // * SlipPEAry (level 10, then every 4-6): 3 rectangles in 30 s, one
      //   after another; after each its squares clear and the tiles above
      //   slide down (sprouts too), new peas and sprouts sliding in at the
      //   top (sprouts as often as on the plate). At least 60% of the most
      //   the solver finds that way, 85% by level 50.
      // * ExactliPEA (level 25, then every 8-12): one rectangle of exactly
      //   a number between 30% and 70% of the biggest, in 15 s; pulling back
      //   takes fewer instead of fixing it.
      // * CarROTation (level 30, then every 5-8): peas worth nothing, carrots
      //   1 each and 8 more of them; catch half the most one rectangle
      //   could (75% by level 60), in 10 s.
      variants: [
        { id: 'spead', name: 'sPEAd', base: true },
        { id: 'strategpea', name: 'StrategPEA', every: [4, 6], from: 3, rects: 3, timeLimitMs: 28000, target: { share: 0.6, shareTo: 0.9, rampTo: 40 } },
        { id: 'torpeado', name: 'TorPEAdo', every: [4, 7], from: 5, blasts: 1, timeLimitMs: 10000, target: { share: 0.85, shareTo: 0.95, rampTo: 40 } },
        { id: 'disapear', name: 'DisaPEAr', every: [5, 8], from: 7, mechanic: 'memoryTap', timeLimitMs: 10000, revealMs: 5000, find: { count: 3, addEvery: 6, max: 10 } },
        { id: 'peathfinder', name: 'PEAthfinder', every: [3, 5], from: 4, mechanic: 'pathDraw', size: 0.7, timeLimitMs: 25000, target: { share: 0.5, shareTo: 0.65, rampTo: 40 },
          introduce: [{ tile: 'courgette', from: 4, min: 1, max: 2, growEvery: 20 }] },
        { id: 'slippeary', name: 'SlipPEAry', every: [4, 6], from: 10, rects: 3, gravity: true, refill: true, timeLimitMs: 30000, target: { share: 0.6, shareTo: 0.85, rampTo: 50 } },
        { id: 'exactlipea', name: 'ExactliPEA', every: [8, 12], from: 25, exact: { min: 0.3, max: 0.7 }, options: { lockOnShrink: false }, timeLimitMs: 15000 },
        { id: 'carrotation', name: 'CarROTation', every: [5, 8], from: 30, values: { pea: 0, bigpea: 0, carrot: 1 }, counts: { carrot: 8 }, timeLimitMs: 10000, target: { share: 0.5, shareTo: 0.75, rampTo: 60 } },
      ],
      highScores: { milestones: [500, 1000, 2500, 5000] },
      look: { background: '#1d2a1f', board: '#f6f3e8', cell: '#ebe6d3', accent: '#ffcf4a', ink: '#f6f3e8' },
    },
  };
  return normalizePuzzleProject(p);
}

export const PUZZLE_SAMPLES = { greed: { label: 'Greed (puzzle: sweep up the peas, avoid the sprouts)', make: greedProject } };

// A saved Greed project brought up to date with the sample: its rules text,
// time limit, kinds of level (Greed's own replaced by the sample's settings,
// missing ones added; others kept), new kinds one at a time and bonus lives.
// Tiles, levels, look, scoring and high scores are kept. Changes `project`
// (normalized) and returns what changed, in words (empty: up to date).
export const isGreed = (project) => !!project?.puzzle?.variants?.some((v) => v.id === 'spead') || project?.name === 'Greed';
export function updateFromGreed(project) {
  const G = greedProject();
  const pz = project.puzzle;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changes = [];
  const R = (project.rules = project.rules || {});
  const texts = { intro: 'Intro', overview: 'How to play', objective: 'Aim', scoring: 'Scoring', endGame: 'The end' };
  const textChanged = Object.keys(texts).filter((k) => (R[k] || '') !== (G.rules[k] || ''));
  for (const k of textChanged) R[k] = G.rules[k];
  if (textChanged.length) changes.push(`Rules text: ${textChanged.map((k) => texts[k]).join(', ')}`);
  const sec = (ms) => `${ms / 1000} s`;
  if (pz.timing.timeLimitMs !== G.puzzle.timing.timeLimitMs) {
    changes.push(`Time limit: ${sec(pz.timing.timeLimitMs)} → ${sec(G.puzzle.timing.timeLimitMs)}`);
    pz.timing.timeLimitMs = G.puzzle.timing.timeLimitMs;
  }
  for (const gv of G.puzzle.variants) {
    const i = pz.variants.findIndex((v) => v.id === gv.id);
    if (i < 0) { pz.variants.push(JSON.parse(JSON.stringify(gv))); changes.push(`${gv.name}: added`); continue; }
    const v = pz.variants[i];
    if (same(v, gv)) continue;
    const what = [];
    if (v.timeLimitMs !== gv.timeLimitMs && gv.timeLimitMs) what.push(`${sec(v.timeLimitMs ?? pz.timing.timeLimitMs)} → ${sec(gv.timeLimitMs)}`);
    if (!v.refill && gv.refill) what.push('new tiles slide in');
    changes.push(`${gv.name}: ${what.length ? what.join(', ') : 'settings'}`);
    pz.variants[i] = JSON.parse(JSON.stringify(gv));
  }
  if (!same(pz.newKinds, G.puzzle.newKinds)) { pz.newKinds = { ...G.puzzle.newKinds }; changes.push('New kinds one at a time'); }
  if (!same(pz.extraLife, G.puzzle.extraLife)) { pz.extraLife = { ...G.puzzle.extraLife }; changes.push('Bonus lives for 5 stars'); }
  return changes;
}
