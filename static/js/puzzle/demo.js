// Little looping animations of a rule variant's main moves, for the
// briefing before a level and the start screen: a 6 x 4 plate of the
// puzzle's own tiles and a finger doing what the level asks.
//
//   variantDemo(variant, puzzle) -> <svg>   (SMIL animations, no script)
//   demoKind(variant)            -> 'sweep' | 'multi' | 'blast' | 'memory'
//                                   | 'path' | 'exact' | 'only' | 'slip'
import { burstShape, torpedoShape } from './boom.js';
import { iconFor, s } from './icons.js';

export function demoKind(v) {
  if (v?.mechanic === 'memoryTap') return 'memory';
  if (v?.mechanic === 'pathDraw') return 'path';
  if (v?.exact) return 'exact';
  if (v?.gravity) return 'slip';
  if ((v?.rects || 1) > 1) return 'multi';
  if (v?.blasts) return 'blast';
  return v?.values ? 'only' : 'sweep';
}

const COLS = 6;
const ROWS = 4;
const SEL = 'rgba(255, 207, 74, .35)';
const KEPT = 'rgba(123, 217, 106, .45)';

// frames: [[t (0-1), value], ...] from t = 0 to t = 1.
function anim(el, attr, frames, dur) {
  el.append(s('animate', {
    attributeName: attr,
    values: frames.map((f) => f[1]).join(';'),
    keyTimes: frames.map((f) => f[0]).join(';'),
    dur: `${dur}s`,
    repeatCount: 'indefinite',
  }));
  return el;
}

export function variantDemo(variant, puzzle) {
  const kind = demoKind(variant);
  const tiles = puzzle.tiles;
  const good = tiles.find((t) => t.id === puzzle.fill) || tiles.find((t) => t.role === 'target');
  const bad = tiles.find((t) => t.role === 'forbidden' && (t.w || 1) * (t.h || 1) === 1) || tiles.find((t) => t.role === 'forbidden');
  const L = puzzle.look || {};
  const svg = s('svg', { class: `pz-demo pz-demo-${kind}`, viewBox: `-0.2 -0.2 ${COLS + 0.4} ${ROWS + 0.4}`, role: 'img', 'aria-hidden': 'true' });
  const plate = s('rect', { x: -0.15, y: -0.15, width: COLS + 0.3, height: ROWS + 0.3, rx: 0.35, fill: L.board || '#f4f1e6' });
  const cells = s('g', {});
  const icons = s('g', {});
  const over = s('g', {});
  svg.append(plate, cells, icons, over);
  const scene = SCENES[kind];
  const iconAt = {};
  // (CarROTation: big tiles that count, over the peas that don't.)
  const big = tiles.find((t) => t.role === 'target' && variant?.values?.[t.id] > 0) || tiles.find((t) => t.role === 'target' && (t.w || 1) * (t.h || 1) > 1);
  const pieces = big ? scene.pieces || [] : [];
  const under = (x, y) => pieces.some(([px, py, pw, ph]) => x >= px && x < px + pw && y >= py && y < py + ph);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (under(x, y)) continue;
      cells.append(s('rect', { x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, rx: 0.14, fill: L.cell || '#e9e4d0' }));
      const isBad = scene.bad.some(([bx, by]) => bx === x && by === y);
      const tile = isBad ? bad : good;
      if (!tile) continue;
      const g = iconFor(tile, { r: (tile.size || 0.6) / 2 });
      g.setAttribute('transform', `translate(${x + 0.5} ${y + 0.5})`);
      if (!isBad && scene.fade) g.setAttribute('opacity', '0.35');
      icons.append(g);
      iconAt[`${x},${y}`] = g;
    }
  }
  for (const [x, y, w, hh] of pieces) {
    cells.append(s('rect', { x: x + 0.04, y: y + 0.04, width: w - 0.08, height: hh - 0.08, rx: 0.2, fill: L.cell || '#e9e4d0' }));
    const g = iconFor(big, { w, h: hh });
    g.setAttribute('transform', `translate(${x + w / 2} ${y + hh / 2})`);
    icons.append(g);
  }
  scene.draw({ over, iconAt, L, svg, variant });
  // (Reduced motion: a still of the move part way through.)
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    setTimeout(() => { svg.setCurrentTime?.(2.6); svg.pauseAnimations?.(); }, 0);
  }
  return svg;
}

