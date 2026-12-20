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
      objective: 'sPEAd levels: take as much of the plate as you can in one drag, as quickly as you can, in 3 seconds. Each level sets a target: at least two thirds of the most you could take. A Brussels sprout in the rectangle loses the level. Every few levels comes a StrategPEA level instead: you have 30 seconds to draw 3 rectangles, and together they must reach the target (a square inside two of them counts once). Later on come big peas (worth 8 squares), carrots (worth 9), giant sprouts and courgettes: a big one is taken once your rectangle covers more than 30% of it.',
      scoring: 'Your level score is how close you came to the biggest rectangle there was, times the share of the time you had left. Take the biggest rectangle there was for a bonus 10 points; do it three levels in a row for 30 more, six in a row for 60 more, and so on. The levels get bigger, with more sprouts, and some plates are turned or cross-shaped.',
      endGame: 'You lose a life if you take a sprout, run out of time (on StrategPEA levels: before your third rectangle) or fall short of the target, and then try that level again on a new plate. When your last life is gone the game ends, and you keep your score. Each game you finish starts one level further on.',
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
      timing: { countdownMs: 3000, timeLimitMs: 3000 },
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
      // Rule variants: the same plates, different puzzles. sPEAd is the usual
      // one; every 3-5 levels from level 3 a StrategPEA level: 3 rectangles in
      // 30 s, together at least a share of the most 3 could take, from 60%
      // (two good rectangles will do) up to 90% by level 40 (the two best
      // and most of the third).
      variants: [
        { id: 'spead', name: 'sPEAd', base: true },
        { id: 'strategpea', name: 'StrategPEA', every: [3, 5], from: 3, rects: 3, timeLimitMs: 30000, target: { share: 0.6, shareTo: 0.9, rampTo: 40 } },
      ],
      highScores: { milestones: [500, 1000, 2500, 5000] },
      look: { background: '#1d2a1f', board: '#f6f3e8', cell: '#ebe6d3', accent: '#ffcf4a', ink: '#f6f3e8' },
    },
  };
  return normalizePuzzleProject(p);
}

export const PUZZLE_SAMPLES = { greed: { label: 'Greed (puzzle: sweep up the peas, avoid the sprouts)', make: greedProject } };
