// Rectangle sweep: press on a cell and drag; a rectangle grows from where
// you pressed to your finger, covering every cell it reaches into. It is
// fixed when you lift your finger, or as soon as it would get smaller (you
// pulled back across a cell), and then scores the target tiles inside it.
// If it ever covers a forbidden tile, the round is lost at once.
//
// Pieces (tiles that cover several cells, see board.js) are taken whole once
// the drag covers more than pieceThreshold of them - measured from the
// pressed cell to as far as the finger has reached, not in whole cells, so a
// drag can stop part way into a big tile without taking it. A forbidden
// piece loses the round only once it is taken like that.
//
// Several rectangles (options.rects, set per level by its rule variant, e.g.
// StrategPEA: 3): each is fixed the same way (on lift, or at its biggest
// when it shrinks) and the next press starts another. Squares inside more
// than one count once. The level ends when the last one is fixed; time
// running out before then loses it.
//
// Gravity (options.gravity, set by a rule variant, e.g. SlipPEAry): after
// each rectangle but the last, its squares are cleared and the tiles above
// slide down into the gap (the board changes; falls lists what moved, for
// drawing). Each rectangle scores what it took, so the next one can take
// the same squares again with new tiles in them.
//
// Exact (options.exact, set by a rule variant, e.g. ExactliPEA): the last
// rectangle must take exactly that much, or the round is lost ('exact').
//
// Blasts (options.blasts, set by a rule variant, e.g. TorPEAdo: 1): while
// any are left, pressing on a forbidden tile blows it up instead (a big one
// whole), leaving a crater that is neither taken nor forbidden; the next
// press on anything else starts the rectangle.
//
// Pure logic, no DOM: points are in cell units (x from 0 to cols, y from 0 to
// rows; the cell at column 2, row 3 spans x 2-3 and y 3-4). The page turns
// pointer positions into these, so the same rules run in tests and tools.
import { cellsIn, coverage, roles, slipped, tileDefs } from '../board.js';

