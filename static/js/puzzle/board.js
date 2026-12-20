// The board: a grid of cells, each holding one tile (an icon such as a pea or
// a sprout) or nothing (a hole, for boards that are not plain rectangles).
//
// A board is made from a level spec and a seed, so it is reproducible:
//
//   createBoard(puzzle, spec, seed) -> {
//     cols, rows, seed, rotate (degrees: 45 = a diagonal board),
//     cells: [{ i, x, y, tile: 'pea' | null, piece, scale, hue }],  (row by row)
//     pieces: [{ i, tile, x, y, w, h, value, cells, scale, hue, light }],
//     counts: { pea: 90, sprout: 6, carrot: 1 }, live: 96 (cells that are not holes)
//   }
//
// Most tiles fill one cell. A tile with w x h bigger than 1 x 1 is a piece:
// it covers several cells (each cell's `piece` is its index in pieces) and
// is taken whole, worth its `value`, once a selection covers enough of it
// (see the mechanic). counts counts pieces, not the cells they cover.
//
// Shapes and placement rules are registries, so a new game can add its own
// without touching the mechanics or the renderer.
import { makeRng } from './rng.js';

// ---------------------------------------------------------------- shapes
// Which cells exist. Each returns a predicate (x, y) -> true for a live cell.
export const SHAPES = {
  rect: { label: 'Rectangle', live: () => () => true },
  corners: {
    label: 'Rectangle with the corners cut off',
    live: (cols, rows) => {
      const k = Math.max(1, Math.floor(Math.min(cols, rows) / 5));
      return (x, y) => {
        const dx = Math.min(x, cols - 1 - x);
        const dy = Math.min(y, rows - 1 - y);
        return dx + dy >= k;
      };
    },
  },
  diamond: {
    label: 'Diamond',
    live: (cols, rows) => (x, y) => {
      const nx = Math.abs((x + 0.5) / cols - 0.5);
      const ny = Math.abs((y + 0.5) / rows - 0.5);
      return nx + ny <= 0.56;
    },
  },
  cross: {
    label: 'Fat cross (a quarter cut from each corner)',
    live: (cols, rows) => {
      const kx = Math.max(1, Math.floor(cols / 4));
      const ky = Math.max(1, Math.floor(rows / 4));
      return (x, y) => !((x < kx || x >= cols - kx) && (y < ky || y >= rows - ky));
    },
  },
  hole: {
    label: 'Rectangle with a hole in the middle',
    live: (cols, rows) => {
      const hw = Math.max(1, Math.round(cols / 5));
      const hh = Math.max(1, Math.round(rows / 5));
      const x0 = Math.floor((cols - hw) / 2);
      const y0 = Math.floor((rows - hh) / 2);
      return (x, y) => !(x >= x0 && x < x0 + hw && y >= y0 && y < y0 + hh);
    },
  },
};

// A mask drawn as text overrides the shape: one string per row, '#' (or any
// character but '.' and ' ') for a cell, '.' or ' ' for a hole.
function maskLive(mask) {
  return (x, y) => {
    const ch = mask[y]?.[x];
    return ch != null && ch !== '.' && ch !== ' ';
  };
}

// ---------------------------------------------------------------- placement
// How the special tiles (sprouts...) are scattered over the filler tile.
// Each takes (candidates: cell list, count, rng, board) and returns the
// cells to use. They never return more than they were given.
const neighbours = (board, c) => {
  const out = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = c.x + dx;
      const y = c.y + dy;
      if (x >= 0 && y >= 0 && x < board.cols && y < board.rows) out.push(board.cells[y * board.cols + x]);
    }
  }
  return out;
};

