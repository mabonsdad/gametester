// Shared helpers for the game widgets: an animation-frame loop, time
// formatting and easing. Pure functions are exported for tests.

export const now = () => globalThis.performance?.now?.() ?? Date.now();

// Calls fn(time) every frame until stopped.
export function frameLoop(fn, { clock = now } = {}) {
  let id = 0;
  let running = false;
  const raf = globalThis.requestAnimationFrame || ((f) => setTimeout(() => f(clock()), 16));
  const caf = globalThis.cancelAnimationFrame || clearTimeout;
  const tick = () => {
    if (!running) return;
    fn(clock());
    if (running) id = raf(tick);
  };
  return {
    start() { if (!running) { running = true; id = raf(tick); } return this; },
    stop() { running = false; caf(id); },
    get running() { return running; },
  };
}

// 2350 -> '2.4' (seconds with tenths); never below zero. Rounds up, so
// '0.0' only shows when the time is really up.
export function fmtSeconds(ms, digits = 1) {
  const f = 10 ** digits;
  return (Math.ceil((Math.max(0, ms) / 1000) * f - 1e-9) / f).toFixed(digits);
}

// 83450 -> '1:23.5'; under a minute '23.5 s'.
export function fmtDuration(ms) {
  if (ms == null) return '';
  const s = Math.max(0, ms) / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

export const easeOut = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;

// The value shown while counting from a to b, at time t of d milliseconds.
export const countAt = (a, b, t, d) => (d <= 0 || t >= d ? b : Math.round(a + (b - a) * easeOut(t / d)));

export const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