// A finger: a white dot that moves through points [[t, x, y], ...] and shows
// when pressed ([t, x, y, 1]) a little smaller.
function finger(over, path, dur) {
  const f = s('circle', { r: 0.3, fill: '#fff', stroke: '#222', 'stroke-width': 0.05, opacity: 0.92 });
  anim(f, 'cx', path.map(([t, x]) => [t, x]), dur);
  anim(f, 'cy', path.map(([t, , y]) => [t, y]), dur);
  anim(f, 'r', path.map(([t, , , down]) => [t, down ? 0.22 : 0.3]), dur);
  over.append(f);
  return f;
}

// A selection rectangle from cell (x, y), growing to w x h cells between
// t0 and t1, kept (green) at t2, gone at t3.
function growRect(over, { x, y, w, h, t0, t1, t2, t3 = 0.96 }, dur) {
  const r = s('rect', { x: x + 0.02, y: y + 0.02, width: 0.96, height: 0.96, rx: 0.16, fill: SEL, stroke: '#e0a800', 'stroke-width': 0.07, opacity: 0 });
  anim(r, 'opacity', [[0, 0], [t0, 0], [t0 + 0.001, 1], [t3, 1], [Math.min(1, t3 + 0.02), 0], [1, 0]], dur);
  anim(r, 'width', [[0, 0.96], [t0, 0.96], [t1, w - 0.04], [1, w - 0.04]], dur);
  anim(r, 'height', [[0, 0.96], [t0, 0.96], [t1, h - 0.04], [1, h - 0.04]], dur);
  anim(r, 'fill', [[0, SEL], [t2, SEL], [t2 + 0.01, KEPT], [1, KEPT]], dur);
  anim(r, 'stroke', [[0, '#e0a800'], [t2, '#e0a800'], [t2 + 0.01, '#4caf3a'], [1, '#4caf3a']], dur);
  over.append(r);
}

const allCells = () => Array.from({ length: COLS * ROWS }, (_, i) => [i % COLS, Math.floor(i / COLS)]);

