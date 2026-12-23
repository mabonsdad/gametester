// In-game tips: each thing worth knowing is explained when it first matters.
//
// The first time, play pauses on it: the rest of the table dims, what it is
// about stays lit, and a card explains it (Got it, or turn tips off). After
// that it is only a light reminder, a small note by the same place that fades
// by itself, a few times and then never again. Tips can be turned off (and on)
// in the menu. Teaching one thing at the moment it is met, rather than all of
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
// text, short, remind }], in order of importance). key: this turn, so a
// reminder comes at most once a turn. Returns the tip shown, if any.
export function showTips(tips, key, { onShow = () => {}, onOff = () => {} } = {}) {
  if (!tipsOn() || spotlightOpen()) return null;
  const shown = tips.map((tip) => ({ tip, el: find(tip.at) })).filter((x) => x.el.length);
  // Something new comes first; only then a reminder of something already seen.
  const fresh = shown.find((x) => tipCount(x.tip.id) === 0);
  if (fresh) {
    bump(fresh.tip.id);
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
  const ring = h('div', { class: 'pv-spot-ring' });
  const done = h('button', { class: 'btn primary small', onclick: () => close() }, t('Got it'));
  const off = h('button', { class: 'pv-spot-off', onclick: () => { close(); setTipsOn(false); onOff(); } }, t('Turn tips off'));
  const card = h('div', { class: 'pv-spot-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': tip.title },
    h('div', { class: 'pv-spot-kicker' }, `💡 ${t('Tip')}`),
    h('b', { class: 'pv-spot-title' }, tip.title),
    h('p', {}, tip.text),
    h('div', { class: 'pv-spot-btns' }, off, done));
  const overlay = h('div', { class: 'pv-spot' }, ring, card);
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
  function place() {
    // (After a redraw, find it again.)
    if (!els.every((el) => el.isConnected)) els = find(tip.at).length ? find(tip.at) : els;
    const r = rectOf(els);
    const pad = 6;
    const box = { left: Math.max(4, r.left - pad), top: Math.max(4, r.top - pad), right: Math.min(window.innerWidth - 4, r.right + pad), bottom: Math.min(window.innerHeight - 4, r.bottom + pad) };
    Object.assign(ring.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px` });
    const cw = card.offsetWidth; const ch = card.offsetHeight;
    const phone = window.innerWidth < 700;
    // Beside what it is about: below it if there is room, else above; phones
    // put it at the top or bottom of the screen, away from it.
    let top; let left;
    if (phone) {
      left = (window.innerWidth - cw) / 2;
      top = (box.top + box.bottom) / 2 > window.innerHeight / 2 ? 10 : window.innerHeight - ch - 10;
    } else {
      left = Math.max(8, Math.min(window.innerWidth - cw - 8, (box.left + box.right) / 2 - cw / 2));
      top = box.bottom + 14 + ch < window.innerHeight - 8 ? box.bottom + 14 : box.top - 14 - ch >= 8 ? box.top - 14 - ch : Math.max(8, window.innerHeight - ch - 8);
    }
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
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