export const PLACEMENTS = {
  random: {
    label: 'Random: anywhere',
    place: (cands, count, rng) => rng.shuffle([...cands]).slice(0, count),
  },
  spaced: {
    label: 'Spaced: no two touching (where there is room)',
    place: (cands, count, rng, board) => {
      const order = rng.shuffle([...cands]);
      const picked = [];
      const blocked = new Set();
      for (const c of order) {
        if (picked.length >= count) break;
        if (blocked.has(c.i)) continue;
        picked.push(c);
        for (const n of neighbours(board, c)) blocked.add(n.i);
      }
      // Not enough room to keep them apart: the rest go anywhere.
      if (picked.length < count) {
        const used = new Set(picked.map((c) => c.i));
        picked.push(...order.filter((c) => !used.has(c.i)).slice(0, count - picked.length));
      }
      return picked;
    },
  },
  even: {
    label: 'Even: one per region of the board, so no big empty patches',
    place: (cands, count, rng, board) => {
      if (!count) return [];
      // Split the board into about `count` regions and take one cell from each.
      const aspect = board.cols / board.rows;
      const gy = Math.max(1, Math.round(Math.sqrt(count / aspect)));
      const gx = Math.max(1, Math.ceil(count / gy));
      const buckets = new Map();
      for (const c of cands) {
        const k = Math.min(gx - 1, Math.floor((c.x / board.cols) * gx)) + gx * Math.min(gy - 1, Math.floor((c.y / board.rows) * gy));
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(c);
      }
      const regions = rng.shuffle([...buckets.values()]);
      const picked = regions.slice(0, count).map((r) => rng.pick(r));
      if (picked.length < count) {
        const used = new Set(picked.map((c) => c.i));
        picked.push(...rng.shuffle(cands.filter((c) => !used.has(c.i))).slice(0, count - picked.length));
      }
      return picked;
    },
  },
  edges: {
    label: 'Edges: near the sides of the board',
    place: (cands, count, rng, board) => {
      const edge = (c) => Math.min(c.x, c.y, board.cols - 1 - c.x, board.rows - 1 - c.y);
      const order = rng.shuffle([...cands]).sort((a, b) => edge(a) - edge(b) + rng.spread(1.5));
      return order.slice(0, count);
    },
  },
  centre: {
    label: 'Centre: towards the middle',
    place: (cands, count, rng, board) => {
      const d = (c) => Math.hypot((c.x + 0.5) / board.cols - 0.5, (c.y + 0.5) / board.rows - 0.5);
      const order = rng.shuffle([...cands]).sort((a, b) => d(a) - d(b) + rng.spread(0.12));
      return order.slice(0, count);
    },
  },
};

// ---------------------------------------------------------------- the board
// How many of each special tile a level asks for: a number, or a share of
// the live cells written as '8%'.
export function countFor(value, live) {
  if (typeof value === 'string' && /%\s*$/.test(value)) return Math.round((parseFloat(value) / 100) * live);
  const n = Math.round(Number(value) || 0);
  return Math.max(0, Math.min(live, n));
}

// Tile definitions with their sizes filled in: { id: { ...tile, w, h, value, multi } }.
export function tileDefs(puzzle) {
  const out = {};
  for (const t of puzzle.tiles) {
    const w = Math.max(1, Math.round(t.w || 1));
    const h = Math.max(1, Math.round(t.h || 1));
    out[t.id] = { ...t, w, h, value: t.value ?? w * h, multi: w * h > 1 };
  }
  return out;
}

export function createBoard(puzzle, spec, seed) {
  const rng = makeRng(seed);
  const cols = Math.max(1, Math.round(spec.cols));
  const rows = Math.max(1, Math.round(spec.rows));
  const live = Array.isArray(spec.mask) && spec.mask.length ? maskLive(spec.mask) : (SHAPES[spec.shape] || SHAPES.rect).live(cols, rows);
  // (spec.fill: another filler, e.g. DisaPEAr's plate of sprouts.)
  const fill = spec.fill || puzzle.fill || puzzle.tiles[0]?.id;
  const defs = tileDefs(puzzle);
  const board = { cols, rows, seed, rotate: Number(spec.rotate) || 0, cells: [], pieces: [], counts: {}, live: 0 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const on = live(x, y);
      board.cells.push({ i: y * cols + x, x, y, tile: on ? fill : null, piece: null, scale: 1, hue: 0, light: 0 });
      if (on) board.live++;
    }
  }
  // Pieces first (they need room), then the one-cell special tiles, each in
  // the order the puzzle lists them.
  for (const tile of puzzle.tiles) {
    const d = defs[tile.id];
    if (tile.id === fill || !d.multi) continue;
    const want = countFor(spec.counts?.[tile.id], board.live);
    for (let k = 0; k < want; k++) if (!placePiece(board, d, rng, fill)) break;
  }
  const placement = PLACEMENTS[spec.placement] || PLACEMENTS.random;
  for (const tile of puzzle.tiles) {
    if (tile.id === fill || defs[tile.id].multi) continue;
    const want = countFor(spec.counts?.[tile.id], board.live);
    if (!want) continue;
    const cands = board.cells.filter((c) => c.tile === fill && c.piece == null);
    for (const c of placement.place(cands, Math.min(want, cands.length), rng, board)) c.tile = tile.id;
  }
  // Variety: each icon a little bigger or smaller, and a slightly different
  // colour, so later levels are harder to read at a glance.
  const vary = spec.vary || {};
  const varyOne = (c) => {
    if (vary.size) c.scale = Math.max(0.4, 1 + rng.spread(vary.size));
    if (vary.hue) c.hue = Math.round(rng.spread(vary.hue));
    if (vary.light) c.light = Math.round(rng.spread(vary.light));
  };
  for (const c of board.cells) {
    if (!c.tile || c.piece != null) continue;
    varyOne(c);
    board.counts[c.tile] = (board.counts[c.tile] || 0) + 1;
  }
  // (Big tiles vary less: a carrot should still look like a carrot.)
  for (const p of board.pieces) {
    varyOne(p);
    p.scale = Math.min(1.15, p.scale);
    p.hue = Math.round(p.hue / 2);
    board.counts[p.tile] = (board.counts[p.tile] || 0) + 1;
  }
  return board;
}

