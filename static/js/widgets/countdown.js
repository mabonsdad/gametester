// A "get ready" countdown: a semi-transparent circle over the play area,
// counting down with tenths of a second and a ring that empties, so the
// player can still half see the board and plan. Then "Go!".
//
//   const c = countdown(container, { ms: 3000 });
//   await c.done;       resolves at zero (true), or false if cancelled
import { h } from '../ui.js';
import { t } from '../i18n.js';
import { fmtSeconds, frameLoop, now } from './loop.js';

const SVGNS = 'http://www.w3.org/2000/svg';

export function countdown(container, { ms = 3000, label = t('Get ready'), go = t('Go!'), clock = now } = {}) {
  const R = 45;
  const C = 2 * Math.PI * R;
  const ring = document.createElementNS(SVGNS, 'circle');
  Object.entries({ cx: 50, cy: 50, r: R, class: 'wg-cd-ring', 'stroke-dasharray': C, 'stroke-dashoffset': 0 }).forEach(([k, v]) => ring.setAttribute(k, v));
  const track = document.createElementNS(SVGNS, 'circle');
  Object.entries({ cx: 50, cy: 50, r: R, class: 'wg-cd-track' }).forEach(([k, v]) => track.setAttribute(k, v));
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'wg-cd-svg');
  svg.append(track, ring);
  const digits = h('b', { class: 'wg-cd-digits' }, fmtSeconds(ms));
  const el = h('div', { class: 'wg-countdown', role: 'timer', 'aria-live': 'off' },
    h('div', { class: 'wg-cd-disc' }, svg, h('span', { class: 'wg-cd-label' }, label), digits));
  container.append(el);
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  const t0 = clock();
  const loop = frameLoop((tm) => {
    const left = ms - (tm - t0);
    digits.textContent = fmtSeconds(left);
    ring.setAttribute('stroke-dashoffset', String(C * (1 - Math.max(0, left) / ms)));
    if (left <= 0) {
      loop.stop();
      digits.textContent = go;
      el.classList.add('wg-cd-go');
      setTimeout(() => el.remove(), 450);
      resolve(true);
    }
  }, { clock }).start();
  return {
    el,
    done,
    cancel() { loop.stop(); el.remove(); resolve(false); },
  };
}
