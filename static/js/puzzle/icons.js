// Tile icons, drawn as SVG so they stay sharp at any board size and can be
// tinted per cell (later levels vary the size and colour of the icons).
// Each draw(colours, r, tile, box) returns SVG elements centred on 0,0 with
// radius r; box.hl is half the tile's long side (for long tiles such as a
// carrot, drawn lying left to right; iconFor stands them up when needed).
// Add an icon here and it appears in the editor's tile list.
//
// An icon can also have painted art (`art`): images in static/img/<set>/,
// drawn standing up (a carrot's leaves at the top), each a character with a
// face. A tile on the board gets one of them picked from the board's seed;
// `hard` ones (a green courgette, harder to tell from the peas) take over
// from the `easy` ones between levels hardFrom and hardBy. The images are
// cut from the sheets in art/ by tools/cut_sprites.py.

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
// Painted characters named veg-shade-face[-looking][-n] in static/img/greed/.
const sprites = (veg, list) => list.map((n) => {
  const [shade, face, look] = n.split('-');
  return { src: `img/greed/${veg}-${n}.webp`, shade: Number(shade), face, look: /^(left|right|front)$/.test(look || '') ? look : '' };
});

const highlight = (r) => s('ellipse', { cx: -0.32 * r, cy: -0.36 * r, rx: 0.3 * r, ry: 0.2 * r, fill: '#fff', opacity: 0.5, transform: `rotate(-30 ${-0.32 * r} ${-0.36 * r})` });