// Puts one piece somewhere it fits (only on filler cells); false if there is no room.
function placePiece(board, d, rng, fill) {
  const sizes = [[d.w, d.h]];
  if (d.turn && d.w !== d.h) sizes.push([d.h, d.w]);
  const fits = [];
  for (const [w, h] of sizes) {
    for (let y = 0; y + h <= board.rows; y++) {
      for (let x = 0; x + w <= board.cols; x++) {
        let ok = true;
        for (let yy = y; ok && yy < y + h; yy++) {
          for (let xx = x; xx < x + w; xx++) {
            const c = board.cells[yy * board.cols + xx];
            if (c.tile !== fill || c.piece != null) { ok = false; break; }
          }
        }
        if (ok) fits.push([x, y, w, h]);
      }
    }
  }
  if (!fits.length) return false;
  const [x, y, w, h] = rng.pick(fits);
  const piece = { i: board.pieces.length, tile: d.id, x, y, w, h, value: d.value, cells: [], scale: 1, hue: 0, light: 0 };
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      const c = board.cells[yy * board.cols + xx];
      c.tile = d.id;
      c.piece = piece.i;
      piece.cells.push(c.i);
    }
  }
  board.pieces.push(piece);
  return true;
}

// How much of a piece an area covers (0-1): area { x0, y0, x1, y1 } in cell
// units (x1 and y1 exclusive, so a whole cell at 2,3 is 2,3 - 3,4).
export function coverage(piece, a) {
  const ox = Math.max(0, Math.min(a.x1, piece.x + piece.w) - Math.max(a.x0, piece.x));
  const oy = Math.max(0, Math.min(a.y1, piece.y + piece.h) - Math.max(a.y0, piece.y));
  return (ox * oy) / (piece.w * piece.h);
}

// What a board holds, counting pieces by value: { targets (the most a
// selection could score), forbidden (forbidden tiles and pieces) }.
export function boardTotals(board, puzzle) {
  const R = roles(puzzle);
  const defs = tileDefs(puzzle);
  let targets = 0;
  let forbidden = 0;
  for (const c of board.cells) {
    if (c.piece != null || !c.tile) continue;
    if (R.target.has(c.tile)) targets += defs[c.tile]?.value ?? 1;
    else if (R.forbidden.has(c.tile)) forbidden++;
  }
  for (const p of board.pieces || []) {
    if (R.target.has(p.tile)) targets += p.value;
    else if (R.forbidden.has(p.tile)) forbidden++;
  }
  return { targets, forbidden };
}

export const cellAt = (board, x, y) => (x >= 0 && y >= 0 && x < board.cols && y < board.rows ? board.cells[y * board.cols + x] : null);

// Cells inside a rectangle of whole cells { x0, y0, x1, y1 } (inclusive).
export function cellsIn(board, r) {
  const out = [];
  if (!r) return out;
  for (let y = Math.max(0, r.y0); y <= Math.min(board.rows - 1, r.y1); y++) {
    for (let x = Math.max(0, r.x0); x <= Math.min(board.cols - 1, r.x1); x++) out.push(board.cells[y * board.cols + x]);
  }
  return out;
}

