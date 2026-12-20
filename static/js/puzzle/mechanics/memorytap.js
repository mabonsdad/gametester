// Memory tap (DisaPEAr): the board is shown for a while, then every tile is
// hidden; tap each target tile from memory. A forbidden tile tapped loses
// the round at once, and so does time running out before every target is
// found. (The page hides the board and starts the clock: the round itself
// only counts taps.)
//
// The same round shape as the rectangle sweep (see index.js), so runs,
// scoring and replays work unchanged: selected is the targets found, and
// found lists their cells.
import { roles } from '../board.js';

export const memoryTap = {
  id: 'memoryTap',
  label: 'Memory tap (remember where the targets are, then tap them all)',
  options: {},
  describe() {
    return 'The board is shown for a few seconds, then every tile is hidden. Tap every target tile from memory before the time runs out. Tapping a forbidden tile ends the round at once.';
  },
  start: (board, puzzle, options) => new TapRound(board, puzzle, options),
};

class TapRound {
  constructor(board, puzzle, options = {}) {
    this.board = board;
    this.opts = { ...options };
    this.roles = roles(puzzle);
    this.phase = 'ready'; // ready | locked | failed
    this.reason = null; // found | forbidden | timeout
    this.rect = null;
    this.rects = [];
    this.fixed = [];
    this.taken = [];
    this.touched = [];
    this.hits = [];
    this.found = []; // cells tapped that hold a target (a big tile: the cell tapped)
    this.pieces = new Set();
    this.selected = 0;
    this.peak = 0;
    // What there is to find: one-cell targets and target pieces.
    const R = this.roles;
    this.need = board.cells.filter((c) => c.piece == null && R.target.has(c.tile)).length
      + (board.pieces || []).filter((p) => R.target.has(p.tile)).length;
  }

  get done() { return this.phase === 'locked' || this.phase === 'failed'; }

  // A tap: true when it counted (a target found, or a forbidden tile hit).
  down(p) {
    if (this.phase !== 'ready') return false;
    if (p.x < 0 || p.y < 0 || p.x >= this.board.cols || p.y >= this.board.rows) return false;
    const c = this.board.cells[Math.floor(p.y) * this.board.cols + Math.floor(p.x)];
    if (!c?.tile) return false;
    const R = this.roles;
    if (R.forbidden.has(c.tile)) {
      this.hits = c.piece != null ? this.board.pieces[c.piece].cells.map((i) => this.board.cells[i]) : [c];
      this.phase = 'failed';
      this.reason = 'forbidden';
      return true;
    }
    if (!R.target.has(c.tile)) return false;
    if (c.piece != null) {
      if (this.pieces.has(c.piece)) return false;
      this.pieces.add(c.piece);
    } else if (this.found.includes(c.i)) return false;
    this.found.push(c.i);
    this.selected = this.found.length;
    this.peak = this.selected;
    if (this.selected >= this.need) { this.phase = 'locked'; this.reason = 'found'; }
    return true;
  }

  move() {}
  up() {}

  timeout() {
    if (this.done) return;
    this.phase = 'failed';
    this.reason = 'timeout';
  }

  cells() { return []; }
  band() { return null; }
}