export const rectSweep = {
  id: 'rectSweep',
  label: 'Rectangle sweep (press, drag a rectangle, lift)',
  // Settings the editor shows; their values live in puzzle.mechanicOptions.
  options: {
    lockOnShrink: { type: 'bool', default: true, label: 'Fix the rectangle when it shrinks', hint: 'Off: the rectangle follows the finger back and is only fixed when it lifts.' },
    shrinkTolerance: { type: 'number', default: 0.5, min: 0, max: 1.5, step: 0.05, label: 'Shrink allowance (cells)', hint: 'How far the finger can come back past a cell edge before the rectangle counts as shrinking. 0 = the moment it crosses; 1 = a whole cell.' },
    onTimeout: { type: 'select', default: 'fail', choices: { fail: 'Running out of time loses the game', lock: 'Running out of time fixes the rectangle (scores with no time left)' }, label: 'When time runs out mid-drag' },
    minCells: { type: 'number', default: 1, min: 1, max: 50, step: 1, label: 'Fewest target tiles to clear a level' },
    pieceThreshold: { type: 'number', default: 0.3, min: 0, max: 0.95, step: 0.05, label: 'Big tiles are taken past (share)', hint: 'Tiles that cover several squares are taken whole once the drag covers more than this share of them (0.3 = 30%).' },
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
      `Tiles that cover several squares are taken whole, for their value, once the drag covers more than ${Math.round(o.pieceThreshold * 100)}% of them (a forbidden one taken that way ends the game).`,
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
    this.defs = tileDefs(puzzle);
    this.phase = 'ready'; // ready | dragging | locked | failed (ready again between rectangles)
    this.reason = null; // lift | shrink | timeout | forbidden | empty | short | exact
    this.rect = null; // the selection: whole cells { x0, y0, x1, y1 }, inclusive
    this.anchor = null; // where the press was (cell units)
    this.pointer = null;
    this.hits = []; // forbidden cells inside, when lost
    this.selected = 0; // target value inside (a piece counts its value)
    this.peak = 0; // the most target value the rectangle has held
    this.taken = []; // pieces taken (indexes into board.pieces)
    this.touched = []; // pieces the rectangle reaches into but has not taken
    this.area = null; // the area that counts for pieces, in cell units
    this.ax = null; // per-axis state
    this.ay = null;
    this.need = Math.max(1, Math.round(this.opts.rects || 1)); // rectangles to make
    this.fixed = []; // rectangles already fixed: { rect, how, cells, taken }
    this.mine = { cells: [], taken: [] }; // what the rectangle being dragged takes
    this.blastsLeft = Math.max(0, Math.round(this.opts.blasts || 0));
    this.blasts = []; // cells pressed to blow up (a big tile: the cell pressed)
    this.blown = new Set(); // cells blown up
    this.blownPieces = new Set();
    this.gravity = !!this.opts.gravity;
    this.banked = 0; // (gravity) what the rectangles fixed so far took
    this.falls = []; // (gravity) after each: { removed, moves, added } for drawing
  }

  // Blown up, or never forbidden.
  isForbidden(c) { return !!c && !this.blown.has(c.i) && this.roles.forbidden.has(c.tile); }

  blast(c) {
    this.blastsLeft--;
    this.blasts.push(c.i);
    if (c.piece != null) {
      this.blownPieces.add(c.piece);
      for (const i of this.board.pieces[c.piece].cells) this.blown.add(i);
    } else this.blown.add(c.i);
  }

  // Rectangles fixed so far (for drawing and the record).
  get rects() { return this.fixed.map((f) => f.rect); }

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
    // (With a blast left, a forbidden tile is blown up, not taken.)
    if (this.blastsLeft > 0 && this.isForbidden(cell)) { this.blast(cell); return true; }
    this.anchor = { x: p.x, y: p.y };
    this.pointer = { ...this.anchor };
    // Per axis: the press (s), the cells covered (lo-hi), and how far the
    // finger has gone (far) on which side (+1 / -1 / 0) of the press.
    const axis = (s) => ({ s, lo: Math.floor(s), hi: Math.floor(s), far: 0, side: 0 });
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
    for (const [a, m, v] of [[this.ax, mx, p.x], [this.ay, my, p.y]]) {
      if (m.to !== 'grow') continue;
      a.lo = m.lo;
      a.hi = m.hi;
      const d = v - a.s;
      const side = Math.abs(d) < EPS ? a.side : Math.sign(d);
      a.far = side !== a.side || !this.opts.lockOnShrink ? Math.abs(d) : Math.max(a.far, Math.abs(d));
      a.side = side;
    }
    this.commit();
  }

  up() {
    if (this.phase === 'dragging') this.lock('lift');
  }

  timeout() {
    if (this.done) return;
    if (this.phase === 'dragging' && this.opts.onTimeout === 'lock' && this.fixed.length + 1 >= this.need) return this.lock('timeout');
    this.phase = 'failed';
    this.reason = 'timeout';
  }

  // The area that counts for pieces on one axis: the pressed cell, and on
  // from it as far as the finger has gone.
  span(a) {
    const c = Math.floor(a.s);
    if (a.side > 0) return [c, Math.min(a.hi + 1, Math.max(c + 1, a.s + a.far))];
    if (a.side < 0) return [Math.max(a.lo, Math.min(c, a.s - a.far)), c + 1];
    return [c, c + 1];
  }

  // The rectangle as it stands: check it for forbidden tiles and count.
  commit() {
    this.rect = { x0: this.ax.lo, y0: this.ay.lo, x1: this.ax.hi, y1: this.ay.hi };
    const [ax0, ax1] = this.span(this.ax);
    const [ay0, ay1] = this.span(this.ay);
    this.area = { x0: ax0, y0: ay0, x1: ax1, y1: ay1 };
    const cells = cellsIn(this.board, this.rect);
    const R = this.roles;
    const hits = [];
    const pieces = new Set();
    const mine = { cells: [], taken: [] };
    for (const c of cells) {
      if (this.blown.has(c.i)) continue;
      if (c.piece != null) { pieces.add(c.piece); continue; }
      if (R.forbidden.has(c.tile)) hits.push(c);
      else if (R.target.has(c.tile)) mine.cells.push(c.i);
    }
    this.touched = [];
    for (const k of pieces) {
      const p = this.board.pieces[k];
      if (coverage(p, this.area) > this.opts.pieceThreshold + EPS) {
        mine.taken.push(k);
        if (R.forbidden.has(p.tile)) hits.push(...p.cells.map((i) => this.board.cells[i]));
      } else this.touched.push(k);
    }
    this.mine = mine;
    this.hits = hits;
    this.count();
    this.peak = Math.max(this.peak, this.selected);
    if (this.hits.length) {
      this.phase = 'failed';
      this.reason = 'forbidden';
    }
  }

  // What all the rectangles take together, each square and piece once.
  count() {
    if (this.gravity) {
      // (Each rectangle on its own: the squares it took are gone.)
      let value = this.banked;
      for (const i of this.mine.cells) value += this.defs[this.board.cells[i].tile]?.value ?? 1;
      for (const k of this.mine.taken) if (this.roles.target.has(this.board.pieces[k].tile)) value += this.board.pieces[k].value;
      this.taken = [...this.mine.taken];
      this.selected = value;
      return;
    }
    const cells = new Set(this.mine.cells);
    const taken = new Set(this.mine.taken);
    for (const f of this.fixed) {
      for (const i of f.cells) cells.add(i);
      for (const k of f.taken) taken.add(k);
    }
    let value = 0;
    for (const i of cells) value += this.defs[this.board.cells[i].tile]?.value ?? 1;
    for (const k of taken) if (this.roles.target.has(this.board.pieces[k].tile)) value += this.board.pieces[k].value;
    this.taken = [...taken];
    this.selected = value;
  }

  // Fixed: with more rectangles to make, it is kept and the next press
  // starts another. The last one must bring the total to minCells, and to
  // the level's target if it has one (options.target, set per level by the
  // run, not in the editor).
  lock(reason) {
    this.fixed.push({ rect: this.rect, how: reason, cells: this.mine.cells, taken: this.mine.taken });
    this.mine = { cells: [], taken: [] };
    if (this.gravity) this.banked = this.selected;
    if (this.fixed.length < this.need) {
      if (this.gravity) this.slide(this.rect);
      this.phase = 'ready';
      this.reason = null;
      this.rect = null;
      this.anchor = null;
      this.pointer = null;
      this.touched = [];
      return;
    }
    this.phase = 'locked';
    this.reason = reason;
    if (this.selected < this.opts.minCells) {
      this.phase = 'failed';
      this.reason = reason === 'timeout' ? 'timeout' : 'empty';
    } else if (this.opts.exact && this.selected !== this.opts.exact) {
      // ExactliPEA: exactly the number asked, no more and no less.
      this.phase = 'failed';
      this.reason = 'exact';
    } else if (this.opts.target && this.selected < this.opts.target) {
      this.phase = 'failed';
      this.reason = 'short';
    }
  }

  // The rectangle's squares cleared, the tiles above sliding down (the board
  // itself changes, so the page and the record see the new plate).
  slide(r) {
    const { board, removed, moves, added } = slipped(this.board, r);
    board.cells.forEach((c, i) => Object.assign(this.board.cells[i], { tile: c.tile, scale: c.scale, hue: c.hue, light: c.light, fed: c.fed }));
    if (board.fed) this.board.fed = board.fed;
    this.falls.push({ removed, moves, added });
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
