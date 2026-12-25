// TorPEAdo's cartoon explosion: a little torpedo zooms in from the side of
// the plate, trailing bubbles, and hits the sprout: a white flash, a jagged
// yellow and orange burst, puffs of smoke, bits of sprout flying off, the
// board giving a jolt and a comic "BOOM!". All in the board's cell units.
//
//   explode(layer, { x, y, r, cols, rows, svg, word, onImpact })
//
// layer: the SVG group to draw in (above the tiles); x, y: the target's
// centre; r: its size (0.34 for one square); cols, rows: the plate, to keep
// the word on it; svg: the board's <svg> (shaken on impact); onImpact():
// called as the torpedo hits (hide the sprout, show the crater). With
// reduced motion there is no flight or shaking: just the burst, briefly.
//
// The shapes are also used by the briefing's little demo (demo.js).
import { s } from './icons.js';

const INK = '#3a2410';

// A torpedo pointing right, its nose at (0, 0), about 1.5 cells long.
export function torpedoShape() {
  return s('g', { class: 'pz-torpedo' },
    s('ellipse', { cx: -1.46, cy: 0, rx: 0.05, ry: 0.16, fill: '#d8dde3', stroke: INK, 'stroke-width': 0.035 }),
    s('path', { d: 'M-1.42 -0.34 L-1.12 -0.12 L-1.12 0.12 L-1.42 0.34 Z', fill: '#d7382c', stroke: INK, 'stroke-width': 0.04, 'stroke-linejoin': 'round' }),
    s('rect', { x: -1.3, y: -0.18, width: 1.08, height: 0.36, rx: 0.18, fill: '#8e9cab', stroke: INK, 'stroke-width': 0.04 }),
    s('rect', { x: -0.98, y: -0.17, width: 0.09, height: 0.34, fill: '#ffd23f' }),
    s('path', { d: 'M-1.18 -0.1 L-0.36 -0.1', stroke: '#e6edf3', 'stroke-width': 0.06, 'stroke-linecap': 'round', opacity: 0.8 }),
    s('path', { d: 'M-0.32 -0.18 Q0.03 -0.18 0.03 0 Q0.03 0.18 -0.32 0.18 Z', fill: '#e63b2e', stroke: INK, 'stroke-width': 0.04, 'stroke-linejoin': 'round' }));
}

// A jagged star of `n` points round (0, 0), between radii r0 and r1.
export function starPoints(n, r0, r1, jitter = 0.18, turn = 0) {
  const pts = [];
  for (let k = 0; k < n * 2; k++) {
    const a = turn + (Math.PI * k) / n;
    const r = (k % 2 ? r0 : r1) * (1 - jitter / 2 + Math.random() * jitter);
    pts.push(`${(Math.cos(a) * r).toFixed(3)},${(Math.sin(a) * r).toFixed(3)}`);
  }
  return pts.join(' ');
}

