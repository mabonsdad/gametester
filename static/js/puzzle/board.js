// The board: a grid of cells, each holding one tile (an icon such as a pea or
// a sprout) or nothing (a hole, for boards that are not plain rectangles).
//
// A board is made from a level spec and a seed, so it is reproducible:
//
//   createBoard(puzzle, spec, seed) -> {
//     cols, rows, seed,
//     cells: [{ i, x, y, tile: 'pea' | null, scale, hue }],   (row by row)
//     counts: { pea: 90, sprout: 6 }, live: 96 (cells that are not holes)
//   }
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

export function createBoard(puzzle, spec, seed) {
  const rng = makeRng(seed);
  const cols = Math.max(1, Math.round(spec.cols));
  const rows = Math.max(1, Math.round(spec.rows));
  const live = Array.isArray(spec.mask) && spec.mask.length ? maskLive(spec.mask) : (SHAPES[spec.shape] || SHAPES.rect).live(cols, rows);
  const fill = puzzle.fill || puzzle.tiles[0]?.id;
  const board = { cols, rows, seed, cells: [], counts: {}, live: 0 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const on = live(x, y);
      board.cells.push({ i: y * cols + x, x, y, tile: on ? fill : null, scale: 1, hue: 0, light: 0 });
      if (on) board.live++;
    }
  }
  // Special tiles, in the order the puzzle lists them.
  const placement = PLACEMENTS[spec.placement] || PLACEMENTS.random;
  for (const tile of puzzle.tiles) {
    if (tile.id === fill) continue;
    const want = countFor(spec.counts?.[tile.id], board.live);
    if (!want) continue;
    const cands = board.cells.filter((c) => c.tile === fill);
    for (const c of placement.place(cands, Math.min(want, cands.length), rng, board)) c.tile = tile.id;
  }
  // Variety: each icon a little bigger or smaller, and a slightly different
  // colour, so later levels are harder to read at a glance.
  const vary = spec.vary || {};
  for (const c of board.cells) {
    if (!c.tile) continue;
    if (vary.size) c.scale = Math.max(0.4, 1 + rng.spread(vary.size));
    if (vary.hue) c.hue = Math.round(rng.spread(vary.hue));
    if (vary.light) c.light = Math.round(rng.spread(vary.light));
    board.counts[c.tile] = (board.counts[c.tile] || 0) + 1;
  }
  return board;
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
// The rectangle with the most target tiles and no forbidden tile: the best
// any player could do on this board (holes and neutral tiles are allowed
// inside it). Every rectangle is checked with prefix sums, so it is exact;
// a 40 x 40 board takes a few milliseconds.
export function bestRect(board, puzzle) {
  const R = roles(puzzle);
  const W = board.cols + 1;
  const good = new Int32Array(W * (board.rows + 1));
  const bad = new Int32Array(W * (board.rows + 1));
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      const c = board.cells[y * board.cols + x];
      const k = (y + 1) * W + x + 1;
      good[k] = good[k - 1] + good[k - W] - good[k - W - 1] + (R.target.has(c.tile) ? 1 : 0);
      bad[k] = bad[k - 1] + bad[k - W] - bad[k - W - 1] + (R.forbidden.has(c.tile) ? 1 : 0);
    }
  }
  const sum = (a, x0, y0, x1, y1) => a[(y1 + 1) * W + x1 + 1] - a[y0 * W + x1 + 1] - a[(y1 + 1) * W + x0] + a[y0 * W + x0];
  let best = { x0: 0, y0: 0, x1: -1, y1: -1, count: 0, ways: 0 };
  for (let y0 = 0; y0 < board.rows; y0++) {
    for (let y1 = y0; y1 < board.rows; y1++) {
      for (let x0 = 0; x0 < board.cols; x0++) {
        // Growing x1 only adds cells: stop at the first forbidden tile.
        for (let x1 = x0; x1 < board.cols; x1++) {
          if (sum(bad, x0, y0, x1, y1)) break;
          const n = sum(good, x0, y0, x1, y1);
          if (n > best.count) best = { x0, y0, x1, y1, count: n, ways: 1 };
          else if (n === best.count && n) best.ways++;
        }
      }
    }
  }
  return best;
}