const SCENES = {
  // Press, drag a rectangle round the peas, lift.
  sweep: {
    bad: [[4, 0], [5, 2], [1, 3]],
    draw({ over }) {
      const D = 4;
      growRect(over, { x: 0, y: 0, w: 4, h: 3, t0: 0.15, t1: 0.55, t2: 0.62 }, D);
      finger(over, [[0, 0.5, 0.5], [0.12, 0.5, 0.5], [0.15, 0.5, 0.5, 1], [0.55, 3.85, 2.85, 1], [0.6, 3.85, 2.85], [0.85, 3.85, 2.85], [1, 0.5, 0.5]], D);
    },
  },
  // Three rectangles, one after another; the overlap counts once.
  multi: {
    bad: [[3, 1], [2, 3]],
    draw({ over }) {
      const D = 6;
      growRect(over, { x: 0, y: 0, w: 3, h: 3, t0: 0.04, t1: 0.2, t2: 0.24 }, D);
      growRect(over, { x: 4, y: 0, w: 2, h: 4, t0: 0.34, t1: 0.5, t2: 0.54 }, D);
      growRect(over, { x: 3, y: 2, w: 3, h: 2, t0: 0.64, t1: 0.8, t2: 0.84 }, D);
      finger(over, [
        [0, 0.5, 0.5], [0.04, 0.5, 0.5, 1], [0.2, 2.85, 2.85, 1], [0.24, 2.85, 2.85],
        [0.31, 4.5, 0.5], [0.34, 4.5, 0.5, 1], [0.5, 5.85, 3.85, 1], [0.54, 5.85, 3.85],
        [0.61, 3.5, 2.5], [0.64, 3.5, 2.5, 1], [0.8, 5.85, 3.85, 1], [0.84, 5.85, 3.85],
        [0.94, 5.85, 3.85], [1, 0.5, 0.5],
      ], D);
    },
  },
  // Tap a sprout: it blows up; then one rectangle over the crater.
  blast: {
    bad: [[2, 1], [5, 0], [4, 3]],
    draw({ over, iconAt }) {
      const D = 5;
      const target = iconAt['2,1'];
      if (target) anim(target, 'opacity', [[0, 1], [0.14, 1], [0.16, 0], [0.97, 0], [0.99, 1], [1, 1]], D);
      const crater = s('circle', { cx: 2.5, cy: 1.5, r: 0.3, fill: '#7a5a34', opacity: 0 });
      anim(crater, 'opacity', [[0, 0], [0.15, 0], [0.17, 0.55], [0.97, 0.55], [0.99, 0], [1, 0]], D);
      // The torpedo zooms in from the left and the sprout goes up.
      const torp = s('g', { opacity: 0 }, s('g', { transform: 'scale(0.6)' }, torpedoShape()));
      torp.append(s('animateTransform', { attributeName: 'transform', type: 'translate', values: '-0.8 1.45;-0.8 1.45;2.5 1.45;2.5 1.45', keyTimes: '0;0.08;0.155;1', dur: `${D}s`, repeatCount: 'indefinite' }));
      anim(torp, 'opacity', [[0, 0], [0.08, 0], [0.085, 1], [0.155, 1], [0.16, 0], [1, 0]], D);
      const pop = s('g', { opacity: 0 }, burstShape(0.9));
      pop.append(s('animateTransform', { attributeName: 'transform', type: 'scale', values: '0.1;0.1;1.2;1;0.8;0.8', keyTimes: '0;0.155;0.19;0.24;0.3;1', dur: `${D}s`, repeatCount: 'indefinite' }));
      anim(pop, 'opacity', [[0, 0], [0.15, 0], [0.155, 1], [0.25, 1], [0.3, 0], [1, 0]], D);
      const burst = s('g', { transform: 'translate(2.5 1.5)' }, pop);
      over.append(crater, torp);
      growRect(over, { x: 0, y: 0, w: 4, h: 3, t0: 0.34, t1: 0.64, t2: 0.7 }, D);
      over.append(burst);
      finger(over, [[0, 2.5, 1.5], [0.05, 2.5, 1.5], [0.07, 2.5, 1.5, 1], [0.1, 2.5, 1.5], [0.3, 0.5, 0.5], [0.34, 0.5, 0.5, 1], [0.64, 3.85, 2.85, 1], [0.68, 3.85, 2.85], [0.9, 3.85, 2.85], [1, 2.5, 1.5]], D);
    },
  },
  // A rectangle at the bottom is taken; what was above slides down (a
  // sprout too), and a second rectangle takes the new bottom row.
  slip: {
    bad: [[1, 0], [4, 1]],
    draw({ over, iconAt, variant }) {
      const D = 6;
      growRect(over, { x: 0, y: 2, w: 3, h: 2, t0: 0.08, t1: 0.24, t2: 0.27, t3: 0.33 }, D);
      // (With refills, the taken peas come back in from above the plate.)
      const refill = !!variant?.refill;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < 3; x++) {
          const g = iconAt[`${x},${y}`];
          if (!g) continue;
          if (y >= 2 && refill) {
            // Taken, then in again from above, landing two rows up.
            anim(g, 'opacity', [[0, 1], [0.32, 1], [0.35, 0], [0.38, 0], [0.47, 1], [1, 1]], D);
            g.append(s('animateTransform', { attributeName: 'transform', type: 'translate', additive: 'sum', values: '0 0;0 0;0 -4;0 -4;0 -2;0 -2;0 0;0 0', keyTimes: '0;0.35;0.36;0.37;0.47;0.96;0.97;1', dur: `${D}s`, repeatCount: 'indefinite' }));
          } else if (y >= 2) {
            // Taken: gone until the loop starts again.
            anim(g, 'opacity', [[0, 1], [0.32, 1], [0.35, 0], [0.97, 0], [0.98, 1], [1, 1]], D);
          } else {
            const slide = s('animateTransform', { attributeName: 'transform', type: 'translate', additive: 'sum', values: '0 0;0 0;0 2;0 2;0 0;0 0', keyTimes: '0;0.37;0.47;0.96;0.97;1', dur: `${D}s`, repeatCount: 'indefinite' });
            g.append(slide);
          }
        }
      }
      growRect(over, { x: 0, y: 3, w: 6, h: 1, t0: 0.56, t1: 0.72, t2: 0.76 }, D);
      finger(over, [[0, 0.5, 2.5], [0.06, 0.5, 2.5], [0.08, 0.5, 2.5, 1], [0.24, 2.85, 3.85, 1], [0.27, 2.85, 3.85], [0.5, 0.5, 3.5], [0.56, 0.5, 3.5, 1], [0.72, 5.85, 3.85, 1], [0.76, 5.85, 3.85], [0.92, 5.85, 3.85], [1, 0.5, 2.5]], D);
    },
  },
  // A path from the ring to the flag, round the sprouts.
  path: {
    bad: [[2, 1], [4, 2], [1, 3]],
    route: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [5, 1], [4, 1], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3]],
    draw({ over }) {
      const D = 6;
      const route = SCENES.path.route;
      const [t0, t1] = [0.12, 0.8];
      const pts = route.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' ');
      over.append(s('circle', { cx: 0.5, cy: 0.5, r: 0.38, fill: 'none', stroke: '#2f7fd1', 'stroke-width': 0.1 }));
      const box = s('rect', { x: 5.06, y: 3.06, width: 0.88, height: 0.88, rx: 0.16, fill: 'none', stroke: '#8a8370', 'stroke-width': 0.08 });
      anim(box, 'stroke', [[0, '#8a8370'], [0.62, '#8a8370'], [0.63, '#2f9e44'], [0.97, '#2f9e44'], [0.98, '#8a8370'], [1, '#8a8370']], D);
      const pennant = s('path', { d: 'M 5.37 3.16 L 5.8 3.3 L 5.37 3.45 Z', fill: '#a39b84' });
      anim(pennant, 'fill', [[0, '#a39b84'], [0.62, '#a39b84'], [0.63, '#e8b100'], [0.97, '#e8b100'], [0.98, '#a39b84'], [1, '#a39b84']], D);
      over.append(box, s('line', { x1: 5.34, y1: 3.84, x2: 5.34, y2: 3.16, stroke: '#4a4436', 'stroke-width': 0.07, 'stroke-linecap': 'round' }), pennant);
      const line = s('polyline', { points: pts, fill: 'none', stroke: '#2f7fd1', 'stroke-width': 0.22, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.85, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
      anim(line, 'stroke-dashoffset', [[0, 1], [t0, 1], [t1, 0], [0.96, 0], [0.97, 1], [1, 1]], D);
      anim(line, 'stroke', [[0, '#2f7fd1'], [t1, '#2f7fd1'], [t1 + 0.01, '#2f9e44'], [1, '#2f9e44']], D);
      over.append(line);
      const path = [[0, 0.5, 0.5], [t0 - 0.02, 0.5, 0.5]];
      route.forEach(([x, y], k) => path.push([t0 + ((t1 - t0) * k) / (route.length - 1), x + 0.5, y + 0.5, 1]));
      path.push([t1 + 0.04, 5.5, 3.5], [0.92, 5.5, 3.5], [1, 0.5, 0.5]);
      finger(over, path, D);
    },
  },
  // Too many (red), pulled back to exactly the number (green).
  exact: {
    bad: [[5, 0], [4, 3]],
    draw({ over }) {
      const D = 5;
      const r = s('rect', { x: 0.02, y: 0.02, width: 0.96, height: 0.96, rx: 0.16, fill: SEL, stroke: '#e0a800', 'stroke-width': 0.07, opacity: 0 });
      anim(r, 'opacity', [[0, 0], [0.12, 0], [0.121, 1], [0.94, 1], [0.95, 0], [1, 0]], D);
      anim(r, 'width', [[0, 0.96], [0.12, 0.96], [0.4, 3.96], [0.5, 3.96], [0.66, 2.96], [1, 2.96]], D);
      anim(r, 'height', [[0, 0.96], [0.12, 0.96], [0.4, 2.96], [0.5, 2.96], [0.66, 1.96], [1, 1.96]], D);
      anim(r, 'fill', [[0, SEL], [0.34, SEL], [0.35, 'rgba(255, 60, 50, .3)'], [0.6, 'rgba(255, 60, 50, .3)'], [0.61, SEL], [0.7, SEL], [0.71, KEPT], [1, KEPT]], D);
      anim(r, 'stroke', [[0, '#e0a800'], [0.7, '#e0a800'], [0.71, '#4caf3a'], [1, '#4caf3a']], D);
      over.append(r);
      // The count: 12 (too many), then 6 (just right).
      const badge = (text, colour, frames) => {
        const g = s('g', { opacity: 0 },
          s('rect', { x: 4.15, y: 0.15, width: 1.7, height: 1, rx: 0.3, fill: colour }),
          s('text', { x: 5, y: 0.9, 'text-anchor': 'middle', 'font-size': 0.7, 'font-weight': 700, fill: '#fff' }, text));
        anim(g, 'opacity', frames, D);
        over.append(g);
      };
      badge('12', '#d9534f', [[0, 0], [0.38, 0], [0.39, 1], [0.6, 1], [0.61, 0], [1, 0]]);
      badge('6 ✓', '#2f9e44', [[0, 0], [0.7, 0], [0.71, 1], [0.94, 1], [0.95, 0], [1, 0]]);
      finger(over, [[0, 0.5, 0.5], [0.1, 0.5, 0.5], [0.12, 0.5, 0.5, 1], [0.4, 3.85, 2.85, 1], [0.5, 3.85, 2.85, 1], [0.66, 2.85, 1.85, 1], [0.7, 2.85, 1.85], [0.9, 2.85, 1.85], [1, 0.5, 0.5]], D);
    },
  },
  // Only the carrots count: one rectangle catches two (one by a corner).
  only: {
    bad: [[4, 0], [5, 2]],
    fade: true,
    pieces: [[0, 1, 3, 1], [3, 3, 3, 1]],
    draw({ over }) {
      const D = 4;
      growRect(over, { x: 0, y: 0, w: 4, h: 4, t0: 0.15, t1: 0.55, t2: 0.62 }, D);
      finger(over, [[0, 0.5, 0.5], [0.12, 0.5, 0.5], [0.15, 0.5, 0.5, 1], [0.55, 3.85, 3.85, 1], [0.6, 3.85, 3.85], [0.85, 3.85, 3.85], [1, 0.5, 0.5]], D);
    },
  },
  // All sprouts but three peas; they hide under '?'; tap each pea.
  memory: {
    peas: [[1, 1], [4, 0], [3, 3]],
    get bad() { return allCells().filter(([x, y]) => !this.peas.some(([px, py]) => px === x && py === y)); },
    draw({ over, L }) {
      const D = 6;
      const peas = SCENES.memory.peas;
      const taps = [0.46, 0.6, 0.74];
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const k = peas.findIndex(([px, py]) => px === x && py === y);
          const shownUntil = k >= 0 ? taps[k] + 0.02 : 0.95;
          const q = s('g', { opacity: 0 },
            s('rect', { x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, rx: 0.14, fill: L.cell || '#e9e4d0' }),
            s('text', { x: x + 0.5, y: y + 0.69, 'text-anchor': 'middle', 'font-size': 0.56, 'font-weight': 700, fill: '#a39b84' }, '?'));
          anim(q, 'opacity', [[0, 0], [0.3, 0], [0.33, 1], [shownUntil, 1], [Math.min(0.99, shownUntil + 0.01), 0], [1, 0]], D);
          over.append(q);
          if (k >= 0) {
            const ok = s('rect', { x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, rx: 0.16, fill: 'rgba(123, 217, 106, .3)', stroke: '#5bbf4a', 'stroke-width': 0.08, opacity: 0 });
            anim(ok, 'opacity', [[0, 0], [shownUntil, 0], [shownUntil + 0.01, 1], [0.95, 1], [0.96, 0], [1, 0]], D);
            over.append(ok);
          }
        }
      }
      const path = [[0, 1.5, 1.5], [0.4, 1.5, 1.5]];
      peas.forEach(([x, y], k) => { path.push([taps[k] - 0.03, x + 0.5, y + 0.5], [taps[k], x + 0.5, y + 0.5, 1], [taps[k] + 0.03, x + 0.5, y + 0.5]); });
      path.push([0.9, 3.5, 3.5], [1, 1.5, 1.5]);
      const f = finger(over, path, D);
      anim(f, 'opacity', [[0, 0], [0.34, 0], [0.38, 0.92], [0.9, 0.92], [0.94, 0], [1, 0]], D);
    },
  },
};
