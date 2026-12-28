// In-game tips: each thing worth knowing is explained when it first matters.
//
// The first time, play pauses on it: the rest of the table dims, what it is
// about stays lit, and a card explains it (Got it, or turn tips off). After
// that it is only a light reminder, a small note by the same place that fades
// by itself, a few times and then never again. Tips can be turned off (and on)
// in the menu. The pauses are for a new player's first (guided) game; after
// that, only the light reminders. Teaching one thing at the moment it is met, rather than all of
// it up front, is why the first-time tour can be short.
//
// Which tips there are, and when each applies, is the game's business (see
// player.js gameTips); this module keeps count and draws them.
import { h } from './ui.js';
import { t } from './i18n.js';

const KEY = 'cgtb.tips';
const REMINDERS = 3; // light reminders after the first time
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window: shown again next time */ } };

export const tipsOn = () => read().off !== true;
export function setTipsOn(on) { const v = read(); v.off = !on; write(v); if (!on) closeTips(); }
// How many times a tip has been shown (0: never: the next one is the paused explanation).
export const tipCount = (id) => Number(read().seen?.[id]) || 0;
function bump(id) { const v = read(); v.seen = { ...(v.seen || {}), [id]: tipCount(id) + 1 }; write(v); }
export function resetTips() { const v = read(); delete v.seen; v.off = false; write(v); }

