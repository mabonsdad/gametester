// Draws a board as one SVG (a plate of cells with tile icons) and the
// selection on top of it. The SVG's coordinates are cell units, so turning
// a pointer into a board position is one division.
//
//   const view = boardView(board, puzzle)
//   view.fit(width, height)            size it to the space (keeps square cells)
//   view.toCell(clientX, clientY)      -> { x, y } in cell units
//   view.select(rect, state)           state: live | locked | failed
//   view.band(band) view.hits(cells) view.mark(rect, cls)  view.clear()
import { iconFor, s } from './icons.js';

const PAD = 0.18; // the plate's rim, in cells
const GAP = 0.06; // between cells

export function boardView(board, puzzle, { className = '' } = {}) {
  const tiles = Object.fromEntries(puzzle.tiles.map((t) => [t.id, t]));
  const L = puzzle.look || {};
  const W = board.cols + PAD * 2;
  const H = board.rows + PAD * 2;
  const svg = s('svg', { class: `pz-board ${className}`, viewBox: `${-PAD} ${-PAD} ${W} ${H}`, role: 'img', 'aria-label': `${board.cols} × ${board.rows}` });
  // The plate: a rounded shape behind the live cells.
  svg.append(s('rect', { class: 'pz-plate', x: -PAD, y: -PAD, width: W, height: H, rx: 0.45, fill: L.board || '#f4f1e6' }));
  const cells = s('g', { class: 'pz-cells' });
  const icons = s('g', { class: 'pz-icons' });
  for (const c of board.cells) {
    if (!c.tile) {
      cells.append(s('rect', { class: 'pz-hole', x: c.x, y: c.y, width: 1, height: 1, fill: L.background || '#1d2a1f' }));
      continue;
    }
    cells.append(s('rect', { class: 'pz-cell', x: c.x + GAP / 2, y: c.y + GAP / 2, width: 1 - GAP, height: 1 - GAP, rx: 0.14, fill: L.cell || '#e9e4d0' }));
    const tile = tiles[c.tile];
    if (!tile) continue;
    const g = iconFor(tile, { r: (tile.size / 2) * c.scale, hue: c.hue, light: c.light });
    g.setAttribute('transform', `translate(${c.x + 0.5} ${c.y + 0.5})`);
    g.dataset.i = c.i;
    icons.append(g);
  }
  const over = s('g', { class: 'pz-over' });
  svg.append(cells, icons, over);
  const el = svg;

  let selRect = null;
  let bandRect = null;
  const hitEls = [];
  const marks = [];

  return {
    el,
    board,
    // Largest size with square cells that fits w x h (CSS pixels).
    fit(w, h) {
      const k = Math.max(1, Math.min(w / W, h / H));
      svg.style.width = `${Math.floor(k * W)}px`;
      svg.style.height = `${Math.floor(k * H)}px`;
      return k;
    },
    toCell(clientX, clientY) {
      const b = svg.getBoundingClientRect();
      return { x: ((clientX - b.left) / b.width) * W - PAD, y: ((clientY - b.top) / b.height) * H - PAD };
    },
    select(r, state = 'live') {
      if (!r) { selRect?.remove(); selRect = null; return; }
      if (!selRect) { selRect = s('rect', { class: 'pz-sel' }); over.append(selRect); }
      setRect(selRect, r);
      selRect.setAttribute('class', `pz-sel pz-sel-${state}`);
    },
    band(b) {
      if (!b) { bandRect?.remove(); bandRect = null; return; }
      if (!bandRect) { bandRect = s('rect', { class: 'pz-band' }); over.append(bandRect); }
      bandRect.setAttribute('x', b.x); bandRect.setAttribute('y', b.y);
      bandRect.setAttribute('width', Math.max(0.02, b.w)); bandRect.setAttribute('height', Math.max(0.02, b.h));
    },
    hits(list) {
      hitEls.splice(0).forEach((e) => e.remove());
      for (const c of list || []) {
        const e = s('rect', { class: 'pz-hit', x: c.x + 0.02, y: c.y + 0.02, width: 0.96, height: 0.96, rx: 0.16 });
        over.append(e);
        hitEls.push(e);
      }
    },
    // An extra outline (e.g. the best possible rectangle in the editor or a replay).
    mark(r, cls = 'pz-best') {
      if (!r) return;
      const e = s('rect', { class: cls });
      setRect(e, r);
      over.append(e);
      marks.push(e);
    },
    // A pointer path [[ms, x, y], ...] as a line (replays).
    trace(points, cls = 'pz-trace') {
      if (!points?.length) return;
      const e = s('polyline', { class: cls, points: points.map(([, x, y]) => `${x},${y}`).join(' ') });
      over.append(e);
      marks.push(e);
      const [, x, y] = points[0];
      const dot = s('circle', { class: `${cls}-start`, cx: x, cy: y, r: 0.14 });
      over.append(dot);
      marks.push(dot);
    },
    clear() {
      this.select(null); this.band(null); this.hits([]);
      marks.splice(0).forEach((e) => e.remove());
    },
  };
}

function setRect(el, r) {
  el.setAttribute('x', r.x0 + 0.01);
  el.setAttribute('y', r.y0 + 0.01);
  el.setAttribute('width', r.x1 - r.x0 + 0.98);
  el.setAttribute('height', r.y1 - r.y0 + 0.98);
  el.setAttribute('rx', 0.18);
}
