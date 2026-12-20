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

// A percentage (0-100) with a bar: set(pct, { state, mark }). mark (a %)
// draws a target line on the bar; reaching it adds the class wg-reached.
export function meterWidget({ label = t('Level'), digits = 0 } = {}) {
  const value = h('b', { class: 'wg-value' }, '0');
  const fill = h('i', { class: 'wg-fill' });
  const tick = h('i', { class: 'wg-mark', hidden: true });
  const el = h('div', { class: 'wg wg-meter' },
    h('span', { class: 'wg-label' }, label), value, h('span', { class: 'wg-unit' }, '%'), h('span', { class: 'wg-bar' }, fill, tick));
  return {
    el,
    set(pct, { state = '', mark = null } = {}) {
      const p = Math.max(0, Math.min(100, pct || 0));
      value.textContent = p.toFixed(digits);
      fill.style.transform = `scaleX(${p / 100})`;
      el.dataset.state = state;
      tick.hidden = mark == null;
      if (mark != null) tick.style.left = `${Math.max(0, Math.min(100, mark))}%`;
      el.classList.toggle('wg-reached', mark != null && p >= mark - 1e-9);
    },
  };
}

// Lives as hearts: set(n) (one goes grey, with a shake, when n drops).
export function livesWidget({ label = t('Lives'), max = 3 } = {}) {
  const hearts = Array.from({ length: max }, () => h('i', { class: 'wg-heart', 'aria-hidden': 'true' }, '♥'));
  const row = h('b', { class: 'wg-value wg-hearts' }, hearts);
  const el = h('div', { class: 'wg wg-lives', role: 'img' }, h('span', { class: 'wg-label' }, label), row);
  let shown = max;
  return {
    el,
    set(n) {
      hearts.forEach((x, i) => x.classList.toggle('wg-heart-off', i >= n));
      if (n < shown && !reducedMotion()) { el.classList.remove('wg-lost'); void el.offsetWidth; el.classList.add('wg-lost'); }
      shown = n;
      el.setAttribute('aria-label', `${label}: ${n}`);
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
