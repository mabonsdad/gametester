// The puzzle mechanics a project can choose (project.puzzle.mechanic).
//
// A mechanic is the core interaction of a game, independent of the board's
// look and the scoring. Each one exports:
//
//   id, label
//   options: { key: { type: 'bool' | 'number' | 'select', default, label, hint, min, max, step, choices } }
//            (the editor builds its settings form from these)
//   describe(options) -> plain-English rules for the editor and testers
//   start(board, puzzle, options) -> a round with
//       down(p) -> bool, move(p), up(), timeout()     p = { x, y } in cell units
//       phase: 'ready' | 'dragging' | 'locked' | 'failed'
//       reason, selected (target tiles scored), rect, hits, done
//       cells() and band() for drawing
//
// To add one: write mechanics/<name>.js with that shape and list it here.
import { rectSweep } from './rectsweep.js';
import { memoryTap } from './memorytap.js';
import { pathDraw } from './pathdraw.js';

// (A rule variant can play a level with another mechanic: DisaPEAr is
// memoryTap, PEAthfinder pathDraw.)
export const MECHANICS = { [rectSweep.id]: rectSweep, [memoryTap.id]: memoryTap, [pathDraw.id]: pathDraw };

export const mechanicOf = (puzzle) => MECHANICS[puzzle?.mechanic] || rectSweep;

// The mechanic's options with its defaults filled in.
export function mechanicOptions(puzzle) {
  const m = mechanicOf(puzzle);
  const out = {};
  for (const [k, o] of Object.entries(m.options || {})) {
    const v = puzzle?.mechanicOptions?.[k];
    out[k] = v === undefined || v === null || v === '' ? o.default : v;
  }
  return out;
}
