// Path draw (PEAthfinder): press on the start square and drag a path
// through side-by-side squares to the end square. The path never goes onto
// a forbidden tile (or a hole) or a square it has already been through;
// coming back onto the square before steps back. It takes the target value
// of every square it goes through (a big tile once).
//
// The end square only opens once the path holds the target (options.target),
// so it can't be finished short; time running out first loses the round.
// Lifting the finger pauses the path: press on its end (or near it) to go on.
//
// Forgiving where it can be: the path steps one square at a time towards the
// finger (a quick drag fills in the squares between), and only a finger
// well inside a forbidden square loses the round - one cutting across its
// corner just waits.
//
// The same round shape as the rectangle sweep (see index.js), so runs,
// scoring and replays work unchanged: selected is the value taken, route the
// squares in order.
import { roles, tileDefs } from '../board.js';

export const pathDraw = {
  id: 'pathDraw',
  label: 'Path draw (drag a path from the start square to the end square)',
  options: {},
  describe() {
    return 'Press on the start square and drag a path through side-by-side squares to the end square, never onto a forbidden tile and never through a square twice. The path takes every target tile it goes through. The end square opens once the path holds the target. Running out of time first ends the round.';
  },
  start: (board, puzzle, options) => new PathRound(board, puzzle, options),
};

const MARGIN = 0.2; // how far inside a forbidden square the finger must be to lose
const NEAR = 0.85; // how near the start (or the path's end) a press may be

class PathRound {
  constructor(board, puzzle, options = {}) {
    this.board = board;
    this.opts = { ...options };
    this.roles = roles(puzzle);
    this.defs = tileDefs(puzzle);
    this.phase = 'ready'; // ready (before the first press, or paused) | dragging | locked | failed
    this.reason = null; // end | forbidden | timeout
    this.start = options.start ?? null;
    this.end = options.end ?? null;
    this.target = Math.max(0, options.target || 0);
    this.route = []; // squares in order
    this.inPiece = new Map(); // piece -> squares of it on the route
    this.rect = null;
    this.rects = [];
    this.fixed = [];
    this.hits = [];
    this.taken = [];
    this.touched = [];
    this.selected = 0;
    this.peak = 0;
    this.pointer = null;
  }

  get done() { return this.phase === 'locked' || this.phase === 'failed'; }
  get last() { return this.route[this.route.length - 1] ?? null; }
  // The end square opens once the path holds the target.
  get open() { return this.selected >= this.target; }

  cellAt(p) {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    return x >= 0 && y >= 0 && x < this.board.cols && y < this.board.rows ? this.board.cells[y * this.board.cols + x] : null;
  }

  near(p, i) {
    const c = this.board.cells[i];
    return !!c && Math.abs(p.x - (c.x + 0.5)) <= NEAR && Math.abs(p.y - (c.y + 0.5)) <= NEAR;
  }

  // Returns true when the press started (or picked up) the path.
  down(p) {
    if (this.phase !== 'ready' || this.start == null) return false;
    const from = this.route.length ? this.last : this.start;
    if (!this.near(p, from)) return false;
    if (!this.route.length) this.add(this.start);
    this.phase = 'dragging';
    this.pointer = { ...p };
    this.move(p);
    return true;
  }

  forbidden(c) { return !c?.tile || this.roles.forbidden.has(c.tile); }

  value(i) {
    const c = this.board.cells[i];
    if (!this.roles.target.has(c.tile)) return 0;
    if (c.piece != null) return 0; // (counted once, in add)
    return this.defs[c.tile]?.value ?? 1;
  }

  add(i) {
    const c = this.board.cells[i];
    this.route.push(i);
    if (c.piece != null) {
      const k = (this.inPiece.get(c.piece) || 0) + 1;
      this.inPiece.set(c.piece, k);
      if (k === 1 && this.roles.target.has(c.tile)) { this.selected += this.board.pieces[c.piece].value; this.taken.push(c.piece); }
    } else this.selected += this.value(i);
    this.peak = Math.max(this.peak, this.selected);
  }

  back() {
    const i = this.route.pop();
    const c = this.board.cells[i];
    if (c.piece != null) {
      const k = this.inPiece.get(c.piece) - 1;
      this.inPiece.set(c.piece, k);
      if (!k && this.roles.target.has(c.tile)) { this.selected -= this.board.pieces[c.piece].value; this.taken = this.taken.filter((x) => x !== c.piece); }
    } else this.selected -= this.value(i);
  }

  move(p) {
    if (this.phase !== 'dragging') return;
    this.pointer = { ...p };
    const goal = this.cellAt(p);
    if (!goal) return;
    const { cols } = this.board;
    // One square at a time towards the finger.
    for (let guard = 0; guard < 400 && this.last !== goal.i && !this.done; guard++) {
      const at = this.board.cells[this.last];
      const dx = goal.x - at.x;
      const dy = goal.y - at.y;
      // The longer way first; the other when that is blocked.
      const tries = [];
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      if (Math.abs(dx) >= Math.abs(dy)) { if (sx) tries.push(at.i + sx); if (sy) tries.push(at.i + sy * cols); } else { if (sy) tries.push(at.i + sy * cols); if (sx) tries.push(at.i + sx); }
      let stepped = false;
      for (const j of tries) {
        if (this.step(j, p, goal)) { stepped = true; break; }
        if (this.done) return;
      }
      if (!stepped) return; // blocked: the path waits
    }
  }

  // One step onto square j (next to the path's end): true when it moved.
  step(j, p, goal) {
    const prev = this.route[this.route.length - 2];
    if (j === prev) { this.back(); return true; }
    const c = this.board.cells[j];
    if (!c || this.route.includes(j)) return false;
    if (this.forbidden(c)) {
      // Lost only when the finger is well inside it.
      if (c.tile && j === goal.i && p.x > c.x + MARGIN && p.x < c.x + 1 - MARGIN && p.y > c.y + MARGIN && p.y < c.y + 1 - MARGIN) {
        this.hits = c.piece != null ? this.board.pieces[c.piece].cells.map((i) => this.board.cells[i]) : [c];
        this.phase = 'failed';
        this.reason = 'forbidden';
      }
      return false;
    }
    if (j === this.end) {
      if (!this.open) return false; // (closed until the target is reached)
      this.add(j);
      this.phase = 'locked';
      this.reason = 'end';
      return true;
    }
    this.add(j);
    return true;
  }

  // Lifting pauses the path.
  up() {
    if (this.phase === 'dragging') this.phase = 'ready';
  }

  timeout() {
    if (this.done) return;
    this.phase = 'failed';
    this.reason = 'timeout';
  }

  cells() { return this.route.map((i) => this.board.cells[i]); }
  band() { return null; }
}
