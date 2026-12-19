// Tile icons, drawn as SVG so they stay sharp at any board size and can be
// tinted per cell (later levels vary the size and colour of the icons).
// Each draw(color, r) returns SVG elements centred on 0,0 with radius r.
// Add an icon here and it appears in the editor's tile list.

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c) el.append(c);
  return el;
}

// ---------------------------------------------------------------- colour
export function hexToHsl(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue;
  if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return [hue * 60, sat * 100, l * 100];
}

// A colour moved round the colour wheel by dh degrees and lighter by dl %.
export function shade(hex, dh = 0, dl = 0) {
  const [hh, ss, ll] = hexToHsl(hex);
  return `hsl(${((hh + dh) % 360 + 360) % 360} ${ss.toFixed(1)}% ${Math.max(0, Math.min(100, ll + dl)).toFixed(1)}%)`;
}

// ---------------------------------------------------------------- icons
const highlight = (r) => s('ellipse', { cx: -0.32 * r, cy: -0.36 * r, rx: 0.3 * r, ry: 0.2 * r, fill: '#fff', opacity: 0.5, transform: `rotate(-30 ${-0.32 * r} ${-0.36 * r})` });

export const ICONS = {
  pea: {
    label: 'Pea',
    draw: (c, r) => [
      s('circle', { r, fill: c.base, stroke: c.dark, 'stroke-width': r * 0.1 }),
      s('circle', { r: r * 0.55, cx: r * 0.18, cy: r * 0.2, fill: c.dark, opacity: 0.16 }),
      highlight(r),
    ],
  },
  sprout: {
    label: 'Brussels sprout',
    draw: (c, r) => [
      s('circle', { r, fill: c.base, stroke: c.darker, 'stroke-width': r * 0.08 }),
      // Overlapping leaves, darker at their edges.
      s('path', { d: `M ${-0.92 * r} ${0.15 * r} Q 0 ${-1.15 * r} ${0.92 * r} ${0.15 * r}`, fill: 'none', stroke: c.darker, 'stroke-width': r * 0.11, 'stroke-linecap': 'round' }),
      s('path', { d: `M ${-0.75 * r} ${0.62 * r} Q 0 ${-0.35 * r} ${0.75 * r} ${0.62 * r}`, fill: 'none', stroke: c.dark, 'stroke-width': r * 0.1, 'stroke-linecap': 'round' }),
      s('path', { d: `M 0 ${0.95 * r} L 0 ${-0.55 * r}`, fill: 'none', stroke: c.light, 'stroke-width': r * 0.09, 'stroke-linecap': 'round', opacity: 0.8 }),
      s('path', { d: `M ${-0.55 * r} ${-0.62 * r} Q ${-0.1 * r} ${-0.95 * r} ${0.4 * r} ${-0.75 * r}`, fill: 'none', stroke: c.light, 'stroke-width': r * 0.08, 'stroke-linecap': 'round', opacity: 0.7 }),
    ],
  },
  dot: { label: 'Dot', draw: (c, r) => [s('circle', { r, fill: c.base }), highlight(r)] },
  square: { label: 'Square', draw: (c, r) => [s('rect', { x: -r * 0.9, y: -r * 0.9, width: r * 1.8, height: r * 1.8, rx: r * 0.25, fill: c.base, stroke: c.dark, 'stroke-width': r * 0.08 })] },
  diamond: { label: 'Diamond', draw: (c, r) => [s('path', { d: `M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`, fill: c.base, stroke: c.dark, 'stroke-width': r * 0.08 })] },
  star: {
    label: 'Star',
    draw: (c, r) => {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const rr = i % 2 ? r * 0.45 : r;
        pts.push(`${(Math.cos(a) * rr).toFixed(3)},${(Math.sin(a) * rr).toFixed(3)}`);
      }
      return [s('polygon', { points: pts.join(' '), fill: c.base, stroke: c.dark, 'stroke-width': r * 0.08, 'stroke-linejoin': 'round' })];
    },
  },
  cross: {
    label: 'Cross',
    draw: (c, r) => [
      s('circle', { r, fill: c.base }),
      s('path', { d: `M ${-0.45 * r} ${-0.45 * r} L ${0.45 * r} ${0.45 * r} M ${0.45 * r} ${-0.45 * r} L ${-0.45 * r} ${0.45 * r}`, stroke: '#fff', 'stroke-width': r * 0.22, 'stroke-linecap': 'round' }),
    ],
  },
  emoji: {
    label: 'Emoji (set on the tile)',
    draw: (c, r, tile) => [s('text', { 'font-size': r * 1.7, 'text-anchor': 'middle', 'dominant-baseline': 'central', y: r * 0.06 }, document.createTextNode(tile?.emoji || '?'))],
  },
};

// One tile's icon, tinted for a cell: returns an SVG <g>.
export function iconFor(tile, { r, hue = 0, light = 0 } = {}) {
  const icon = ICONS[tile.icon] || ICONS.dot;
  const c = {
    base: shade(tile.color, hue, light),
    light: shade(tile.color, hue, light + 18),
    dark: shade(tile.color, hue, light - 16),
    darker: shade(tile.color, hue, light - 26),
  };
  return s('g', { class: `pz-icon pz-icon-${tile.icon}` }, icon.draw(c, r, tile));
}
