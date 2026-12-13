// Confetti for a win or a new best: paper pieces fired up from the bottom
// corners (or out of an element, such as the new-best notice) that tumble,
// flutter and drift down. Drawn on one canvas over the page; a second burst
// while one is still falling joins it. Nothing is drawn for anyone who has
// asked for reduced motion.

const DEFAULT_COLOURS = ['#ff5e7e', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f1c'];
const GRAVITY = 900; // px/s²
const DRAG = 1.3; // per second: how fast the air slows a piece
const TERMINAL = 260; // px/s: paper does not fall fast

let layer = null; // { canvas, ctx, parts, frame, last }

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

// A colour a little darker (the back of the paper as it turns over).
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => Math.round(((n >> s) & 255) * f);
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

function piece(x, y, angle, speed, colours) {
  const colour = pick(colours);
  const shape = pick(['ribbon', 'ribbon', 'square', 'square', 'circle', 'star']);
  return {
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    rot: rand(0, Math.PI * 2),
    spin: rand(-6, 6),
    flip: rand(0, Math.PI * 2), // turning over: the piece's apparent height is cos(flip)
    flipSpeed: rand(5, 11),
    sway: rand(18, 46), // side-to-side flutter while falling
    swayPhase: rand(0, Math.PI * 2),
    size: shape === 'ribbon' ? rand(5.5, 7.5) : rand(7, 11),
    shape,
    front: colour,
    back: shade(colour, 0.68),
    age: 0,
    life: rand(3.2, 4.6),
  };
}

function draw(ctx, p) {
  const turn = Math.cos(p.flip);
  const fade = Math.min(1, (p.life - p.age) / 0.6);
  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, Math.max(0.08, Math.abs(turn)));
  ctx.fillStyle = turn >= 0 ? p.front : p.back;
  const s = p.size;
  ctx.beginPath();
  if (p.shape === 'ribbon') {
    // A short curled strip.
    ctx.moveTo(-s * 1.6, -s * 0.35);
    ctx.quadraticCurveTo(0, -s * 1.1, s * 1.6, -s * 0.35);
    ctx.lineTo(s * 1.6, s * 0.35);
    ctx.quadraticCurveTo(0, -s * 0.4, -s * 1.6, s * 0.35);
  } else if (p.shape === 'circle') {
    ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
  } else if (p.shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? s * 0.32 : s * 0.8;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else {
    ctx.rect(-s / 2, -s * 0.35, s, s * 0.7);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function tick(now) {
  const L = layer;
  if (!L) return;
  const dt = Math.min(0.033, (now - L.last) / 1000);
  L.last = now;
  const { ctx, canvas } = L;
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  ctx.clearRect(0, 0, W, H);
  const k = Math.exp(-DRAG * dt);
  L.parts = L.parts.filter((p) => {
    p.age += dt;
    if (p.age < 0) return true; // still waiting its turn
    p.vx *= k;
    p.vy = Math.min(TERMINAL, p.vy * k + GRAVITY * dt * (p.vy > 0 ? 0.35 : 1));
    p.swayPhase += dt * 3;
    p.x += (p.vx + (p.vy > 0 ? Math.sin(p.swayPhase) * p.sway : 0)) * dt;
    p.y += p.vy * dt;
    p.rot += p.spin * dt;
    p.flip += p.flipSpeed * dt;
    if (p.age < p.life && p.y < H + 40) { draw(ctx, p); return true; }
    return false;
  });
  if (L.parts.length) L.frame = requestAnimationFrame(tick);
  else { L.canvas.remove(); layer = null; }
}

function ensureLayer() {
  if (layer) return layer;
  const canvas = document.createElement('canvas');
  canvas.className = 'pv-confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  layer = { canvas, ctx, parts: [], frame: 0, last: performance.now() };
  layer.frame = requestAnimationFrame(tick);
  return layer;
}

// `from`: an element to burst out of (otherwise two cannons, one in each
// bottom corner). `colours`: the game's palette (themes.js).
export function confetti({ from = null, colours = DEFAULT_COLOURS, count } = {}) {
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const L = ensureLayer();
  if (!L.ctx) return;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const power = Math.sqrt(H / 800); // a taller screen: a higher throw
  if (from) {
    const r = from.getBoundingClientRect();
    const n = count ?? 70;
    for (let i = 0; i < n; i++) {
      // Out of the top edge of the element, fanning upwards.
      const x = rand(r.left + r.width * 0.15, r.right - r.width * 0.15);
      L.parts.push(piece(x, r.top + r.height / 2, rand(-Math.PI * 0.85, -Math.PI * 0.15), rand(380, 760) * power, colours));
    }
    return;
  }
  const n = count ?? 160;
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0;
    // Each cannon aims up and in across the screen, a little spread.
    const aim = left ? -Math.PI * 0.32 : -Math.PI * 0.68;
    const p = piece(left ? -10 : W + 10, H * 0.92, aim + rand(-0.28, 0.28), rand(1000, 1550) * power, colours);
    p.age = -rand(0, 0.35); // not all at once
    p.life += 0.35;
    L.parts.push(p);
  }
}
