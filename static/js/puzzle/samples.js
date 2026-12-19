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
      intro: 'Your plate is full of peas. You want them all, as fast as you can, but there are Brussels sprouts hiding among them.',
      overview: 'Press on a pea and drag. A rectangle grows from where you pressed to your finger, in any direction, and takes every square it reaches into. Lift your finger to keep it. If you pull back and the rectangle would get smaller, it is kept as it was.',
      objective: 'Take as much of the plate as you can in one drag, as quickly as you can. A Brussels sprout in the rectangle ends the game.',
      scoring: 'Your level score is the share of the plate you took, times the share of the time you had left. The levels get bigger, with more sprouts.',
      endGame: 'The game ends when you take a sprout or run out of time. You keep the score you had before that level.',
      turnRules: '',
      setup: '',
      turnEnd: '',
      aiHints: '',
    },
    puzzle: {
      mechanic: 'rectSweep',
      mechanicOptions: { lockOnShrink: true, shrinkTolerance: 0.5, onTimeout: 'fail', minCells: 1 },
      tiles: [
        { id: 'pea', name: 'Pea', role: 'target', icon: 'pea', color: '#6cc24a', size: 0.56 },
        { id: 'sprout', name: 'Brussels sprout', role: 'forbidden', icon: 'sprout', color: '#4e8c2e', size: 0.74 },
      ],
      fill: 'pea',
      timing: { countdownMs: 3000, timeLimitMs: 3000 },
      seeds: 'random',
      seed: 1,
      // Between 8 x 12 and 12 x 10 to start with; sometimes smaller, or an odd shape.
      levels: [
        L(8, 12, 3),
        L(9, 10, 4),
        L(10, 10, 5),
        L(9, 12, 6),
        L(12, 8, 5, { name: 'Wide plate' }),
        L(10, 12, 7, { vary: { size: 0.1, hue: 0, light: 0 } }),
        L(11, 10, 8, { vary: { size: 0.15, hue: 0, light: 0 } }),
        L(8, 9, 7, { name: 'Side plate', vary: { size: 0.15, hue: 10, light: 0 } }),
        L(12, 10, 10, { vary: { size: 0.2, hue: 15, light: 4 } }),
        L(12, 10, 12, { placement: 'even', vary: { size: 0.25, hue: 20, light: 6 } }),
      ],
      endless: {
        enabled: true, growEvery: 2, colsStep: 1, rowsStep: 1, maxCols: 18, maxRows: 22,
        addCount: 1, maxDensity: 0.2, varySizeStep: 0.02, maxVarySize: 0.4, varyHueStep: 2, maxVaryHue: 40,
        timeStepMs: 0, minTimeMs: 1500, surpriseEvery: 4,
      },
      scoring: { formula: 'round(gridPct * timePct / 10)' },
      highScores: { milestones: [250, 500, 1000, 2000] },
      look: { background: '#1d2a1f', board: '#f6f3e8', cell: '#ebe6d3', accent: '#ffcf4a', ink: '#f6f3e8' },
    },
  };
  return normalizePuzzleProject(p);
}

export const PUZZLE_SAMPLES = { greed: { label: 'Greed (puzzle: sweep up the peas, avoid the sprouts)', make: greedProject } };