// Tiles by role: { target: Set, forbidden: Set }.
export function roles(puzzle) {
  const out = { target: new Set(), forbidden: new Set(), neutral: new Set() };
  for (const t of puzzle.tiles) (out[t.role] || out.neutral).add(t.id);
  return out;
}

// ---------------------------------------------------------------- the solver
// The best selection a player could make on this board: the rectangle with
// the most target value and nothing forbidden taken. Holes and neutral tiles
// may be inside it; one corner must be a cell to press on.
//
// Every rectangle is checked with prefix sums, so it is exact for one-cell
// tiles (a 40 x 40 board takes a few milliseconds). Pieces are taken when the
// selection covers more than `threshold` of them; the player can stop the
// drag part way into the last row and column, which can take a target piece
// while leaving a forbidden one, so those depths are tried too (in steps).
const DEPTHS = [1, 0.9, 0.75, 0.6, 0.45, 0.32, 0.2, 0.05];

export function bestRect(board, puzzle, { threshold = puzzle.mechanicOptions?.pieceThreshold ?? 0.3 } = {}) {
  const R = roles(puzzle);
  const defs = tileDefs(puzzle);
  const W = board.cols + 1;
  const good = new Int32Array(W * (board.rows + 1));
  const bad = new Int32Array(W * (board.rows + 1));
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      const c = board.cells[y * board.cols + x];
      const k = (y + 1) * W + x + 1;
      const single = c.piece == null;
      good[k] = good[k - 1] + good[k - W] - good[k - W - 1] + (single && R.target.has(c.tile) ? defs[c.tile]?.value ?? 1 : 0);
      bad[k] = bad[k - 1] + bad[k - W] - bad[k - W - 1] + (single && R.forbidden.has(c.tile) ? 1 : 0);
    }
  }
  const sum = (a, x0, y0, x1, y1) => a[(y1 + 1) * W + x1 + 1] - a[y0 * W + x1 + 1] - a[(y1 + 1) * W + x0] + a[y0 * W + x0];
  const pieces = (board.pieces || []).map((p) => ({ ...p, good: R.target.has(p.tile), bad: R.forbidden.has(p.tile) })).filter((p) => p.good || p.bad);
  const open = (x, y) => !!board.cells[y * board.cols + x].tile;
  const T = threshold + 1e-9;
  // press: how to make it - the corner cell to press on, and how far into
  // the last column and row to go (1 = all the way).
  let best = { x0: 0, y0: 0, x1: -1, y1: -1, count: 0, ways: 0, press: null };
  const consider = (n, x0, y0, x1, y1, [x, y, dx = 1, dy = 1]) => {
    if (n > best.count) best = { x0, y0, x1, y1, count: n, ways: 1, press: { x, y, dx, dy } };
    else if (n === best.count && n) best.ways++;
  };
  for (let y0 = 0; y0 < board.rows; y0++) {
    for (let y1 = y0; y1 < board.rows; y1++) {
      for (let x0 = 0; x0 < board.cols; x0++) {
        // Growing x1 only adds cells: stop at the first forbidden tile.
        for (let x1 = x0; x1 < board.cols; x1++) {
          if (sum(bad, x0, y0, x1, y1)) break;
          // Corners to press on (the drag ends at the opposite one).
          const corners = [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]].filter(([x, y]) => open(x, y));
          if (!corners.length) continue;
          const singles = sum(good, x0, y0, x1, y1);
          if (!pieces.length) { consider(singles, x0, y0, x1, y1, corners[0].slice(0, 2)); continue; }
          // All the way to the far corner: the most that could be taken.
          const full = { x0, y0, x1: x1 + 1, y1: y1 + 1 };
          const hit = pieces.filter((p) => coverage(p, full) > 0);
          let upper = singles;
          let blocked = false;
          for (const p of hit) {
            if (coverage(p, full) <= T) continue;
            if (p.good) upper += p.value;
            else blocked = true;
          }
          if (upper < best.count || !upper) continue;
          if (!blocked) { consider(upper, x0, y0, x1, y1, corners[0].slice(0, 2)); continue; }
          // A forbidden piece would be taken: try stopping short in the last
          // column and row, from each corner it could be pressed on.
          let top = -1;
          let how = null;
          for (const [cx, cy, sx, sy] of corners) {
            for (const dx of x0 === x1 ? [1] : DEPTHS) {
              for (const dy of y0 === y1 ? [1] : DEPTHS) {
                const a = {
                  x0: sx > 0 ? x0 : x0 + 1 - dx, x1: sx > 0 ? x1 + dx : x1 + 1,
                  y0: sy > 0 ? y0 : y0 + 1 - dy, y1: sy > 0 ? y1 + dy : y1 + 1,
                };
                let n = singles;
                let ok = true;
                for (const p of hit) {
                  if (coverage(p, a) <= T) continue;
                  if (p.bad) { ok = false; break; }
                  n += p.value;
                }
                if (ok && n > top) { top = n; how = [cx, cy, dx, dy]; }
              }
            }
          }
          if (top > 0) consider(top, x0, y0, x1, y1, how);
        }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- several rectangles
// The most n rectangles could take together (StrategPEA): squares inside
// more than one count once. Each rectangle is made of whole cells, has no
// forbidden tile, takes the pieces it covers more than `threshold` of (a
// forbidden piece only up to that), and has a corner to press on.
//
// Making a rectangle bigger never takes less, so the best n can always be
// grown into maximal ones (ones that can't grow a row or column either way
// without taking something forbidden). Those are listed (a few hundred at
// most), each as a bit set of what it takes (a piece of value v is v bits),
// and the best union of n is found by a search that drops a branch once
// it can't beat the best so far. The player can also stop part way into a
// big tile, so this is what is surely possible, not always the very most.
//
// -> { count, rects: [{ x0, y0, x1, y1, value, press: [x, y] }], byCount }
//    byCount[k - 1] is the most k rectangles could take.
export function bestRects(board, puzzle, n = 3, { threshold = puzzle.mechanicOptions?.pieceThreshold ?? 0.3, maxCandidates = 500 } = {}) {
  const R = roles(puzzle);
  const defs = tileDefs(puzzle);
  const { cols, rows } = board;
  const W = cols + 1;
  const good = new Int32Array(W * (rows + 1));
  const bad = new Int32Array(W * (rows + 1));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const c = board.cells[y * cols + x];
      const k = (y + 1) * W + x + 1;
      const single = c.piece == null;
      good[k] = good[k - 1] + good[k - W] - good[k - W - 1] + (single && R.target.has(c.tile) ? defs[c.tile]?.value ?? 1 : 0);
      bad[k] = bad[k - 1] + bad[k - W] - bad[k - W - 1] + (single && R.forbidden.has(c.tile) ? 1 : 0);
    }
  }
  const sum = (a, x0, y0, x1, y1) => a[(y1 + 1) * W + x1 + 1] - a[y0 * W + x1 + 1] - a[(y1 + 1) * W + x0] + a[y0 * W + x0];
  const T = threshold + 1e-9;
  const pieces = (board.pieces || []).filter((p) => R.target.has(p.tile) || R.forbidden.has(p.tile));
  const badPieces = pieces.filter((p) => R.forbidden.has(p.tile));
  const goodPieces = pieces.filter((p) => R.target.has(p.tile));
  const whole = (x0, y0, x1, y1) => ({ x0, y0, x1: x1 + 1, y1: y1 + 1 });
  const ok = (x0, y0, x1, y1) => {
    if (x0 < 0 || y0 < 0 || x1 >= cols || y1 >= rows || sum(bad, x0, y0, x1, y1)) return false;
    if (badPieces.length) {
      const a = whole(x0, y0, x1, y1);
      for (const p of badPieces) if (coverage(p, a) > T) return false;
    }
    return true;
  };
  // A corner to press on: a tile, and not a forbidden piece.
  const pressable = (x, y) => {
    const c = board.cells[y * cols + x];
    return !!c.tile && !(c.piece != null && R.forbidden.has(board.pieces[c.piece].tile));
  };
  const cands = [];
  for (let y0 = 0; y0 < rows; y0++) {
    for (let y1 = y0; y1 < rows; y1++) {
      for (let x0 = 0; x0 < cols; x0++) {
        if (!ok(x0, y0, x0, y1)) continue;
        // The widest it goes from x0 (taking more only gets worse further on).
        let x1 = x0;
        while (ok(x0, y0, x1 + 1, y1)) x1++;
        if (ok(x0 - 1, y0, x1, y1) || ok(x0, y0 - 1, x1, y1) || ok(x0, y0, x1, y1 + 1)) continue;
        const press = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].find(([x, y]) => pressable(x, y));
        if (!press) continue;
        const a = whole(x0, y0, x1, y1);
        const took = goodPieces.filter((p) => coverage(p, a) > T);
        const value = sum(good, x0, y0, x1, y1) + took.reduce((t, p) => t + p.value, 0);
        if (value > 0) cands.push({ x0, y0, x1, y1, value, press, took });
      }
    }
  }
  cands.sort((a, b) => b.value - a.value);
  if (cands.length > maxCandidates) cands.length = maxCandidates;
  // Bit sets: one bit per target cell, then `value` bits per target piece.
  const offset = new Map();
  let nbits = cols * rows;
  for (const p of goodPieces) { offset.set(p.i, nbits); nbits += p.value; }
  const words = Math.ceil(nbits / 32);
  const set = (b, i) => { b[i >>> 5] |= 1 << (i & 31); };
  const bits = cands.map((c) => {
    const b = new Uint32Array(words);
    for (let y = c.y0; y <= c.y1; y++) {
      for (let x = c.x0; x <= c.x1; x++) {
        const cell = board.cells[y * cols + x];
        if (cell.piece == null && R.target.has(cell.tile)) {
          // (A one-cell tile worth more than 1 is rare; count it once.)
          set(b, y * cols + x);
        }
      }
    }
    for (const p of c.took) for (let k = 0; k < p.value; k++) set(b, offset.get(p.i) + k);
    return b;
  });
  const search = (k) => {
    let best = 0;
    let pick = [];
    const stack = Array.from({ length: k + 1 }, () => new Uint32Array(words));
    const chosen = [];
    const go = (start, depth, count) => {
      if (count > best) { best = count; pick = chosen.slice(); }
      if (depth === k) return;
      const cur = stack[depth];
      const next = stack[depth + 1];
      for (let i = start; i < cands.length; i++) {
        // Each one still to choose adds at most its own value (sorted, so
        // nothing after this can do better either).
        if (count + cands[i].value * (k - depth) <= best) break;
        const b = bits[i];
        let c = 0;
        for (let w = 0; w < words; w++) { const v = cur[w] | b[w]; next[w] = v; c += popcount(v); }
        if (c === count) continue;
        chosen.push(i);
        go(i + 1, depth + 1, c);
        chosen.pop();
      }
    };
    go(0, 0, 0);
    return { count: best, pick };
  };
  const byCount = [];
  let top = { count: 0, pick: [] };
  for (let k = 1; k <= n; k++) {
    top = search(k);
    byCount.push(top.count);
  }
  return {
    count: top.count,
    rects: top.pick.map((i) => { const { took, ...r } = cands[i]; return r; }),
    byCount,
    candidates: cands.length,
  };
}

