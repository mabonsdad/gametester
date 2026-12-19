// Rectangle sweep: press on a cell and drag; a rectangle grows from where
// you pressed to your finger, covering every cell it reaches into. It is
// fixed when you lift your finger, or as soon as it would get smaller (you
// pulled back across a cell), and then scores the target tiles inside it.
// If it ever covers a forbidden tile, the round is lost at once.
//
// Pure logic, no DOM: points are in cell units (x from 0 to cols, y from 0 to
// rows; the cell at column 2, row 3 spans x 2-3 and y 3-4). The page turns
// pointer positions into these, so the same rules run in tests and tools.
import { cellsIn, roles } from '../board.js';

export const rectSweep = {
  id: 'rectSweep',
  label: 'Rectangle sweep (press, drag a rectangle, lift)',
  // Settings the editor shows; their values live in puzzle.mechanicOptions.
  options: {
    lockOnShrink: { type: 'bool', default: true, label: 'Fix the rectangle when it shrinks', hint: 'Off: the rectangle follows the finger back and is only fixed when it lifts.' },
    shrinkTolerance: { type: 'number', default: 0.5, min: 0, max: 1.5, step: 0.05, label: 'Shrink allowance (cells)', hint: 'How far the finger can come back past a cell edge before the rectangle counts as shrinking. 0 = the moment it crosses; 1 = a whole cell.' },
    onTimeout: { type: 'select', default: 'fail', choices: { fail: 'Running out of time loses the game', lock: 'Running out of time fixes the rectangle (scores with no time left)' }, label: 'When time runs out mid-drag' },
    minCells: { type: 'number', default: 1, min: 1, max: 50, step: 1, label: 'Fewest target tiles to clear a level' },
  },
  // For the editor and the AI-readable rules summary.
  describe(o) {
    return [
      'Press on a cell and drag: a rectangle grows from that cell to your finger, in any direction, covering every cell it reaches into.',
      o.lockOnShrink
        ? `It is fixed when you lift your finger, or when it would get smaller (the finger coming back more than ${o.shrinkTolerance} of a cell past a cell edge).`
        : 'It is fixed when you lift your finger.',
      'Any forbidden tile inside the rectangle ends the game at once.',
      o.onTimeout === 'lock' ? 'If time runs out while dragging, the rectangle is fixed with no time left.' : 'If time runs out before the rectangle is fixed, the game ends.',
      `At least ${o.minCells} target tile${o.minCells === 1 ? '' : 's'} must be inside to clear the level.`,
    ].join(' ');
  },
  start: (board, puzzle, options) => new SweepRound(board, puzzle, options),
};

const EPS = 1e-6;

class SweepRound {
  constructor(board, puzzle, options = {}) {
    this.board = board;
    this.opts = { ...defaults(), ...options };
    this.roles = roles(puzzle);
    this.phase = 'ready'; // ready | dragging | locked | failed
    this.reason = null; // lift | shrink | timeout | forbidden | empty
    this.rect = null; // the selection: whole cells { x0, y0, x1, y1 }, inclusive
    this.anchor = null; // where the press was (cell units)
    this.pointer = null;
    this.hits = []; // forbidden cells inside, when lost
    this.selected = 0; // target tiles inside
    this.peak = 0; // the most target tiles the rectangle has held
    this.ax = null; // per-axis state
    this.ay = null;
  }

  get done() { return this.phase === 'locked' || this.phase === 'failed'; }

  clamp(p) {
    return {
      x: Math.min(this.board.cols - EPS, Math.max(0, p.x)),
      y: Math.min(this.board.rows - EPS, Math.max(0, p.y)),
    };
  }

  // Returns true when the press started a selection.
  down(p) {
    if (this.phase !== 'ready') return false;
    if (p.x < 0 || p.y < 0 || p.x >= this.board.cols || p.y >= this.board.rows) return false;
    const cell = this.board.cells[Math.floor(p.y) * this.board.cols + Math.floor(p.x)];
    if (!cell?.tile) return false; // a hole: not a place to start
    this.anchor = { x: p.x, y: p.y };
    this.pointer = { ...this.anchor };
    const axis = (s) => ({ s, lo: Math.floor(s), hi: Math.floor(s) });
    this.ax = axis(p.x);
    this.ay = axis(p.y);
    this.phase = 'dragging';
    this.commit();
    return true;
  }

  // Where the axis would go with the pointer at v: 'grow' (as big or bigger),
  // 'hold' (back across the edge of the furthest cell, but within the
  // allowance: it keeps its size) or 'shrink'. Nothing changes until both
  // axes have been looked at.
  axisMove(a, v) {
    const lo = Math.floor(Math.min(a.s, v));
    const hi = Math.floor(Math.max(a.s, v));
    if (hi - lo >= a.hi - a.lo || !this.opts.lockOnShrink) return { to: 'grow', lo, hi };
    // How far back past the edge of the furthest cell the pointer is (the
    // rectangle runs from the pressed cell out to one side).
    const out = a.hi > Math.floor(a.s) ? a.hi - v : v - (a.lo + 1);
    return { to: out > this.opts.shrinkTolerance + EPS ? 'shrink' : 'hold' };
  }

  move(raw) {
    if (this.phase !== 'dragging') return;
    const p = this.clamp(raw);
    this.pointer = p;
    const mx = this.axisMove(this.ax, p.x);
    const my = this.axisMove(this.ay, p.y);
    // Shrinking: fixed as it was (a growing other axis does not count).
    if (mx.to === 'shrink' || my.to === 'shrink') return this.lock('shrink');
    for (const [a, m] of [[this.ax, mx], [this.ay, my]]) if (m.to === 'grow') { a.lo = m.lo; a.hi = m.hi; }
    this.commit();
  }

  up() {
    if (this.phase === 'dragging') this.lock('lift');
  }

  timeout() {
    if (this.done) return;
    if (this.phase === 'dragging' && this.opts.onTimeout === 'lock') return this.lock('timeout');
    this.phase = 'failed';
    this.reason = 'timeout';
  }

  // The rectangle as it stands: check it for forbidden tiles and count.
  commit() {
    this.rect = { x0: this.ax.lo, y0: this.ay.lo, x1: this.ax.hi, y1: this.ay.hi };
    const cells = cellsIn(this.board, this.rect);
    this.hits = cells.filter((c) => this.roles.forbidden.has(c.tile));
    this.selected = cells.filter((c) => this.roles.target.has(c.tile)).length;
    this.peak = Math.max(this.peak, this.selected);
    if (this.hits.length) {
      this.phase = 'failed';
      this.reason = 'forbidden';
    }
  }

  lock(reason) {
    this.phase = 'locked';
    this.reason = reason;
    if (this.selected < this.opts.minCells) {
      this.phase = 'failed';
      this.reason = reason === 'timeout' ? 'timeout' : 'empty';
    }
  }

  // Cells covered by the selection (for drawing).
  cells() { return cellsIn(this.board, this.rect); }

  // The live band from the press to the finger, in cell units (for drawing).
  band() {
    if (!this.anchor || !this.pointer) return null;
    return {
      x: Math.min(this.anchor.x, this.pointer.x), y: Math.min(this.anchor.y, this.pointer.y),
      w: Math.abs(this.pointer.x - this.anchor.x), h: Math.abs(this.pointer.y - this.anchor.y),
    };
  }
}

export function defaults() {
  return Object.fromEntries(Object.entries(rectSweep.options).map(([k, o]) => [k, o.default]));
}