export const ICONS = {
  pea: {
    label: 'Pea',
    art: {
      round: true,
      // veg-shade-face[-looking][-n]: shade 1 (darkest) to 5 (lightest).
      sprites: sprites('pea', [
        '1-blank', '1-smug-left', '1-smug-right', '2-blank', '2-grumpy-front', '2-surprised-front', '2-worried-left',
        '2-worried-right', '3-blank', '3-crying-front', '3-sad-front', '3-scared-front', '3-worried-front',
        '4-angry-front', '4-blank-2', '4-blank', '4-happy-front', '4-smug-left', '4-smug-right', '4-suspicious-left',
        '4-suspicious-right', '4-worried-left', '4-worried-right', '5-happy-front', '5-suspicious-left',
        '5-suspicious-right', '5-worried-front',
      ]),
      // Light and mid peas to start with, every shade by level 50; a face on
      // 1 in 20 to start with, on half of them by then.
      shades: [[3, 4], [1, 5]], faces: [0.05, 0.5], rampBy: 50,
    },
    draw: (c, r) => [
      s('circle', { r, fill: c.base, stroke: c.dark, 'stroke-width': r * 0.1 }),
      s('circle', { r: r * 0.55, cx: r * 0.18, cy: r * 0.2, fill: c.dark, opacity: 0.16 }),
      highlight(r),
    ],
  },
  sprout: {
    label: 'Brussels sprout',
    art: {
      round: true,
      sprites: sprites('sprout', [
        '1-angry-front', '1-blank', '2-crying-front', '2-sad-front', '2-smug-left', '2-smug-right',
        '2-suspicious-left', '2-suspicious-right', '3-angry-front', '3-blank', '3-happy-front', '3-sad-front',
        '3-scared-front', '3-smug-left', '3-smug-right', '3-surprised-front', '3-suspicious-left-2',
        '3-suspicious-left', '3-suspicious-right-2', '3-suspicious-right', '3-worried-front', '4-grumpy-front',
        '4-smug-left-2', '4-smug-left', '4-smug-right-2', '4-smug-right', '4-suspicious-left', '4-suspicious-right',
        '5-blank',
      ]),
      // Dark sprouts to start with, lighter ones coming in by level 50.
      // About to be blown up (TorPEAdo): scared or upset, every one.
      shades: [[1, 2], [1, 5]], faces: [0.05, 0.5], rampBy: 50,
      moods: { scared: ['scared', 'worried', 'sad', 'crying'] },
    },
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
  carrot: {
    label: 'Carrot (best on a long tile)',
    art: { easy: ['carrot-happy', 'carrot-smug', 'carrot-cheeky'].map((f) => `img/greed/${f}.webp`), aspect: 123 / 400 },
    draw: (c, r, tile, { hl = r } = {}) => {
      const a = -hl * 0.55; // the shoulder, where the leaves start
      const len = hl - a;
      const body = `M ${a} ${-r} C ${a + len * 0.5} ${-r * 0.92} ${hl - len * 0.12} ${-r * 0.3} ${hl} 0 C ${hl - len * 0.12} ${r * 0.3} ${a + len * 0.5} ${r * 0.92} ${a} ${r} Q ${a - r * 0.7} 0 ${a} ${-r} Z`;
      const ridges = [0.22, 0.42, 0.62].map((f) => {
        const x = a + len * f;
        const t = r * (1 - f * 0.85) * 0.55;
        return s('path', { d: `M ${x} ${-t} q ${r * 0.12} ${t} 0 ${t * 1.6}`, fill: 'none', stroke: c.dark, 'stroke-width': r * 0.08, 'stroke-linecap': 'round', opacity: 0.7 });
      });
      const leaf = shade('#4f9a3a', 0, 0);
      const leaves = [-0.55, 0, 0.55].map((dy) => s('path', {
        d: `M ${a - r * 0.35} 0 Q ${a - r * 0.9} ${dy * r * 1.3} ${-hl} ${dy * r * 1.4}`,
        fill: 'none', stroke: leaf, 'stroke-width': r * 0.28, 'stroke-linecap': 'round',
      }));
      return [...leaves, s('path', { d: body, fill: c.base, stroke: c.dark, 'stroke-width': r * 0.08 }), ...ridges,
        s('ellipse', { cx: a + len * 0.3, cy: -r * 0.45, rx: len * 0.22, ry: r * 0.14, fill: '#fff', opacity: 0.35 })];
    },
  },
  courgette: {
    label: 'Courgette (best on a long tile)',
    art: {
      easy: ['angry', 'scared', 'grumpy'].map((f) => `img/greed/courgette-yellow-${f}.webp`),
      hard: ['angry', 'scared', 'grumpy'].map((f) => `img/greed/courgette-green-${f}.webp`),
      hardFrom: 20, hardBy: 60, aspect: 123 / 400,
    },
    draw: (c, r, tile, { hl = r } = {}) => {
      const x0 = -hl + r * 0.2;
      const x1 = hl - r * 0.35;
      const w = x1 - x0;
      const stripes = [-0.45, 0, 0.45].map((dy) => s('path', {
        d: `M ${x0 + r * 0.5} ${dy * r} Q 0 ${dy * r * 1.15} ${x1 - r * 0.5} ${dy * r}`,
        fill: 'none', stroke: c.light, 'stroke-width': r * 0.09, 'stroke-linecap': 'round', opacity: 0.55,
      }));
      return [
        s('rect', { x: x1 - r * 0.1, y: -r * 0.28, width: r * 0.55, height: r * 0.56, rx: r * 0.15, fill: shade('#a8b06a', 0, 0), stroke: c.darker, 'stroke-width': r * 0.06 }),
        s('rect', { x: x0, y: -r, width: w, height: 2 * r, rx: r * 0.95, fill: c.base, stroke: c.darker, 'stroke-width': r * 0.08 }),
        ...stripes,
        s('ellipse', { cx: x0 + w * 0.35, cy: -r * 0.5, rx: w * 0.25, ry: r * 0.14, fill: '#fff', opacity: 0.35 }),
      ];
    },
  },
  emoji: {
    label: 'Emoji (set on the tile)',
    draw: (c, r, tile) => [s('text', { 'font-size': r * 1.7, 'text-anchor': 'middle', 'dominant-baseline': 'central', y: r * 0.06 }, document.createTextNode(tile?.emoji || '?'))],
  },
};

// One tile's icon, tinted for a cell: returns an SVG <g> centred on 0,0.
// w x h: the cells it covers (a big tile); r defaults to the tile's size.
// pick (0-1): which of an icon's painted characters (from the board's seed);
// level: the level, for easy and hard art.
// rng: random numbers for a round painted one (a pea's shade and face); mood:
// a face for it to wear ('scared').
export function iconFor(tile, { r, hue = 0, light = 0, w = 1, h = 1, scale = 1, pick = 0, level = 0, rng = null, mood = '' } = {}) {
  const icon = ICONS[tile.icon] || ICONS.dot;
  if (icon.art?.round) return roundArt(tile, icon.art, { r, w, h, scale, rng, level, mood });
  if (icon.art) return artIcon(tile, icon.art, { light, w, h, scale, pick, level });
  const rr = r ?? (tile.size / 2) * Math.min(w, h) * scale;
  const box = { hl: Math.max(rr, (Math.max(w, h) / 2 - 0.1) * Math.min(1, scale)) };
  const c = {
    base: shade(tile.color, hue, light),
    light: shade(tile.color, hue, light + 18),
    dark: shade(tile.color, hue, light - 16),
    darker: shade(tile.color, hue, light - 26),
  };
  const art = icon.draw(c, rr, tile, box);
  return s('g', { class: `pz-icon pz-icon-${tile.icon}` }, h > w ? s('g', { transform: 'rotate(90)' }, art) : art);
}

// Which painted character: hard ones come in between hardFrom and hardBy.
export function artFor(art, pick = 0, level = 0) {
  let set = art.easy;
  if (art.hard) {
    const share = Math.max(0, Math.min(1, (level - art.hardFrom) / Math.max(1, art.hardBy - art.hardFrom)));
    // (The same pick decides both, so the share grows without reshuffling.)
    if (level >= art.hardFrom && ((pick * 7.31) % 1) < share) set = art.hard;
  }
  return set[Math.min(set.length - 1, Math.floor(pick * set.length))];
}

// A painted character lying left to right across its cells (stood up when
// the tile is taller than wide), as big as fits.
// (Kept within its own squares: the size wobble only shrinks it a little,
// so a row of carrots stays lined up with the plate.)
function artIcon(tile, art, { light, w, h, scale, pick, level }) {
  scale = Math.max(0.85, Math.min(1, scale));
  const long = (Math.max(w, h) - 0.12) * scale;
  const short = (Math.min(w, h) - 0.1) * scale;
  const len = Math.min(long, short / art.aspect);
  const wid = len * art.aspect;
  const img = s('image', {
    href: artFor(art, pick, level), x: -wid / 2, y: -len / 2, width: wid, height: len,
    preserveAspectRatio: 'xMidYMid meet', transform: 'rotate(-90)',
    style: light ? `filter: brightness(${(1 + light / 100).toFixed(3)})` : null,
  });
  return s('g', { class: `pz-icon pz-icon-${tile.icon} pz-icon-art` }, h > w ? s('g', { transform: 'rotate(90)' }, img) : img);
}

// A round painted character (a pea, a sprout): its shade from a range that
// widens with the level, mostly blank early on and more often with a face
// later; a mood picks from its faces only. -> the sprite
export function spriteFor(art, rng, level = 0, mood = '') {
  const k = Math.max(0, Math.min(1, (level - 1) / Math.max(1, (art.rampBy || 50) - 1)));
  const [[e0, e1], [l0, l1]] = art.shades || [[1, 5], [1, 5]];
  const lo = e0 + (l0 - e0) * k;
  const hi = e1 + (l1 - e1) * k;
  const want = lo + rng() * (hi - lo);
  const faces = art.faces || [0, 0];
  const face = rng() < faces[0] + (faces[1] - faces[0]) * k;
  const moodFaces = art.moods?.[mood];
  let pool = moodFaces ? art.sprites.filter((x) => moodFaces.includes(x.face)) : art.sprites.filter((x) => (x.face === 'blank') !== face);
  if (!pool.length) pool = art.sprites;
  // (The nearest shade there is: blanks come in only some shades.)
  const gap = Math.min(...pool.map((x) => Math.abs(x.shade - want)));
  const near = pool.filter((x) => Math.abs(x.shade - want) <= gap + 0.01);
  return near[Math.floor(rng() * near.length)];
}

function roundArt(tile, art, { r, w, h, scale, rng, level, mood }) {
  const rr = r ?? (tile.size / 2) * Math.min(w, h) * scale;
  // (The art's outline sits on its edge, so a little bigger than a drawn one.)
  const d = rr * 2 * 1.1;
  // (Without random numbers, as in a legend: a blank one of a middle shade.)
  const fixed = [0.5, 0.999, 0];
  const sp = spriteFor(art, rng || (() => fixed.shift() ?? 0), level, mood);
  return s('g', { class: `pz-icon pz-icon-${tile.icon} pz-icon-art` },
    s('image', { href: sp.src, x: -d / 2, y: -d / 2, width: d, height: d, preserveAspectRatio: 'xMidYMid meet' }));
}

// A character to give a result: a happy pea when it went well, a sad (or
// crying) sprout when it didn't. From the puzzle's own tiles' art, if any.
// mood: 'happy' | 'sad' | 'crying' -> an image path, or ''
export function mascotFor(puzzle, mood) {
  if (!mood) return '';
  const role = mood === 'happy' ? 'target' : 'forbidden';
  const tile = puzzle.tiles.find((t) => t.id === puzzle.fill && t.role === role) || puzzle.tiles.find((t) => t.role === role && (t.w || 1) * (t.h || 1) === 1);
  const art = ICONS[tile?.icon]?.art;
  if (!art?.sprites) return '';
  const pick = art.sprites.filter((x) => x.face === mood).sort((a, b) => (mood === 'happy' ? b.shade - a.shade : a.shade - b.shade));
  return (pick[0] || art.sprites.find((x) => x.face === 'sad'))?.src || '';
}

// Fetch every painted character ahead of play, so none pops in late.
export function preloadArt() {
  if (typeof Image === 'undefined') return;
  for (const icon of Object.values(ICONS)) {
    const a = icon.art || {};
    for (const src of [...(a.easy || []), ...(a.hard || []), ...(a.sprites || []).map((x) => x.src)]) { const im = new Image(); im.src = src; }
  }
}