export const spotlightOpen = () => !!document.querySelector('.pv-spot');
const remindedNow = new Set();
// What a tip is about: one or more elements (selectors), lit together.
const find = (at) => [].concat(at).flatMap((x) => (typeof x === 'string' ? [...document.querySelectorAll(x)] : [x])).filter((el) => el?.getClientRects().length);
function rectOf(els) {
  const rs = els.map((el) => el.getBoundingClientRect());
  const left = Math.min(...rs.map((r) => r.left)); const top = Math.min(...rs.map((r) => r.top));
  const right = Math.max(...rs.map((r) => r.right)); const bottom = Math.max(...rs.map((r) => r.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
} // reminders already shown this turn (by tip and turn)

// Picks what to show for the first tip that applies (tips: [{ id, at, title,
// text, short, remind, covers }], in order of importance; covers: other tips
// its explanation includes). key: this turn, so a reminder comes at most once
// a turn. learning: a new player (the guided first game): something new is
// explained with a pause; otherwise only short reminders, the first time too.
// Returns the tip shown, if any.
export function showTips(tips, key, { learning = true, onShow = () => {}, onOff = () => {} } = {}) {
  if (!tipsOn() || spotlightOpen()) return null;
  const shown = tips.map((tip) => ({ tip, el: find(tip.at) })).filter((x) => x.el.length);
  // Something new comes first; only then a reminder of something already seen.
  // (A tip marked `always`, e.g. a character just earned, pauses the first
  // time even after the first games.)
  const fresh = shown.find((x) => (learning || x.tip.always) && tipCount(x.tip.id) === 0);
  if (fresh) {
    bump(fresh.tip.id);
    for (const id of fresh.tip.covers || []) { if (!tipCount(id)) bump(id); remindedNow.add(`${id}:${key}`); }
    remindedNow.add(`${fresh.tip.id}:${key}`); // (no reminder of it straight after)
    spotlight(fresh.el, fresh.tip, onOff);
    onShow(fresh.tip, 'first');
    return fresh.tip;
  }
  const again = shown.find(({ tip }) => tip.remind !== false && tip.short && tipCount(tip.id) <= REMINDERS && !remindedNow.has(`${tip.id}:${key}`));
  if (!again) return null;
  remindedNow.add(`${again.tip.id}:${key}`);
  bump(again.tip.id);
  remind(again.el, again.tip.short);
  onShow(again.tip, 'reminder');
  return again.tip;
}

export function closeTips() {
  document.querySelector('.pv-spot')?.remove();
  document.querySelector('.pv-remind')?.remove();
}

// ---------------------------------------------------------------- the first time: a pause
function spotlight(at, tip, onOff) {
  closeTips();
  let els = at;
  // The table dims around each thing the tip is about (a hole each), lit with a ring.
  const dim = h('div', { class: 'pv-spot-dim' });
  const rings = h('div', { class: 'pv-spot-rings' });
  const done = h('button', { class: 'btn primary small', onclick: () => close() }, t('Got it'));
  const off = h('button', { class: 'pv-spot-off', onclick: () => { close(); setTipsOn(false); onOff(); } }, t('Turn tips off'));
  const card = h('div', { class: 'pv-spot-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': tip.title },
    h('div', { class: 'pv-spot-kicker' }, `💡 ${t('Tip')}`),
    h('b', { class: 'pv-spot-title' }, tip.title),
    h('p', {}, tip.text),
    h('div', { class: 'pv-spot-btns' }, off, done));
  const overlay = h('div', { class: 'pv-spot' }, dim, rings, card);
  const opened = Date.now();
  // A tap on the dimmed table (after a moment, so it is read) also carries on.
  overlay.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!card.contains(e.target) && Date.now() - opened > 900) close(); });
  overlay.addEventListener('click', (e) => e.stopPropagation());
  const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } };
  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    document.dispatchEvent(new CustomEvent('pv-tip-closed'));
  }
  const W = () => window.innerWidth; const H = () => window.innerHeight;
  const overlaps = (a, b, m = 6) => !(a.right + m <= b.left || a.left - m >= b.right || a.bottom + m <= b.top || a.top - m >= b.bottom);
  function place() {
    // (After a redraw, find them again.)
    if (!els.every((el) => el.isConnected)) els = find(tip.at).length ? find(tip.at) : els;
    const pad = 6;
    const boxes = els.map((el) => el.getBoundingClientRect()).map((r) => ({ left: Math.max(4, r.left - pad), top: Math.max(4, r.top - pad), right: Math.min(W() - 4, r.right + pad), bottom: Math.min(H() - 4, r.bottom + pad) }))
      .filter((r) => r.right > r.left && r.bottom > r.top);
    rings.replaceChildren(...boxes.map((r) => h('div', { class: 'pv-spot-ring', style: { left: `${r.left}px`, top: `${r.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` } })));
    const hole = (r) => `M${r.left + 12},${r.top} H${r.right - 12} Q${r.right},${r.top} ${r.right},${r.top + 12} V${r.bottom - 12} Q${r.right},${r.bottom} ${r.right - 12},${r.bottom} H${r.left + 12} Q${r.left},${r.bottom} ${r.left},${r.bottom - 12} V${r.top + 12} Q${r.left},${r.top} ${r.left + 12},${r.top} Z`;
    dim.style.clipPath = `path(evenodd, "M0,0 H${W()} V${H()} H0 Z ${boxes.map(hole).join(' ')}")`;
    const cw = card.offsetWidth; const ch = card.offsetHeight;
    const fits = (x, y) => ({ left: x, top: y, right: x + cw, bottom: y + ch });
    const ok = (r) => r.left >= 8 && r.top >= 8 && r.right <= W() - 8 && r.bottom <= H() - 8 && !boxes.some((b) => overlaps(r, b));
    let pos;
    if (W() < 700) {
      // Phones: at the top or the bottom of the screen, away from what it is
      // about, or else in the biggest space between the lit parts.
      const x = (W() - cw) / 2;
      const ys = [...boxes].sort((a, b) => a.top - b.top);
      const gaps = [];
      let from = 0;
      for (const b of ys) { if (b.top > from) gaps.push([from, b.top]); from = Math.max(from, b.bottom); }
      gaps.push([from, H()]);
      const gap = gaps.filter(([a, b]) => b - a >= ch + 16).sort((g1, g2) => (g2[1] - g2[0]) - (g1[1] - g1[0]))[0];
      pos = [fits(x, 10), fits(x, H() - ch - 10)].find(ok)
        || (gap ? fits(x, Math.max(8, Math.min(H() - ch - 8, (gap[0] + gap[1]) / 2 - ch / 2))) : fits(x, boxes.every((b) => (b.top + b.bottom) / 2 > H() / 2) ? 10 : H() - ch - 10));
    } else {
      // Beside what it is about: below, above, or to one side, clear of every lit part.
      const all = rectOf(els);
      const cands = [all, ...boxes].flatMap((r) => {
        const cx = Math.max(8, Math.min(W() - cw - 8, (r.left + r.right) / 2 - cw / 2));
        const cy = Math.max(8, Math.min(H() - ch - 8, (r.top + r.bottom) / 2 - ch / 2));
        return [fits(cx, r.bottom + 14), fits(cx, r.top - 14 - ch), fits(r.right + 14, cy), fits(r.left - 14 - cw, cy)];
      });
      pos = cands.find(ok) || fits(Math.max(8, (W() - cw) / 2), Math.max(8, H() - ch - 8));
    }
    card.style.left = `${Math.round(pos.left)}px`;
    card.style.top = `${Math.round(pos.top)}px`;
  }
  // (Phones scroll: bring it into view first.)
  const r0 = rectOf(els);
  if (r0.top < 0 || r0.bottom > window.innerHeight) els[0].scrollIntoView({ block: r0.height > window.innerHeight * 0.6 ? 'start' : 'center' });
  document.body.append(overlay);
  place();
  window.addEventListener('resize', place);
  document.addEventListener('keydown', onKey, true);
  done.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- after that: a light reminder
function remind(els, text) {
  document.querySelector('.pv-remind')?.remove();
  const note = h('div', { class: 'pv-remind', role: 'status' }, `💡 ${text}`);
  document.body.append(note);
  const r = rectOf(els);
  const w = note.offsetWidth; const ht = note.offsetHeight;
  const above = r.top - ht - 10 >= 8;
  note.classList.toggle('below', !above);
  note.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)))}px`;
  note.style.top = `${Math.round(above ? r.top - ht - 10 : Math.min(window.innerHeight - ht - 8, r.bottom + 10))}px`;
  note.style.setProperty('--px', `${Math.round(Math.max(12, Math.min(w - 12, r.left + r.width / 2 - parseFloat(note.style.left))))}px`);
  setTimeout(() => note.classList.add('out'), 5200);
  setTimeout(() => note.remove(), 5800);
}
