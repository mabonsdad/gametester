// Draws a board as one SVG (a plate of cells with tile icons) and the
// selection on top of it. The SVG's coordinates are cell units, so turning
// a pointer into a board position is one division.
//
//   const view = boardView(board, puzzle)
//   view.fit(width, height)            size it to the space (keeps square cells)
//   view.toCell(clientX, clientY)      -> { x, y } in cell units
//   view.select(rect, state)           state: live | locked | failed
//   view.rects(list)                   rectangles already fixed (several a level)
//   view.band(band) view.hits(cells) view.pieces(taken, touched)
//   view.mark(rect, cls)  view.clear()
//   view.blasts(cells)                 tiles blown up (TorPEAdo): a crater each
//   view.cover(on) view.reveal(cells)  every tile hidden under a '?' (DisaPEAr),
//                                      and the ones found shown again
//   view.ends(start, end, { open })    a path's start ring and end flag
//   view.path(cells, state)            the path drawn so far (PEAthfinder)
//   view.fall({ removed, moves })      squares cleared and tiles sliding
//                                      down into them (SlipPEAry)
//
// Target tiles worth nothing on this level (CarROTation's peas) are drawn
// faded, so the ones that count stand out.
//
// A board with `rotate` (degrees) is drawn turned; toCell turns the
// pointer back, so the mechanic always works in plain cell units.
import { iconFor, s } from './icons.js';
import { makeRng, seedFrom } from './rng.js';

const PAD = 0.18; // the plate's rim, in cells
const GAP = 0.06; // between cells