// The burst: three stars, yellow outside, orange, a pale core.
export function burstShape(size = 1) {
  const turn = Math.random();
  return s('g', { class: 'pz-boom-burst' },
    s('polygon', { points: starPoints(11, 0.55 * size, 1.05 * size, 0.25, turn), fill: '#ffd23f', stroke: INK, 'stroke-width': 0.06, 'stroke-linejoin': 'round' }),
    s('polygon', { points: starPoints(9, 0.4 * size, 0.72 * size, 0.25, turn + 0.3), fill: '#ff8a1a' }),
    s('polygon', { points: starPoints(7, 0.22 * size, 0.42 * size, 0.2, turn + 0.6), fill: '#fff3b8' }));
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const at = (x, y, extra = '') => `translate(${x}px, ${y}px) ${extra}`;
const later = (ms, f) => setTimeout(f, ms);

export function explode(layer, { x, y, r = 0.34, cols = 0, rows = 0, svg = null, word = '', onImpact = () => {} } = {}) {
  const size = Math.max(1, r / 0.34);
  const g = s('g', { class: 'pz-boom' });
  layer.append(g);
  const play = (el, frames, ms, opts = {}) => el.animate?.(frames, { duration: ms, fill: 'both', ...opts });
  if (reducedMotion()) {
    onImpact();
    const b = burstShape(size * 0.8);
    b.setAttribute('transform', `translate(${x} ${y})`);
    g.append(b);
    play(b, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 600);
    later(700, () => g.remove());
    return;
  }
  // The flight: in from the nearer side of the plate.
  const fromLeft = !cols || x <= cols / 2;
  const sx = fromLeft ? -0.6 : cols + 0.6;
  const dist = Math.abs(x - sx);
  const fly = Math.round(Math.min(560, Math.max(260, 150 + dist * 45)));
  const ty = y - r * 0.15;
  const torp = torpedoShape();
  const flip = fromLeft ? 'scale(0.95)' : 'scale(-0.95, 0.95)';
  g.append(torp);
  play(torp, [
    { transform: at(sx, ty, `${flip} rotate(-4deg)`) },
    { transform: at((sx + x) / 2, ty - 0.12, `${flip} rotate(3deg)`), offset: 0.5 },
    { transform: at(x, ty, `${flip} rotate(0deg)`) },
  ], fly, { easing: 'ease-in' });
  // Bubbles left behind along the way.
  for (let k = 1; k <= 5; k++) {
    const f = k / 6;
    const bx = sx + (x - sx) * f + (fromLeft ? -0.9 : 0.9);
    const bub = s('circle', { cx: 0, cy: 0, r: 0.06 + Math.random() * 0.06, fill: '#ffffff', stroke: '#8fb6c9', 'stroke-width': 0.025, opacity: 0 });
    g.append(bub);
    play(bub, [
      { transform: at(bx, ty), opacity: 0 },
      { transform: at(bx, ty), opacity: 0.9, offset: 0.1 },
      { transform: at(bx, ty - 0.45, 'scale(1.4)'), opacity: 0 },
    ], 650, { delay: fly * f, easing: 'ease-out' });
  }
  later(fly, () => {
    torp.remove();
    onImpact();
    svg?.animate?.([
      { transform: 'translate(0, 0)' }, { transform: 'translate(-6px, 3px)' }, { transform: 'translate(5px, -4px)' },
      { transform: 'translate(-3px, 2px)' }, { transform: 'translate(0, 0)' },
    ], { duration: 320, easing: 'ease-out' });
    // A white flash.
    const flash = s('circle', { cx: 0, cy: 0, r: 1.4 * size, fill: '#fffbe6' });
    // Smoke puffs, drifting out.
    const puffs = [];
    for (let k = 0; k < 7; k++) {
      const a = (Math.PI * 2 * k) / 7 + Math.random() * 0.5;
      const d = (0.8 + Math.random() * 0.5) * size;
      const p = s('circle', { cx: 0, cy: 0, r: (0.22 + Math.random() * 0.12) * size, fill: '#f1ece2', stroke: '#7a6e5c', 'stroke-width': 0.035 });
      puffs.push([p, a, d]);
    }
    // Bits of sprout, flung out and falling.
    const bits = [];
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6;
      const d = (0.9 + Math.random() * 0.8) * size;
      const leaf = s('ellipse', { cx: 0, cy: 0, rx: 0.13, ry: 0.075, fill: k % 2 ? '#5d9a2e' : '#3f7a22', stroke: '#1f3d12', 'stroke-width': 0.025 });
      bits.push([leaf, a, d]);
    }
    const burst = burstShape(size);
    g.append(...puffs.map(([p]) => p), burst, ...bits.map(([b]) => b), flash);
    play(flash, [{ transform: at(x, y, 'scale(0.3)'), opacity: 0.95 }, { transform: at(x, y, 'scale(1)'), opacity: 0 }], 180, { easing: 'ease-out' });
    play(burst, [
      { transform: at(x, y, 'scale(0.1) rotate(0deg)'), opacity: 1 },
      { transform: at(x, y, 'scale(1.25) rotate(12deg)'), opacity: 1, offset: 0.25 },
      { transform: at(x, y, 'scale(1) rotate(18deg)'), opacity: 1, offset: 0.6 },
      { transform: at(x, y, 'scale(0.85) rotate(22deg)'), opacity: 0 },
    ], 720, { easing: 'ease-out' });
    for (const [p, a, d] of puffs) {
      const ex = x + Math.cos(a) * d;
      const ey = y + Math.sin(a) * d;
      play(p, [
        { transform: at(x, y, 'scale(0.3)'), opacity: 0 },
        { transform: at((x + ex) / 2, (y + ey) / 2, 'scale(1)'), opacity: 1, offset: 0.3 },
        { transform: at(ex, ey - 0.25, 'scale(1.35)'), opacity: 0 },
      ], 900, { delay: 60, easing: 'ease-out' });
    }
    for (const [b, a, d] of bits) {
      const ex = x + Math.cos(a) * d;
      const ey = y + Math.sin(a) * d;
      const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 360);
      play(b, [
        { transform: at(x, y, 'rotate(0deg)'), opacity: 1 },
        { transform: at(ex, ey, `rotate(${spin / 2}deg)`), opacity: 1, offset: 0.55 },
        { transform: at(ex + Math.cos(a) * 0.2, ey + 0.6, `rotate(${spin}deg)`), opacity: 0 },
      ], 800, { easing: 'cubic-bezier(.2,.7,.4,1)' });
    }
    // The word, kept on the plate.
    if (word) {
      const fs = 0.62 * Math.min(1.4, size);
      const half = fs * word.length * 0.33;
      const wx = cols ? Math.min(Math.max(x, half + 0.1), cols - half - 0.1) : x;
      const wy = Math.max(y - 0.85 * size, fs * 0.8);
      const txt = s('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': fs, 'font-weight': 900, 'font-family': 'system-ui, sans-serif', fill: '#ffd23f', stroke: INK, 'stroke-width': 0.07, 'paint-order': 'stroke', 'stroke-linejoin': 'round', class: 'pz-boom-word' });
      txt.textContent = word;
      g.append(txt);
      play(txt, [
        { transform: at(wx, wy, 'rotate(-10deg) scale(0.2)'), opacity: 0 },
        { transform: at(wx, wy, 'rotate(-10deg) scale(1.3)'), opacity: 1, offset: 0.2 },
        { transform: at(wx, wy, 'rotate(-10deg) scale(1)'), opacity: 1, offset: 0.35 },
        { transform: at(wx, wy - 0.15, 'rotate(-10deg) scale(1)'), opacity: 1, offset: 0.8 },
        { transform: at(wx, wy - 0.25, 'rotate(-10deg) scale(1.05)'), opacity: 0 },
      ], 1000, { easing: 'ease-out' });
    }
    later(1100, () => g.remove());
  });
}