function popcount(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

// ---------------------------------------------------------------- a blast first
// TorPEAdo: the player may first blow up one forbidden tile (or big tile),
// leaving a crater (nothing to take, nothing to fear), then make one
// rectangle. Each forbidden tile is tried as the one to blow up.
// -> bestRect's answer for the best one, with blast: cell index (for a
// piece, one of its cells), or null when blowing nothing up is as good.
export const CRATER = '__crater';

export function blasted(board, i) {
  const c = board.cells[i];
  if (!c) return board;
  const cells = board.cells.slice();
  const pieces = board.pieces ? board.pieces.slice() : [];
  const gone = c.piece != null ? board.pieces[c.piece].cells : [i];
  if (c.piece != null) pieces[c.piece] = { ...pieces[c.piece], tile: CRATER };
  for (const k of gone) cells[k] = { ...cells[k], tile: CRATER, piece: null };
  return { ...board, cells, pieces };
}

export function bestBlast(board, puzzle) {
  const R = roles(puzzle);
  let best = { ...bestRect(board, puzzle), blast: null };
  const seen = new Set();
  for (const c of board.cells) {
    if (!R.forbidden.has(c.tile)) continue;
    if (c.piece != null) { if (seen.has(c.piece)) continue; seen.add(c.piece); }
    const b = bestRect(blasted(board, c.i), puzzle);
    if (b.count > best.count) best = { ...b, blast: c.i };
  }
  return best;
}
