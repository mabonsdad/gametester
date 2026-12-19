// Heads-up display widgets for timed games: a timer, a percentage meter and
// a score counter. Each returns { el, set(...) }; they hold no game logic, so
// any game can use them (style: css/widgets.css).
import { h } from '../ui.js';
import { t } from '../i18n.js';
import { countAt, fmtSeconds, frameLoop, reducedMotion } from './loop.js';

// Time left, with tenths of a second and a bar that drains.
// set(leftMs, totalMs); turns to a warning colour under warnMs.
export function timerWidget({ label = t('Time'), warnMs = 1000 } = {}) {
  const digits = h('b', { class: 'wg-value' }, '0.0');
  const fill = h('i', { class: 'wg-fill' });
  const el = h('div', { class: 'wg wg-timer', role: 'timer', 'aria-label': label },
    h('span', { class: 'wg-label' }, label), digits, h('span', { class: 'wg-unit' }, t('s')), h('span', { class: 'wg-bar' }, fill));
  let last = '';
  return {
    el,
    set(leftMs, totalMs) {
      const text = fmtSeconds(leftMs);
      if (text !== last) { digits.textContent = text; last = text; }
      fill.style.transform = `scaleX(${totalMs ? Math.max(0, Math.min(1, leftMs / totalMs)) : 0})`;
      el.classList.toggle('wg-warn', leftMs > 0 && leftMs <= warnMs);
      el.classList.toggle('wg-out', leftMs <= 0);
    },
  };
}

// A percentage (0-100) with a bar: set(pct).
export function meterWidget({ label = t('Level'), digits = 0 } = {}) {
  const value = h('b', { class: 'wg-value' }, '0');
  const fill = h('i', { class: 'wg-fill' });
  const el = h('div', { class: 'wg wg-meter' },
    h('span', { class: 'wg-label' }, label), value, h('span', { class: 'wg-unit' }, '%'), h('span', { class: 'wg-bar' }, fill));
  return {
    el,
    set(pct, { state = '' } = {}) {
      const p = Math.max(0, Math.min(100, pct || 0));
      value.textContent = p.toFixed(digits);
      fill.style.transform = `scaleX(${p / 100})`;
      el.dataset.state = state;
    },
  };
}

// A number that counts up to its new value: set(n, { animate }).
export function scoreWidget({ label = t('Score'), ms = 700 } = {}) {
  const value = h('b', { class: 'wg-value' }, '0');
  const el = h('div', { class: 'wg wg-score' }, h('span', { class: 'wg-label' }, label), value);
  let shown = 0;
  let loop = null;
  return {
    el,
    get value() { return shown; },
    set(n, { animate = true } = {}) {
      loop?.stop();
      const from = shown;
      if (!animate || reducedMotion() || from === n) { shown = n; value.textContent = String(n); return; }
      const t0 = performance.now();
      el.classList.add('wg-bump');
      loop = frameLoop((now) => {
        shown = countAt(from, n, now - t0, ms);
        value.textContent = String(shown);
        if (shown === n) { loop.stop(); el.classList.remove('wg-bump'); }
      }).start();
    },
  };
}

// A small label/value tile (level number, lives...): set(text).
export function statWidget({ label = '', value = '' } = {}) {
  const v = h('b', { class: 'wg-value' }, String(value));
  const el = h('div', { class: 'wg wg-stat' }, h('span', { class: 'wg-label' }, label), v);
  // (Long values are cut short with an ellipsis; the whole value is the tooltip.)
  return { el, set(x) { v.textContent = String(x); v.title = String(x); } };
}