// mood: a face for the forbidden tiles' painted characters ('scared': about
// to be blown up).
// early: drawn as an early level whatever its number (practice rounds): few
// faces, little change of shade, size or colour.
export function boardView(board, puzzle, { className = '', mood = '', early = false } = {}) {
  const artLevel = early ? 1 : board.n || 0;
  const wobble = (x) => (early ? { scale: 1, hue: 0, light: 0 } : { scale: x.scale, hue: x.hue, light: x.light });
  const tiles = Object.fromEntries(puzzle.tiles.map((t) => [t.id, t]));
  const L = puzzle.look || {};
  const W = board.cols + PAD * 2;
  const H = board.rows + PAD * 2;
  // A turned board (board.rotate degrees, e.g. 45 for a diagonal one): the
  // drawing turns about the board's centre and the view grows to hold it.
  const rot = Number(board.rotate) || 0;
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = board.cols / 2;
  const cy = board.rows / 2;
  const VW = W * Math.abs(cos) + H * Math.abs(sin);
  const VH = W * Math.abs(sin) + H * Math.abs(cos);
  const vx = cx - VW / 2;
  const vy = cy - VH / 2;
  const svg = s('svg', { class: `pz-board ${className}`, viewBox: `${vx} ${vy} ${VW} ${VH}`, role: 'img', 'aria-label': `${board.cols} × ${board.rows}` });
  const root = s('g', { class: 'pz-root', transform: rot ? `rotate(${rot} ${cx} ${cy})` : null });
  svg.append(root);
  // The plate: a rounded shape behind the live cells (following the board's
  // shape when it has holes).
  const plate = s('g', { class: 'pz-plate', fill: L.board || '#f4f1e6' });
  if (board.live === board.cols * board.rows) plate.append(s('rect', { x: -PAD, y: -PAD, width: W, height: H, rx: 0.45 }));
  else for (const c of board.cells) if (c.tile) plate.append(s('rect', { x: c.x - PAD, y: c.y - PAD, width: 1 + 2 * PAD, height: 1 + 2 * PAD, rx: 0.3 }));
  const cells = s('g', { class: 'pz-cells' });
  const icons = s('g', { class: 'pz-icons' });
  // A one-square tile's icon. (A painted pea's shade and face, the same
  // every time this board is drawn; a SlipPEAry newcomer's its own.)
  const cellIcon = (c) => {
    const tile = tiles[c.tile];
    if (!tile) return null;
    const rng = makeRng(c.fed ? seedFrom('face', board.seed, 'fed', c.x, c.fed) : seedFrom('face', board.seed, 'cell', c.i));
    const w = wobble(c);
    const g = iconFor(tile, { r: (tile.size / 2) * w.scale, hue: w.hue, light: w.light, rng, level: artLevel, mood: tile.role === 'forbidden' ? mood : '' });
    if (tile.role === 'target' && tile.value === 0) g.setAttribute('opacity', '0.35');
    g.dataset.i = c.i;
    return g;
  };
  for (const c of board.cells) {
    if (!c.tile || c.piece != null) continue;
    cells.append(s('rect', { class: 'pz-cell', x: c.x + GAP / 2, y: c.y + GAP / 2, width: 1 - GAP, height: 1 - GAP, rx: 0.14, fill: L.cell || '#e9e4d0' }));
    const g = cellIcon(c);
    if (!g) continue;
    g.setAttribute('transform', `translate(${c.x + 0.5} ${c.y + 0.5})`);
    icons.append(g);
  }
  // Big tiles: one cell spanning their squares, one icon.
  for (const p of board.pieces || []) {
    cells.append(s('rect', { class: 'pz-cell pz-cell-big', x: p.x + GAP / 2, y: p.y + GAP / 2, width: p.w - GAP, height: p.h - GAP, rx: 0.2, fill: L.cell || '#e9e4d0' }));
    const tile = tiles[p.tile];
    if (!tile) continue;
    const rng = makeRng(seedFrom('face', board.seed, p.i));
    const w = wobble(p);
    const g = iconFor(tile, { w: p.w, h: p.h, scale: w.scale, hue: w.hue, light: w.light, pick: rng(), rng, level: artLevel, mood: tile.role === 'forbidden' ? mood : '' });
    g.setAttribute('transform', `translate(${p.x + p.w / 2} ${p.y + p.h / 2})`);
    if (tile.role === 'target' && tile.value === 0) g.setAttribute('opacity', '0.35');
    g.dataset.piece = p.i;
    icons.append(g);
  }
  const over = s('g', { class: 'pz-over' });
  const coverG = s('g', { class: 'pz-cover' });
  const blastG = s('g', { class: 'pz-blasts' });
  const pathG = s('g', { class: 'pz-path' });
  // (SlipPEAry with refills: new tiles come in from above, hidden until
  // they reach the plate.)
  if (board.refill) {
    const id = `pz-clip-${Math.random().toString(36).slice(2, 9)}`;
    root.append(s('defs', {}, s('clipPath', { id }, s('rect', { x: -PAD, y: -PAD, width: W, height: H, rx: 0.45 }))));
    icons.setAttribute('clip-path', `url(#${id})`);
  }
  root.append(plate, cells, icons, blastG, pathG, coverG, over);
  const iconOf = (i) => {
    const c = board.cells[i];
    return c?.piece != null ? icons.querySelector(`[data-piece="${c.piece}"]`) : icons.querySelector(`[data-i="${i}"]`);
  };
  const covers = new Map(); // cell -> its '?'
  const blown = new Set();
  const el = svg;

  // Overlay shapes carry their own fill, so a stylesheet that has not loaded
  // (or an old cached one) cannot leave them black, SVG's default.
  let selRect = null;
  const fixedEls = [];
  let bandRect = null;
  const hitEls = [];
  const pieceEls = [];
  const marks = [];
  const boxOf = (p) => ({ x0: p.x, y0: p.y, x1: p.x + p.w - 1, y1: p.y + p.h - 1 });
  const mid = (i) => { const c = board.cells[i]; return `${c.x + 0.5},${c.y + 0.5}`; };
  let endEls = null;
  let pathEls = null;

  return {
    el,
    board,
    // Largest size with square cells that fits w x h (CSS pixels).
    fit(w, h) {
      const k = Math.max(1, Math.min(w / VW, h / VH));
      svg.style.width = `${Math.floor(k * VW)}px`;
      svg.style.height = `${Math.floor(k * VH)}px`;
      return k;
    },
    toCell(clientX, clientY) {
      const b = svg.getBoundingClientRect();
      const u = vx + ((clientX - b.left) / b.width) * VW - cx;
      const v = vy + ((clientY - b.top) / b.height) * VH - cy;
      return { x: cx + u * cos + v * sin, y: cy - u * sin + v * cos };
    },
    select(r, state = 'live') {
      if (!r) { selRect?.remove(); selRect = null; return; }
      if (!selRect) { selRect = s('rect', { class: 'pz-sel', fill: 'rgba(255, 207, 74, .28)' }); over.append(selRect); }
      setRect(selRect, r);
      selRect.setAttribute('class', `pz-sel pz-sel-${state}`);
    },
    rects(list = []) {
      fixedEls.splice(0).forEach((e) => e.remove());
      for (const r of list) {
        const e = s('rect', { class: 'pz-sel pz-sel-locked pz-sel-fixed', fill: 'rgba(255, 207, 74, .28)' });
        setRect(e, r);
        // (Under the one being dragged.)
        over.prepend(e);
        fixedEls.push(e);
      }
    },
    band(b) {
      if (!b) { bandRect?.remove(); bandRect = null; return; }
      if (!bandRect) { bandRect = s('rect', { class: 'pz-band', fill: 'none' }); over.append(bandRect); }
      bandRect.setAttribute('x', b.x); bandRect.setAttribute('y', b.y);
      bandRect.setAttribute('width', Math.max(0.02, b.w)); bandRect.setAttribute('height', Math.max(0.02, b.h));
    },
    // Forbidden tiles taken (a big tile is outlined whole).
    hits(list) {
      hitEls.splice(0).forEach((e) => e.remove());
      const seen = new Set();
      for (const c of list || []) {
        const p = c.piece != null ? board.pieces[c.piece] : null;
        if (p && seen.has(p.i)) continue;
        if (p) seen.add(p.i);
        const r = p ? boxOf(p) : { x0: c.x, y0: c.y, x1: c.x, y1: c.y };
        const e = s('rect', { class: 'pz-hit', fill: 'rgba(255, 60, 50, .35)', x: r.x0 + 0.02, y: r.y0 + 0.02, width: r.x1 - r.x0 + 0.96, height: r.y1 - r.y0 + 0.96, rx: 0.16 });
        over.append(e);
        hitEls.push(e);
      }
    },
    // Big tiles: taken (solid) and reached into but not taken yet (dashed).
    pieces(taken = [], touched = []) {
      pieceEls.splice(0).forEach((e) => e.remove());
      for (const [list, cls] of [[taken, 'pz-piece-taken'], [touched, 'pz-piece-touched']]) {
        for (const k of list) {
          const p = board.pieces[k];
          if (!p) continue;
          const e = s('rect', { class: `pz-piece ${cls}`, fill: 'none', stroke: '#333', 'stroke-width': 0.06 });
          setRect(e, boxOf(p));
          over.append(e);
          pieceEls.push(e);
        }
      }
    },
    // Blown up: the tile goes, a crater stays (with a burst the first time).
    blasts(list = [], { burst = true } = {}) {
      for (const i of list) {
        const c = board.cells[i];
        const p = c?.piece != null ? board.pieces[c.piece] : null;
        const key = p ? `p${p.i}` : i;
        if (!c || blown.has(key)) continue;
        blown.add(key);
        const icon = iconOf(i);
        if (icon) icon.setAttribute('opacity', '0');
        const x = p ? p.x + p.w / 2 : c.x + 0.5;
        const y = p ? p.y + p.h / 2 : c.y + 0.5;
        const r = p ? Math.min(p.w, p.h) * 0.36 : 0.34;
        blastG.append(s('circle', { class: 'pz-crater', cx: x, cy: y, r, fill: '#7a5a34', opacity: 0.5 }),
          s('circle', { class: 'pz-crater', cx: x - r * 0.25, cy: y - r * 0.2, r: r * 0.45, fill: '#5a4022', opacity: 0.5 }));
        if (!burst) continue;
        const b = s('circle', { class: 'pz-burst', cx: x, cy: y, r: 0.1, fill: '#ffb238', opacity: 0.9 });
        b.append(s('animate', { attributeName: 'r', from: 0.1, to: r * 3.2, dur: '0.45s', fill: 'freeze' }),
          s('animate', { attributeName: 'opacity', from: 0.9, to: 0, dur: '0.45s', fill: 'freeze' }));
        over.append(b);
        setTimeout(() => b.remove(), 600);
      }
    },
    // Every tile under a '?' (or shown again).
    cover(on = true) {
      covers.forEach((g) => g.remove());
      covers.clear();
      if (!on) return;
      for (const c of board.cells) {
        if (!c.tile) continue;
        const g = s('g', { class: 'pz-q' },
          s('rect', { x: c.x + GAP / 2, y: c.y + GAP / 2, width: 1 - GAP, height: 1 - GAP, rx: 0.14, fill: L.cell || '#e9e4d0' }),
          s('text', { x: c.x + 0.5, y: c.y + 0.69, 'text-anchor': 'middle', 'font-size': 0.56, 'font-weight': 700, fill: '#a39b84' }, '?'));
        coverG.append(g);
        covers.set(c.i, g);
      }
    },
    // Found (or hit): shown again, outlined.
    reveal(list = [], cls = 'pz-found') {
      for (const i of list) {
        const c = board.cells[i];
        const cellsOf = c?.piece != null ? board.pieces[c.piece].cells : [i];
        for (const k of cellsOf) { covers.get(k)?.remove(); covers.delete(k); }
        if (!c || cls === 'pz-hidden') continue;
        const e = s('rect', { class: cls, fill: 'rgba(123, 217, 106, .3)', stroke: '#5bbf4a', 'stroke-width': 0.08, x: c.x + 0.04, y: c.y + 0.04, width: 0.92, height: 0.92, rx: 0.16 });
        over.append(e);
        marks.push(e);
      }
    },
    // A path's start (a ring) and end (a flag: grey until it opens).
    ends(start, end, { open = false } = {}) {
      if (start == null || end == null) return;
      if (!endEls) {
        const a = board.cells[start];
        const b = board.cells[end];
        const ring = s('circle', { class: 'pz-start', cx: a.x + 0.5, cy: a.y + 0.5, r: 0.38, fill: 'none', stroke: '#2f7fd1', 'stroke-width': 0.1 });
        const flag = s('g', { class: 'pz-flag', transform: `translate(${b.x + 0.5} ${b.y + 0.5})` },
          s('rect', { x: -0.44, y: -0.44, width: 0.88, height: 0.88, rx: 0.16, fill: 'none', stroke: '#8a8370', 'stroke-width': 0.08, 'stroke-dasharray': '0.14 0.1' }),
          s('line', { x1: -0.16, y1: 0.34, x2: -0.16, y2: -0.34, stroke: '#4a4436', 'stroke-width': 0.07, 'stroke-linecap': 'round' }),
          s('path', { d: 'M -0.13 -0.34 L 0.3 -0.2 L -0.13 -0.05 Z', fill: '#a39b84' }));
        pathG.append(ring, flag);
        endEls = { ring, flag };
      }
      const [box, , pennant] = endEls.flag.children;
      box.setAttribute('stroke', open ? '#2f9e44' : '#8a8370');
      box.setAttribute('stroke-dasharray', open ? 'none' : '0.14 0.1');
      pennant.setAttribute('fill', open ? '#e8b100' : '#a39b84');
      endEls.flag.setAttribute('class', `pz-flag${open ? ' pz-flag-open' : ''}`);
    },
    // The path so far: a line through its squares' centres, each tinted.
    path(route = [], state = 'live') {
      if (!pathEls) {
        pathEls = { tint: s('g', {}), line: s('polyline', { class: 'pz-path-line', fill: 'none', stroke: '#2f7fd1', 'stroke-width': 0.22, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.85 }) };
        pathG.prepend(pathEls.tint);
        pathG.append(pathEls.line);
      }
      const colour = state === 'failed' ? '#d9534f' : state === 'locked' ? '#2f9e44' : '#2f7fd1';
      pathEls.line.setAttribute('stroke', colour);
      pathEls.line.setAttribute('points', route.map(mid).join(' '));
      const tint = pathEls.tint;
      while (tint.children.length > route.length) tint.lastChild.remove();
      for (let k = tint.children.length; k < route.length; k++) {
        const c = board.cells[route[k]];
        tint.append(s('rect', { x: c.x + GAP / 2, y: c.y + GAP / 2, width: 1 - GAP, height: 1 - GAP, rx: 0.14, fill: 'rgba(47, 127, 209, .16)' }));
      }
    },
    // An extra outline (e.g. the best possible rectangle in the editor or a replay).
    mark(r, cls = 'pz-best') {
      if (!r) return;
      const e = s('rect', { class: cls, fill: 'none' });
      setRect(e, r);
      over.append(e);
      marks.push(e);
    },
    // Cleared squares' tiles pop away; the tiles above slide down into them,
    // and new ones (added: { i, from }) slide in from above the plate.
    // (The board's cells have already changed; this moves the icons.)
    fall({ removed = [], moves = [], added = [] } = {}, { animate = true } = {}) {
      const gone = removed.map((i) => icons.querySelector(`[data-i="${i}"]`)).filter(Boolean);
      const moving = moves.map(([from, to]) => [icons.querySelector(`[data-i="${from}"]`), from, to]).filter(([e]) => e);
      for (const e of gone) {
        delete e.dataset.i;
        if (!animate) { e.remove(); continue; }
        e.style.transition = 'opacity .18s';
        e.style.opacity = '0';
        setTimeout(() => e.remove(), 200);
      }
      for (const [e, from, to] of moving) {
        const a = board.cells[from];
        const b = board.cells[to];
        e.dataset.i = to;
        e.removeAttribute('transform');
        e.style.transform = `translate(${a.x + 0.5}px, ${a.y + 0.5}px)`;
        if (!animate) { e.style.transform = `translate(${b.x + 0.5}px, ${b.y + 0.5}px)`; continue; }
        // (After the cleared ones have gone, quicker for short drops.)
        const ms = Math.round(160 + 60 * Math.sqrt(Math.abs(b.y - a.y)));
        e.getBoundingClientRect();
        e.style.transition = `transform ${ms}ms cubic-bezier(.5, 0, .9, .6) 120ms`;
        e.style.transform = `translate(${b.x + 0.5}px, ${b.y + 0.5}px)`;
      }
      for (const { i, from } of added) {
        const c = board.cells[i];
        const e = cellIcon(c);
        if (!e) continue;
        icons.append(e);
        // (From `from` rows above the column's top square, which is `top`.)
        const top = board.cells.find((x) => x.x === c.x && x.tile)?.y ?? 0;
        const y0 = top - from;
        if (!animate) { e.style.transform = `translate(${c.x + 0.5}px, ${c.y + 0.5}px)`; continue; }
        e.style.transform = `translate(${c.x + 0.5}px, ${y0 + 0.5}px)`;
        e.style.opacity = '0';
        const ms = Math.round(160 + 60 * Math.sqrt(Math.abs(c.y - y0)));
        e.getBoundingClientRect();
        e.style.transition = `transform ${ms}ms cubic-bezier(.5, 0, .9, .6) 120ms, opacity ${Math.round(ms * 0.6)}ms 120ms`;
        e.style.transform = `translate(${c.x + 0.5}px, ${c.y + 0.5}px)`;
        e.style.opacity = '';
      }
    },
    // A dashed line through squares (the solver's path, after a level).
    route(list, cls = 'pz-best-route') {
      if (!list?.length) return;
      const e = s('polyline', { class: cls, fill: 'none', stroke: '#222', 'stroke-width': 0.08, 'stroke-dasharray': '0.18 0.14', 'stroke-linecap': 'round', points: list.map(mid).join(' ') });
      over.append(e);
      marks.push(e);
    },
    // A pointer path [[ms, x, y], ...] as a line (replays).
    // (A 4th number in a point starts the drag of another rectangle.)
    trace(points, cls = 'pz-trace') {
      if (!points?.length) return;
      const strokes = [];
      for (const p of points) {
        if (!strokes.length || (p[3] ?? 0) !== (strokes[strokes.length - 1][0][3] ?? 0)) strokes.push([]);
        strokes[strokes.length - 1].push(p);
      }
      for (const st of strokes) {
        const e = s('polyline', { class: cls, fill: 'none', points: st.map(([, x, y]) => `${x},${y}`).join(' ') });
        over.append(e);
        marks.push(e);
        const [, x, y] = st[0];
        const dot = s('circle', { class: `${cls}-start`, cx: x, cy: y, r: 0.14 });
        over.append(dot);
        marks.push(dot);
      }
    },
    clear() {
      this.select(null); this.rects([]); this.band(null); this.hits([]); this.pieces(); this.cover(false);
      pathG.replaceChildren(); endEls = null; pathEls = null;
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
