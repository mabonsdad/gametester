// The "How to play" tour: a few full-screen pages, each a picture and a
// little text. It is shown before a player's first game on a link (and again
// from the Rules buttons). Set-collection games get pages built from their
// settings, so the words follow the options in play; other games pass their
// own pages (their written rules).
import { setsCfg, setsCompiled, spiritDef } from './engine.js';
import { zoneDef } from './model.js';
import { themeOf } from './themes.js';
import { cardBack, cardFace, h } from './ui.js';
import { N_, list, locale, t, tn } from './i18n.js';

// A translated message with *bold* parts, as nodes (for a sentence with a
// word in bold: the whole sentence is one message).
const rich = (s) => String(s).split(/\*([^*]+)\*/).map((x, i) => (i % 2 ? h('b', {}, x) : x)).filter((x) => x !== '');
const M = (msg, params) => rich(t(msg, params));
const MN = (n, one, other, params) => rich(tn(n, one, other, params));

// ================================================================ seen or not
// Remembered per share link (or per project, opened from the test bench), in
// this browser. A project can set rules.tourVersion higher to show it again.
const TOUR_KEY = 'cgtb.player.tour';
export const tourKey = (project, shareToken) => (shareToken ? `s:${shareToken}` : `p:${project?.id || ''}`);
const tourVersion = (project) => Number(project?.rules?.tourVersion) || 1;
const readSeen = () => { try { return JSON.parse(localStorage.getItem(TOUR_KEY) || '{}') || {}; } catch { return {}; } };
export const tourSeen = (key, project) => (Number(readSeen()[key]) || 0) >= tourVersion(project);
export function markTourSeen(key, project) {
  try { localStorage.setItem(TOUR_KEY, JSON.stringify({ ...readSeen(), [key]: tourVersion(project) })); } catch { /* private window: shown again next time */ }
}

// ================================================================ the window
// pages: [{ id, title, text: nodes, art: node | null }]. finish: the last
// page's button. extra: { label, onClick } - a button by the page dots
// (e.g. the quick reference). tele(type, data): records what the reader did.
export function showTour({ label = t('How to play'), pages, finish = t('Done'), extra = null, onClose = () => {}, tele = () => {} }) {
  document.querySelector('.pv-tour')?.remove();
  if (!pages?.length) return null;
  const before = document.activeElement;
  let i = 0;
  let stopScene = null;
  const art = h('div', { class: 'pv-tour-art' });
  const text = h('div', { class: 'pv-tour-text', 'aria-live': 'polite' });
  const step = h('span', { class: 'pv-tour-step' });
  const dots = h('div', { class: 'pv-tour-dots', role: 'tablist', 'aria-label': t('Pages') });
  const back = h('button', { class: 'btn', onclick: () => go(i - 1) }, `◀ ${t('Back')}`);
  const next = h('button', { class: 'btn primary', onclick: () => (i === pages.length - 1 ? close('done') : go(i + 1)) });
  const skip = h('button', { class: 'pv-tour-skip', title: t('Close (Esc)'), onclick: () => close('skip') }, `${t('Skip')} ✕`);
  const page = h('div', { class: 'pv-tour-page' }, art, text);
  // When the words do not all fit (phones), a cue at the bottom says there is
  // more to read, until it is scrolled to the end; tapping it scrolls down.
  const more = h('button', { type: 'button', class: 'pv-tour-more', onclick: () => text.scrollBy({ top: text.clientHeight * 0.7, behavior: 'smooth' }) }, `▾ ${t('More below')}`);
  const moreBelow = () => more.classList.toggle('on', text.scrollHeight - text.scrollTop - text.clientHeight > 12);
  text.addEventListener('scroll', moreBelow, { passive: true });
  window.addEventListener('resize', moreBelow);
  const box = h('div', { class: 'pv-tour-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('header', { class: 'pv-tour-head' }, h('span', { class: 'pv-tour-label' }, label), step, skip),
    page,
    h('footer', { class: 'pv-tour-foot' }, back, dots, next),
    extra ? h('div', { class: 'pv-tour-extra' }, h('button', { class: 'pv-tour-link', onclick: () => { close('reference'); extra.onClick(); } }, extra.label)) : null);
  const overlay = h('div', { class: 'pv-tour' }, box);

  function go(n) {
    if (n < 0 || n >= pages.length) return;
    const dir = n >= i ? 'fwd' : 'bwd';
    i = n;
    const p = pages[i];
    page.className = `pv-tour-page pv-tour-p-${p.id} ${p.art || p.scene ? '' : 'no-art'} ${p.scene ? 'has-scene' : ''} ${dir}`;
    stopScene?.();
    stopScene = null;
    if (p.scene) {
      art.replaceChildren();
      if (p.interactive) art.removeAttribute('aria-hidden'); else art.setAttribute('aria-hidden', 'true');
      stopScene = runScene(art, p.scene, p.speed);
    } else {
      art.removeAttribute('aria-hidden');
      art.replaceChildren(p.art || '');
      p.art?.onShow?.(); // e.g. the carousel deals in again
    }
    text.replaceChildren(h('h2', {}, p.title), h('div', { class: 'pv-tour-words' }, p.text), more);
    text.scrollTop = 0;
    requestAnimationFrame(moreBelow);
    step.textContent = `${i + 1} / ${pages.length}`;
    dots.replaceChildren(...pages.map((x, k) => h('button', {
      class: `pv-tour-dot ${k === i ? 'on' : ''}`, role: 'tab', 'aria-selected': String(k === i), 'aria-label': x.title, title: x.title, onclick: () => go(k),
    })));
    back.disabled = i === 0;
    back.style.visibility = i === 0 ? 'hidden' : '';
    next.textContent = i === pages.length - 1 ? finish : `${t('Next')} ▶`;
    // Restart the page's entrance animation.
    page.classList.remove('in'); void page.offsetWidth; page.classList.add('in');
    tele('tourPage', { page: i + 1, id: p.id });
  }
  function close(how) {
    stopScene?.();
    overlay.remove();
    window.removeEventListener('resize', moreBelow);
    document.removeEventListener('keydown', onKey, true);
    tele('tourClosed', { how, page: i + 1, of: pages.length });
    onClose(how);
    if (before?.isConnected) before.focus?.();
  }
  function onKey(e) {
    if (!overlay.isConnected) return;
    if (e.key === 'Escape') { e.preventDefault(); close('skip'); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); }
    else if (e.key === 'Tab') {
      // Keep the keyboard inside the tour.
      const els = [...box.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!els.length) return;
      const k = els.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) { e.preventDefault(); els[els.length - 1].focus(); }
      else if (!e.shiftKey && k === els.length - 1) { e.preventDefault(); els[0].focus(); }
    }
    e.stopPropagation();
  }
  // Swipe left or right to turn the page.
  let sx = null; let sy = null;
  page.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  page.addEventListener('pointerup', (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx; const dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(i + (dx < 0 ? 1 : -1));
  });
  page.addEventListener('pointercancel', () => { sx = null; });

  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  tele('tourShown', { pages: pages.length });
  go(0);
  next.focus();
  return { close: () => close('closed'), el: overlay };
}

// ================================================================ moving pictures
// A page's scene: make() builds its picture and a play(A) that moves it,
// step by step. It plays, rests on its last frame, and starts again until
// the page is left. With reduced motion only the last frame is shown.
// speed < 1 plays it slower (0.8: every wait and movement takes 1.25 times as long).
const STOP = Symbol('stop');
function runScene(host, make, speed = 1) {
  const base = 1 / (speed || 1);
  let k = base;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  let gen = 0; // bumped by restart(): what the old run awaits is stopped
  const timers = new Set(); // { t, rej }
  const anims = new Set();
  const live = () => { if (!alive) throw STOP; };
  const halt = () => {
    timers.forEach((x) => { clearTimeout(x.t); x.rej(STOP); });
    timers.clear();
    anims.forEach((a) => a.cancel());
    anims.clear();
  };
  const A = {
    still,
    host,
    // Play what follows at this share of the page's speed (1 is normal).
    pace(f = 1) { k = base / (f || 1); },
    wait: (ms) => new Promise((res, rej) => {
      if (!alive) return rej(STOP);
      if (still) return res();
      const g = gen;
      const x = { rej };
      x.t = setTimeout(() => { timers.delete(x); if (alive && g === gen) res(); else rej(STOP); }, ms * k);
      timers.add(x);
    }),
    // A Web Animation that stops with the scene.
    anim(el, frames, { duration = 500, easing = 'cubic-bezier(.3,.7,.3,1)', fill = 'none', delay = 0 } = {}) {
      live();
      const a = el.animate(frames, { duration: still ? 0 : duration * k, easing, fill, delay: still ? 0 : delay * k });
      anims.add(a);
      return a.finished.then(() => { anims.delete(a); live(); return a; }, () => { throw STOP; });
    },
    // Change the layout (move cards, change classes); each element named
    // slides from where it was to where it is now.
    async flip(els, change, duration = 600) {
      live();
      const list = [...new Set(els.filter(Boolean))];
      const was = list.map((e) => e.getBoundingClientRect());
      change();
      await Promise.all(list.map((e, k) => {
        if (!e.isConnected) return null;
        const now = e.getBoundingClientRect();
        const dx = was[k].left - now.left;
        const dy = was[k].top - now.top;
        const sc = now.width && was[k].width ? was[k].width / now.width : 1;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sc - 1) < 0.01) return null;
        return A.anim(e, [{ transform: `translate(${dx}px, ${dy}px) scale(${sc})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration });
      }));
    },
    // Move a card into another place (before `before`); the cards it leaves
    // and joins shift along with it.
    async move(el, parent, { before = null, then = null, duration = 650 } = {}) {
      const others = [...(el.parentElement?.children || []), ...parent.children].filter((x) => x !== el);
      await A.flip([el, ...others], () => { parent.insertBefore(el, before); then?.(); }, duration);
    },
    // Fly a card to a player (shrinking), then it is gone.
    async flyTo(el, target, duration = 700) {
      const a = el.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      el.style.zIndex = '6';
      await A.anim(el, [{ transform: 'none', opacity: 1 }, { transform: `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.3)`, opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' });
      el.remove();
    },
    // Turn a card over: `next` takes its place halfway.
    async turn(el, next, duration = 360) {
      await A.anim(el, [{ transform: 'none' }, { transform: 'scaleX(0)' }], { duration: duration / 2, easing: 'ease-in' });
      el.replaceWith(next);
      await A.anim(next, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: duration / 2, easing: 'ease-out' });
      return next;
    },
    // Bring a card up big in the middle, with its rule ringed and a note
    // under it, then put it back.
    async zoom(el, note, hold = 2400) {
      const hr = host.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const bubble = h('div', { class: 'pv-tour-note' }, note);
      host.append(bubble);
      const room = hr.height - bubble.offsetHeight - 30;
      const scale = Math.max(1.2, Math.min(2.6, (room * 0.92) / r.height, (hr.width * 0.7) / r.width));
      const cx = hr.left + hr.width / 2;
      const cy = hr.top + 12 + room / 2;
      const to = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(${scale})`;
      el.classList.add('pv-tour-zoomed');
      const dim = h('div', { class: 'pv-tour-dim' });
      host.insertBefore(dim, bubble);
      const big = el.animate([{ transform: 'none' }, { transform: to }], { duration: still ? 0 : 650 * k, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
      anims.add(big);
      A.anim(bubble, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 350, fill: 'backwards' }).catch(() => {});
      await A.wait(still ? 0 : 650);
      el.classList.add('pv-tour-ring');
      await A.wait(hold);
      el.classList.remove('pv-tour-ring');
      const back = A.anim(el, [{ transform: to }, { transform: 'none' }], { duration: 500 });
      big.cancel();
      anims.delete(big);
      bubble.remove();
      dim.remove();
      await back;
      el.classList.remove('pv-tour-zoomed');
    },
    // A short glow on something that just changed (a set made, a pile taken).
    flash: (el, kind = 'gold') => {
      el.classList.remove('pv-tour-flash', 'red');
      void el.offsetWidth;
      el.classList.add('pv-tour-flash');
      if (kind === 'red') el.classList.add('red');
    },
  };
  // A scene can start itself again (e.g. from a tab the player picked):
  // whatever it is waiting on stops, and make() runs afresh.
  const ctl = { restart: () => { gen += 1; halt(); if (still) run(); } };
  const run = async () => {
    const mine = gen;
    while (alive && mine === gen) {
      const s = make(ctl);
      host.replaceChildren(s.el);
      try {
        await s.play(A);
        if (still) return;
        await A.wait(s.rest ?? 3000);
      } catch (e) {
        if (e !== STOP) { console.error(e); return; } // eslint-disable-line no-console
        if (!alive) return;
        if (mine !== gen) { run(); return; }
      }
    }
    if (alive && !still && mine !== gen) run(); // restarted between two steps
  };
  run();
  return () => {
    alive = false;
    halt();
  };
}

// ================================================================ set games
// The pages for a set-collection game. opts.highScores: the link keeps a
// high score table. opts.inGame: opened during a game (words for the table
// rather than the next screen).
// brief: the first-time tour, without what the game explains as it comes up
// (how the face-up cards start, what you can do on your turn, the hand limit:
// see the tips in player.js).
export function setsTourPages(project, { highScores = false, inGame = false, brief = false } = {}) {
  const S = setsCfg(project);
  const th = themeOf(project);
  const r = project.rules || {};
  const byId = Object.fromEntries(project.cards.map((c) => [c.id, c]));
  // The cards in this player's deck (some are left out until earned: progress.js).
  const deck = project.cards.filter((c) => !(project.leftOut || []).includes(c.id));
  const C = setsCompiled(project, null, null);
  const face = (id, extra = '') => (byId[id] ? cardFace(byId[id], { extraClass: `pv-tour-card ${extra}` }) : null);
  const backCard = (extra = '') => cardBack(project, { extraClass: `pv-tour-card ${extra}` });
  const zl = (id) => {
    const def = zoneDef(project, id);
    if (!def) return '';
    return th.symbols?.[id] ? `${th.symbols[id]} ${def.name}` : def.name;
  };
  // "Day" (the zone's short name: without "sets"), and "☀️ Day".
  const short = (id) => { const def = zoneDef(project, id); return def ? def.shortName || def.name.replace(/ sets?$/i, '') : ''; };
  const zs = (id) => (th.symbols?.[id] ? `${th.symbols[id]} ${short(id)}` : short(id));
  const scoreZones = (S.zones || []).filter((z) => zoneDef(project, z.zone));
  const mult = (id) => Number(scoreZones.find((z) => z.zone === id)?.multiplier) || 1;
  const market = zoneDef(project, S.marketZone)?.name || t('face-up cards');
  const marketLc = market.toLowerCase();
  const B = (x) => h('b', {}, x);
  const P = (...x) => h('p', {}, ...x);
  const n = Number(S.actions) || 1;
  const limit = Number(S.handLimit) || 0;
  const showCount = (project.setup || []).filter((o) => o.op === 'move' && o.to === S.marketZone).reduce((a, o) => a + (Number(o.count) || 0), 0) || 4;
  const day = S.giveZone && scoreZones.find((z) => z.zone === S.giveZone) ? S.giveZone : null;
  const night = scoreZones.find((z) => z.zone !== day && (z.secret || zoneDef(project, z.zone)?.faceUp === false))?.zone
    || scoreZones.find((z) => z.zone !== day)?.zone || null;

  // Example sets: each set with its cards spelled out, then a small one and a
  // bigger one built on it (a Dinner that grows into Magic).
  const examples = C.combos.map((cb) => {
    const ids = [];
    for (const s of cb.slots) {
      if (!s.ids) return null;
      const list = [...s.ids].filter((id) => byId[id]);
      const k = s.min ?? s.count;
      if (!k || list.length < (s.distinct ? k : 1)) return null;
      ids.push(...(s.distinct ? list.slice(0, k) : Array(k).fill(list[0])));
    }
    if (ids.some((id) => ids.filter((x) => x === id).length > (Number(byId[id].count) || 0))) return null;
    const pts = cb.scoreless ? 0 : C.pointsOf(cb, ids);
    return pts > 0 ? { cb, ids, pts } : null;
  }).filter(Boolean);
  const within = (small, big) => small.every((id) => small.filter((x) => x === id).length <= big.filter((x) => x === id).length);
  let pair = null;
  for (const a of examples) {
    for (const b of examples) {
      if (b.ids.length <= a.ids.length || b.ids.length > 4 || !within(a.ids, b.ids)) continue;
      if (!pair || b.pts - a.pts > pair[1].pts - pair[0].pts) pair = [a, b];
    }
  }
  if (!pair && examples.length) {
    const sorted = [...examples].sort((a, b) => a.ids.length - b.ids.length || a.pts - b.pts);
    pair = [sorted[0], sorted.find((x) => x !== sorted[0] && x.ids.length <= 4) || null];
  }
  const [small, big] = pair || [null, null];
  const added = small && big ? big.ids.filter((id, k) => big.ids.slice(0, k + 1).filter((x) => x === id).length > small.ids.filter((x) => x === id).length) : [];
  const inSet = new Set([...(big?.ids || []), ...(small?.ids || [])]);
  const lone = deck.find((c) => !inSet.has(c.id) && c.image) || deck.find((c) => !inSet.has(c.id));
  const val = (id) => (C.wild.has(id) ? null : Number(C.values[id]) || 0);
  const variety = (k) => {
    const pics = deck.filter((c) => c.image);
    const list = pics.length >= 3 ? pics : deck;
    return Array.from({ length: k }, (_, j) => list[(j * 3 + 1) % list.length]?.id);
  };

  const pages = [];

  // 1. The scene.
  const story = r.intro?.trim() || [th.tagline && t(th.tagline), project.description].filter(Boolean).join(' ') || String(r.overview || '').split('\n')[0];
  pages.push({
    id: 'intro',
    title: project.name,
    art: h('div', { class: 'pv-tour-fan' }, backCard('back'), variety(5).map((id, k) => face(id, `f${k}`))),
    text: [
      story ? h('p', { class: 'pv-tour-story' }, story) : null,
      // The game in a line (the theme's premise, else its tagline), in bold.
      th.premise ? h('p', { class: 'pv-tour-tagline' }, t(th.premise))
        : th.tagline && r.intro?.trim() ? h('p', { class: 'pv-tour-tagline' }, t(th.tagline)) : null,
      inGame ? P(t('Here is how the game works.')) : null,
    ],
  });


  // ---------------------------------------------------------------- scene parts
  // Drawn with the game's own classes, so a set made, a lone card and a
  // covered pile look just as they do at the table.
  const people = [[t('You'), '🙂'], ...(th.opponents || []).slice(0, 3).map(([nm, em]) => [t(nm), em])];
  while (people.length < 4) people.push([t('Player {n}', { n: people.length + 1 }), '🧑']);
  const playersRow = (k = 4) => h('div', { class: 'pv-tour-players' }, people.slice(0, k).map(([nm, em]) => h('span', { class: 'pv-tour-who' }, h('span', { class: 'pv-tour-av' }, em), nm)));
  const setTurn = (row, k) => row.querySelectorAll('.pv-tour-who').forEach((e, j) => e.classList.toggle('on', j === k));
  const whoEl = (row, k) => row.querySelectorAll('.pv-tour-who')[k];
  const caption = () => h('div', { class: 'pv-tour-cap' });
  const say = (el, ...x) => el.replaceChildren(h('span', {}, ...x));
  const sayCap = say;
  const isKey = (id, label) => new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i').test(byId[id]?.rules || '');
  const keyOf = (ex) => ex.ids.find((id) => isKey(id, ex.cb.label)) || ex.ids[0];
  // The card that makes the set goes in front of the pile (last), as in the game.
  const keyLastEls = (els, label) => [...els.filter((e) => !isKey(e.dataset.def, label)), ...els.filter((e) => isKey(e.dataset.def, label))];
  const card = (id, extra = '') => { const el = face(id, extra); if (el) el.dataset.def = id; return el; };
  const ruleOf = (id) => h('span', {}, h('b', {}, `${byId[id].name}: `), byId[id].rules || byId[id].description || '');
  // A set as its card says it, after the card that makes it: "+ 1 x Villager + 1 x Werewolf".
  const plusList = (ex, keyId) => {
    const rest = [...ex.ids];
    rest.splice(rest.indexOf(keyId), 1);
    const n = {};
    rest.forEach((id) => { n[id] = (n[id] || 0) + 1; });
    return Object.entries(n).map(([id, k]) => `+ ${k} x ${byId[id].name}`).join(' ');
  };
  const and = (xs) => list(xs);
  const aCard = (id) => t('a {card}', { card: byId[id].name });
  const calc = (pts, m) => (m === 1 ? `${pts}` : `${pts} ×${m} = ${pts * m}`);
  // A zone panel like your own Day or Night sets.
  const zonePanel = (zid) => {
    const def = zoneDef(project, zid);
    const m = mult(zid);
    const pts = h('span', {}, '0');
    const sets = h('div', { class: 'pv-sets' });
    const el = h('div', { class: `pv-my-zone pv-zone-def-${zid}` },
      h('div', { class: 'pv-zone-label' }, h('b', {}, def.name), ` ×${m}`, h('span', { class: 'pv-zone-desc' }, def.faceUp === false || zid === night ? ` · ${t('face down')}` : ` · ${t('face up')}`), ' · ', pts, ` ${t('pts')}`),
      sets);
    return { el, sets, setPts: (n) => { pts.textContent = String(n); }, m };
  };
  const loneGroup = (secret = false) => {
    const cards = h('div', { class: 'pv-tg-cards' });
    const label = h('div', { class: 'pv-tg-label' }, secret ? t('not in a set yet') : t('lone - others can use these'));
    return { el: h('div', { class: `pv-tg loose pv-tour-side ${secret ? '' : 'risk'}` }, cards, label), cards, label };
  };
  // The made set's label, as the game writes it.
  const setLabel = (g, ex, m) => g.label.replaceChildren(`🔒 ${ex.cb.label} `, h('span', { class: 'pv-tg-calc' }, calc(ex.pts, m)), h('span', { class: 'pv-tg-total' }, String(ex.pts * m)));
  // The table: the deck and the draw piles (empty places for those still to come).
  const tableBox = (startLeft) => {
    const count = h('b', {}, String(startLeft));
    const deck = h('div', { class: 'pv-pile', style: { '--depth': 5 } }, backCard(), h('span', { class: 'pv-pile-count' }, count, h('small', {}, t('cards left'))));
    const slots = Array.from({ length: showCount }, (_, k) => h('div', { class: 'pv-tour-slot', dataset: { k: k + 1 } }));
    const el = h('div', { class: 'pv-table pv-tour-table' }, h('div', { class: 'pv-zones' },
      h('div', { class: 'pv-zone pv-role-draw' }, h('div', { class: 'pv-zone-cards' }, deck), h('div', { class: 'pv-tour-under' }, t('deck'))),
      h('div', { class: 'pv-zone pv-role-market' }, h('div', { class: 'pv-zone-cards' }, slots), h('div', { class: 'pv-tour-under' }, t('draw piles')))));
    let left = startLeft;
    const tb = {
      el, deck, slots,
      top: (k) => [...slots[k].querySelectorAll(':scope > .card')].pop() || null,
      // Off the deck, face down, into a draw pile, then turned face up.
      async deal(A, k, id) {
        const c = backCard('pv-tour-flying');
        deck.append(c);
        left -= 1;
        count.textContent = String(left);
        await A.move(c, slots[k], { then: () => c.classList.remove('pv-tour-flying'), duration: 600 });
        delete slots[k].dataset.k;
        return A.turn(c, card(id));
      },
      put(k, id) { const c = card(id); slots[k].append(c); delete slots[k].dataset.k; return c; },
      putBack(k) { const c = backCard(); slots[k].append(c); delete slots[k].dataset.k; return c; },
      // Off the deck into a draw pile, staying face down.
      async dealDown(A, k) {
        const c = backCard('pv-tour-flying');
        deck.append(c);
        left -= 1;
        count.textContent = String(left);
        await A.move(c, slots[k], { then: () => c.classList.remove('pv-tour-flying'), duration: 600 });
        return c;
      },
      reveal: (A, k, id) => A.turn(tb.top(k), card(id)),
    };
    return tb;
  };
  // A card's pile: the cards under the top one (the game's covered look).
  const cover = (el, n) => {
    el.classList.add('pv-covered');
    el.style.setProperty('--under', Math.min(3, n));
    el.querySelector('.pv-under')?.remove();
    el.append(h('span', { class: 'pv-under' }, h('b', {}, `+${n}`), h('small', {}, t('under'))));
  };
  // A set's worth in words: its bonus (cards score too) or its points.
  const worth = (pts) => (S.cardsScore ? t('bonus {n}', { n: pts }) : tn(pts, '{n} point', '{n} points'));
  const handRow = (ids) => h('div', { class: 'pv-tour-handrow' }, ids.map((id) => card(id)));

  // 2. Sets are the game: a card's rule, a lone card, the set made, then grown.
  if (small) {
    const key = keyOf(small);
    const partners = small.ids.filter((id, k) => k !== small.ids.indexOf(key));
    const filler = lone?.id;
    pages.push({
      id: 'sets',
      title: t('How to Play'),
      speed: 0.8,
      scene: () => {
        const dz = zonePanel(day || scoreZones[0].zone);
        const hand = handRow([key, ...partners, ...added, filler].filter(Boolean));
        const cap = caption();
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-sets' }, cap, dz.el, h('div', { class: 'pv-tour-handwrap' }, hand, h('div', { class: 'pv-tour-under' }, t('your hand'))));
        const inHand = (id) => [...hand.children].find((c) => c.dataset.def === id);
        return {
          el,
          async play(A) {
            say(cap, t('Every card says which set it makes'));
            await A.wait(900);
            await A.zoom(inHand(key), ruleOf(key), 2600);
            say(cap, t('Play the {card}...', { card: byId[key].name }));
            const g = loneGroup();
            dz.sets.append(g.el);
            await A.move(inHand(key), g.cards);
            A.flash(g.el, 'red');
            say(cap, t('A card in no set is a lone card: it scores nothing, and others can use it'));
            await A.wait(2600);
            say(cap, t('...add the {cards}...', { cards: and(partners.map((id) => byId[id].name)) }));
            for (const id of partners) await A.move(inHand(id), g.cards);
            await A.wait(500);
            // The set is made: side by side first, then stacked like the game.
            g.el.className = 'pv-tg stacked pv-tour-side';
            setLabel(g, small, dz.m);
            dz.setPts(small.pts * dz.m);
            A.flash(g.el);
            say(cap, ...MN(small.pts, 'A *{set}*! {n} point, ×{m} in your {zone}', 'A *{set}*! {n} points, ×{m} in your {zone}', { set: small.cb.label, m: dz.m, zone: zoneDef(project, day || scoreZones[0].zone).name }));
            await A.wait(2200);
            const cards = [...g.cards.children];
            await A.flip(cards, () => { g.el.classList.remove('pv-tour-side'); dz.sets.classList.add('vertical'); g.cards.replaceChildren(...keyLastEls(cards, small.cb.label)); }, 700);
            say(cap, t('A set is stacked: its cards are locked together and safe'));
            await A.wait(2200);
            if (!big) return;
            say(cap, t('Sets can grow'));
            await A.zoom(inHand(added[0]), ruleOf(added[0]), 2200);
            say(cap, t('Add the {cards}...', { cards: and(added.map((id) => byId[id].name)) }));
            await A.flip([...g.cards.children], () => { g.el.classList.add('pv-tour-side'); dz.sets.classList.remove('vertical'); }, 450);
            for (const id of added) await A.move(inHand(id), g.cards);
            setLabel(g, big, dz.m);
            dz.setPts(big.pts * dz.m);
            A.flash(g.el);
            say(cap, ...MN(big.pts, 'Now it is *{set}*: {n} point, ×{m}', 'Now it is *{set}*: {n} points, ×{m}', { set: big.cb.label, m: dz.m }));
            await A.wait(1600);
            const all = [...g.cards.children];
            await A.flip(all, () => { g.el.classList.remove('pv-tour-side'); dz.sets.classList.add('vertical'); g.cards.replaceChildren(...keyLastEls(all, big.cb.label)); }, 700);
          },
        };
      },
      text: [
        P(...M("Collect cards into *sets* that represent each role's powers."), S.cardsScore ? ` ${t('Every card scores its value, and a set adds a bonus on top.')}` : ''),
        P(t('Each role card says which set it makes: the {card}\'s is "{set}: {parts}" so a {set} set is a {card} laid on top of {partners} ({worth}).', {
          card: byId[key].name, set: small.cb.label, parts: plusList(small, key), partners: and(partners.map(aCard)), worth: worth(small.pts),
        })),
        big ? P(t('Add {cards} and it becomes the {card}\'s power "{set}: {parts}" ({worth}): small sets grow or are recombined into bigger ones.', {
          cards: and(added.map(aCard)), card: byId[keyOf(big)].name, set: big.cb.label, parts: plusList(big, keyOf(big)), worth: worth(big.pts),
        })) : null,
        P([S.arrange === 'auto' ? t('Your cards sort themselves into the best sets as you play them.') : null,
          S.cardsScore ? null : t('Only cards in a set score: a card in no set (a lone card) scores nothing.')].filter(Boolean).join(' ')),
        P(...M('Every set and its points is in *📜 Sets & scores* during the game.')),
      ],
    });
  }

  // 3. Starting the game: the draw piles start face down; one more is turned
  // face up each turn of the first round.
  const handStart = (project.setup || []).filter((o) => o.op === 'deal' && /hand/.test(o.to || '')).reduce((a, o) => a + (Number(o.count) || 0), 0);
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  // (Numbers in words in English; as figures in other languages.)
  const say0 = (k) => (locale() === 'en' ? words[k] || String(k) : String(k));
  const upper = (s) => `${s[0].toUpperCase()}${s.slice(1)}`;
  if (S.marketRamp && S.marketZone && !brief) {
    const deal = variety(12).concat(variety(12).reverse());
    // Who takes what: [slot, ...]. The second player takes a face-down card
    // blind, so its gap is filled face down.
    const picks = [0, showCount - 1, 1, 2, 0];
    pages.push({
      id: 'ramp',
      title: t('Starting the Game'),
      scene: () => {
        const row = playersRow();
        const cap = caption();
        const tb = tableBox(64 - showCount);
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-ramp' }, row, cap, tb.el);
        for (let k = 0; k < showCount; k++) tb.putBack(k);
        const up = new Set();
        let d = 0;
        return {
          el,
          async play(A) {
            say(cap, tn(showCount, '{w} card is laid face down', '{w} cards are laid face down', { w: upper(say0(showCount)) }));
            await A.wait(1600);
            for (let turn = 1; turn <= showCount + 1; turn++) {
              const k = (turn - 1) % people.length;
              setTurn(row, k);
              const who = h('b', {}, t('Turn {n} · {name}', { n: turn, name: people[k][0] }));
              if (turn <= showCount) {
                say(cap, who, ` · ${t('one more card is turned face up')}`);
                await A.wait(700);
                const slot = [...Array(showCount).keys()].find((j) => !up.has(j));
                const c = await tb.reveal(A, slot, deal[d++]);
                up.add(slot);
                A.flash(c);
                await A.wait(700);
                say(cap, who, ` · ${t('{n} face up', { n: up.size })}`);
              } else say(cap, who, ` · ${t('all {n} face up from now on', { n: showCount })}`);
              await A.wait(900);
              // They pick up a card; the deck fills the gap the same way up.
              const from = picks[turn - 1] ?? 0;
              const blind = !up.has(from);
              if (blind) say(cap, who, ` · ${t('takes a face-down card, blind')}`);
              const top = tb.top(from);
              top.classList.add('pv-drawable');
              await A.wait(blind ? 1200 : 600);
              await A.flyTo(top, whoEl(row, k));
              await A.wait(250);
              if (blind) {
                await tb.dealDown(A, from);
                say(cap, who, ` · ${t('its place is filled face down')}`);
                await A.wait(1200);
              } else await tb.deal(A, from, deal[d++]);
              await A.wait(turn === showCount + 1 ? 400 : 700);
            }
            setTurn(row, -1);
            say(cap, t('From turn {turn}: always {n} face up, and the deck fills each gap', { turn: showCount + 1, n: showCount }));
          },
        };
      },
      text: [
        P(t('At the start of the game you will be dealt {hand} cards, and there will be {n} face-down cards to draw from in the centre of the table, along with the deck.', { hand: say0(handStart || 3), n: say0(showCount) })),
        P(t('To help make things fair, at the start of the game only one of the cards is turned face up, and Player 1 can choose that known card or any of the face-down cards.')),
        P(...M('Each turn of the first round, one more card is turned face up (2 for the second player, 3 for the third) until there are *{n}*. From then on there are always {n} face-up cards until they run out and the game finishes.', { n: showCount })),
        P(S.draw === false ? t('The {n} cards are replaced from the deck whenever one is taken, and in the basic game no player can pick up from the deck.', { n: showCount }) : t('The {n} cards are replaced from the deck whenever one is taken.', { n: showCount })),
      ],
    });
  }

  // 4. Day and Night: play to your left (face up, more points, but lone
  // cards can be stolen) or to your right (face down and safe).
  const takeTo = S.takeTo || [];
  const own = (S.giveFrom || ['hand']).includes(S.giveZone);
  if (day && night) {
    const shown = big || small || examples[0];
    const bait = small ? small.ids.find((id) => id !== keyOf(small)) : variety(3)[0];
    const hook = small ? keyOf(small) : null;
    const hidden = variety(3)[2];
    const dayName = zoneDef(project, day).name;
    const nightName = zoneDef(project, night).name;
    pages.push({
      id: 'zones',
      title: t('{day}, {night} and stealing', { day: short(day), night: short(night) }),
      scene: () => {
        const row = playersRow(2);
        const cap = caption();
        const dz = zonePanel(day);
        const nz = zonePanel(night);
        if (shown) {
          const sg = { el: h('div', { class: 'pv-tg stacked' }, h('div', { class: 'pv-tg-cards' }, keyLastEls(shown.ids.map((id) => card(id)), shown.cb.label)), h('div', { class: 'pv-tg-label' })) };
          sg.label = sg.el.lastChild;
          setLabel(sg, shown, dz.m);
          dz.sets.classList.add('vertical');
          dz.sets.append(sg.el);
          dz.setPts(shown.pts * dz.m);
        }
        const lg = loneGroup();
        const ng = loneGroup(true);
        ng.label.textContent = t('face down: only you see them');
        ng.cards.append(backCard(), backCard());
        nz.sets.append(ng.el);
        const hand = handRow([bait, hidden].filter(Boolean));
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-zones' }, row, cap,
          h('div', { class: 'pv-tour-zonepair' }, dz.el, nz.el),
          h('div', { class: 'pv-tour-handwrap small' }, hand, h('div', { class: 'pv-tour-under' }, t('your hand'))));
        const inHand = (id) => [...hand.children].find((c) => c.dataset.def === id);
        return {
          el,
          async play(A) {
            setTurn(row, 0);
            say(cap, t('Your turn: play a card to your left or your right'));
            await A.wait(1800);
            say(cap, h('b', {}, `◀ ${t('Left: {zone}', { zone: dayName })}`), ` · ${t('face up, ×{m} points', { m: dz.m })}`);
            dz.sets.append(lg.el);
            await A.move(inHand(bait), lg.cards);
            A.flash(dz.el);
            await A.wait(1800);
            say(cap, ...M('*Pro:* ×{m} points · *Con:* everyone sees it, and a lone card can be stolen', { m: dz.m }));
            A.flash(lg.el, 'red');
            await A.wait(3000);
            say(cap, h('b', {}, `${t('Right: {zone}', { zone: nightName })} ▶`), ` · ${t('face down, ×{m}', { m: nz.m })}`);
            const c = inHand(hidden);
            await A.move(c, ng.cards);
            await A.turn(c, backCard());
            A.flash(nz.el);
            await A.wait(1800);
            say(cap, ...M('*Pro:* secret and safe · *Con:* only ×{m} points', { m: nz.m }));
            await A.wait(3000);
            if (!hook || !S.giveZone || !S.captureZone) return;
            setTurn(row, 1);
            say(cap, ...M("*{name}*'s turn: your lone {card} is at risk", { name: people[1][0], card: byId[bait].name }));
            A.flash(lg.el, 'red');
            await A.wait(2000);
            // The rival plays the card that completes a set with it...
            const theirs = card(hook, 'pv-tour-flying');
            whoEl(row, 1).append(theirs);
            say(cap, ...M('*{name}* plays a {card} into your {zone}...', { name: people[1][0], card: byId[hook].name, zone: dayName }));
            await A.move(theirs, lg.cards, { then: () => theirs.classList.remove('pv-tour-flying') });
            lg.el.className = 'pv-tg stacked pv-tour-side';
            setLabel(lg, small, dz.m);
            A.flash(lg.el, 'red');
            say(cap, ...M('...it makes *{set}* - so {name} steals the set for their {zone}', { set: small.cb.label, name: people[1][0], zone: nightName }));
            await A.wait(2000);
            await A.flyTo(lg.el, whoEl(row, 1), 800);
            setTurn(row, -1);
            say(cap, t('Finish a set in one turn and nothing is left lone to steal'));
          },
        };
      },
      text: [
        P(...M('On their turn players will play cards in front of them, on your left in *{day}* or on your right in *{night}* to build sets.', { day: zs(day), night: zs(night) })),
        P(...M('*Any card can go in either {day} or {night}.*', { day: short(day), night: short(night) })),
        P(...M('Cards in the *{day}* (left) are face up and sets score a ×{m} bonus. Everyone can see what you are collecting, and a lone card (a card not in a set) can be stolen: on their turn another player can add a card that completes a set with it, and take the whole set.', { day: zs(day), m: mult(day) })),
        P(...(mult(night) === 1 ? M('Cards in the *{night}* (right) are face down, and sets and lone cards are secret and safe: nobody can steal them, but no bonus.', { night: zs(night) })
          : M('Cards in the *{night}* (right) are face down, and sets and lone cards are secret and safe: nobody can steal them, but they score only ×{m}.', { night: zs(night), m: mult(night) }))),
        P(...M('Tip: finish or reconfigure your sets in your *{zone}* within one turn so there are no lone cards to steal.', { zone: zl(day) })),
      ],
    });
  }

  // 5. The actions, one tab each (Pick up, Play, Steal), played in turn; a
  // tab can be picked to see that one again.
  const canPick = takeTo.length || S.swap;
  const actName = S.giveZone ? (S.captureZone ? t('Steal') : t('Give')) : null;
  const playZone = day || scoreZones[0]?.zone;
  const lure = small ? small.ids.find((id) => id !== keyOf(small)) : null; // their lone card
  const hookId = small ? keyOf(small) : null; // the card that completes a set with it
  const canSteal = !!(actName && S.captureZone && lure && hookId && day);
  const zn = (zid) => zoneDef(project, zid)?.name || zid;
  const tabs = [
    canPick ? { id: 'pick', icon: '⤴', name: t('Pick up') } : null,
    playZone ? { id: 'play', icon: '⤵', name: t('Play') } : null,
    canSteal ? { id: 'steal', icon: '⇄', name: actName } : null,
  ].filter(Boolean);
  let firstTab = 0; // where the scene starts (a tab the player picked)
  const pool = variety(12);
  pages.push({
    id: 'actions',
    title: tn(n, 'Your turn: {n} action', 'Your turn: {n} actions'),
    interactive: true,
    scene: (ctl) => {
      const cap = caption();
      const stage = h('div', { class: 'pv-tour-stage' });
      const tabEls = tabs.map((tb, k) => h('button', {
        type: 'button', role: 'tab', class: 'pv-tour-tab', 'aria-selected': 'false',
        onclick: () => { firstTab = k; ctl?.restart(); },
      }, h('i', { class: 'pv-tour-tab-fill', 'aria-hidden': 'true' }), h('span', { 'aria-hidden': 'true' }, tb.icon), h('span', {}, ` ${tb.name}`)));
      const bar = h('div', { class: 'pv-tour-tabs', role: 'tablist', 'aria-label': t('Actions') }, tabEls);
      const el = h('div', { class: 'pv-tour-scene pv-tour-s-acts' }, bar, cap, stage);
      // The playing tab lights up and fills as its captions go by.
      let cur = -1;
      let step = 0;
      const fill = (p) => tabEls[cur]?.style.setProperty('--p', String(Math.min(1, p)));
      const onTab = (k) => {
        cur = k;
        step = 0;
        tabEls.forEach((e, j) => { e.classList.toggle('on', j === k); e.setAttribute('aria-selected', String(j === k)); e.style.setProperty('--p', '0'); });
      };
      const steps = {
        pick: 3 + (night ? 1 : 0) + (S.draw === false ? 1 : 0),
        play: 2 + (small ? 1 : 0) + (night && night !== playZone ? 1 : 0),
        steal: 4,
      };
      const say = (c, ...x) => { sayCap(c, ...x); step += 1; if (cur >= 0) fill(step / (steps[tabs[cur].id] || 1)); };
      const hand = (ids) => {
        const row = handRow(ids);
        return { row, el: h('div', { class: 'pv-tour-handwrap' }, row, h('div', { class: 'pv-tour-under' }, t('your hand'))) };
      };
      const inRow = (row, id) => [...row.children].find((c) => c.dataset.def === id);
      // Each tab: build its picture, then play it.
      const play = {
        async pick(A) {
          const tb = tableBox(40);
          pool.slice(0, showCount).forEach((id, k) => tb.put(k, id));
          const hd = hand([pool[6], pool[7]]);
          const nz = night ? zonePanel(night) : null;
          const ng = nz ? loneGroup(true) : null;
          if (ng) { ng.label.textContent = t('face down'); ng.cards.append(backCard()); nz.sets.append(ng.el); }
          stage.replaceChildren(tb.el, h('div', { class: 'pv-tour-row' }, hd.el, nz?.el));
          say(cap, t('Pick up one of the {n} cards in the centre', { n: showCount }));
          tb.slots.forEach((sl, k) => tb.top(k)?.classList.add('pv-drawable'));
          await A.wait(1800);
          tb.slots.forEach((sl, k) => tb.top(k)?.classList.remove('pv-drawable'));
          say(cap, ...M('*Into your hand* to play later'));
          await A.move(tb.top(1), hd.row);
          await A.wait(500);
          say(cap, t('The deck fills the gap'));
          await tb.deal(A, 1, pool[8]);
          await A.wait(1300);
          if (ng) {
            say(cap, ...M('*Or straight to your {zone}*: face down and safe, still one action', { zone: zn(night) }));
            const c = tb.top(3);
            await A.move(c, ng.cards);
            await A.turn(c, backCard());
            A.flash(nz.el);
            await A.wait(900);
            await tb.deal(A, 3, pool[9]);
            await A.wait(1300);
          }
          if (S.draw === false) {
            say(cap, t('You never pick up blind from the deck'));
            A.flash(tb.deck, 'red');
            await A.wait(2200);
          }
        },
        async play(A) {
          const dz = zonePanel(playZone);
          const nz = night && night !== playZone ? zonePanel(night) : null;
          const a2 = small ? small.ids : [pool[2], pool[4]];
          const hd = hand([...a2, pool[5]]);
          const dg = loneGroup();
          dz.sets.append(dg.el);
          const ng = nz ? loneGroup(true) : null;
          if (ng) { ng.label.textContent = t('face down'); nz.sets.append(ng.el); }
          stage.replaceChildren(h('div', { class: 'pv-tour-zonepair' }, dz.el, nz?.el), hd.el);
          say(cap, t('Play a card from your hand'));
          await A.wait(1500);
          say(cap, h('b', {}, `◀ ${t('To your {zone}', { zone: zn(playZone) })}`), `: ${t('face up, ×{m} points', { m: dz.m })}`);
          await A.move(inRow(hd.row, a2[0]), dg.cards);
          A.flash(dg.el, 'red');
          await A.wait(1600);
          if (small) {
            say(cap, t('A second action finishes the {set}: a set, safe from stealing', { set: small.cb.label }));
            for (const id of a2.slice(1)) await A.move(inRow(hd.row, id), dg.cards);
            dg.el.className = 'pv-tg stacked pv-tour-side';
            setLabel(dg, small, dz.m);
            dz.setPts(small.pts * dz.m);
            A.flash(dg.el);
            await A.wait(2200);
          }
          if (ng) {
            say(cap, h('b', {}, `${t('Or to your {zone}', { zone: zn(night) })} ▶`), `: ${t('face down, ×{m}', { m: nz.m })}`);
            const c = inRow(hd.row, pool[5]);
            await A.move(c, ng.cards);
            await A.turn(c, backCard());
            A.flash(nz.el);
            await A.wait(2000);
          }
        },
        async steal(A) {
          const rz = zonePanel(day);
          rz.el.querySelector('.pv-zone-label b').textContent = t("{name}'s {zone}", { name: people[1][0], zone: zn(day) });
          const rg = loneGroup();
          rg.cards.append(card(lure));
          rz.sets.append(rg.el);
          const nz = zonePanel(S.captureZone);
          nz.el.querySelector('.pv-zone-label b').textContent = t('Your {zone}', { zone: zn(S.captureZone) });
          const ng = loneGroup(true);
          ng.label.textContent = t('face down');
          nz.sets.append(ng.el);
          const hd = hand([hookId, pool[3]]);
          // Their Day on top, apart from your own things below it.
          rz.el.classList.add('pv-tour-theirs');
          stage.replaceChildren(rz.el, h('div', { class: 'pv-tour-row' }, hd.el, nz.el));
          say(cap, ...M('*{name}* has a lone {card} in their {zone}', { name: people[1][0], card: byId[lure].name, zone: zn(day) }));
          A.flash(rg.el, 'red');
          await A.wait(2200);
          say(cap, t('Play your {card} into their {zone}...', { card: byId[hookId].name, zone: zn(day) }));
          await A.move(inRow(hd.row, hookId), rg.cards);
          rg.el.className = 'pv-tg stacked pv-tour-side';
          setLabel(rg, small, rz.m);
          A.flash(rg.el);
          await A.wait(1200);
          say(cap, ...M('...it makes *{set}*, so the whole set is yours, face down in your {zone}', { set: small.cb.label, zone: zn(S.captureZone) }));
          await A.wait(1000);
          const cards = [...rg.cards.children];
          await A.flip(cards, () => { rg.el.remove(); ng.cards.append(...cards); }, 800);
          for (const c of cards) await A.turn(c, backCard(), 260);
          A.flash(nz.el);
          await A.wait(2200);
          say(cap, S.giveNeedsTrick === false ? t('No set made? Your card stays there as their lone card') : t('Only a card that completes a set can be played there'));
          await A.wait(2400);
        },
      };
      return {
        el,
        async play(A) {
          for (let k = firstTab; k < tabs.length; k++) {
            onTab(k);
            A.pace(tabs[k].id === 'steal' ? 0.8 : 1);
            await play[tabs[k].id](A);
            fill(1);
          }
          A.pace(1);
          firstTab = 0;
        },
      };
    },
    text: [
      P(n > 1 ? t('Take {n} actions, in any mix: the same one twice is fine.', { n }) : t('Take one action.')),
      canPick ? P(B(t('Pick up')), ': ', takeTo.includes('night') && night
        ? t('take one of the {n} cards in the middle of the table into your hand, or put it straight face down in your {zone}.', { n: say0(showCount), zone: zl(night) })
        : t('take one of the {n} cards in the middle of the table into your hand.', { n: say0(showCount) }),
      ' ', S.refillFaceUp && !S.marketRamp ? t('These are face down at the start of the game, and are replaced face up from the deck whenever they are picked up.') : t('The deck fills the gap.')) : null,
      P(B(t('Play')), ': ', day && night ? t('a card from your hand to your {day} (face up) or your {night} (face down).', { day: zl(day), night: zl(night) })
        : day ? t('a card from your hand to your {zone} (face up).', { zone: zl(day) }) : night ? t('a card from your hand to your {zone} (face down).', { zone: zl(night) }) : t('a card from your hand.')),
      actName && S.captureZone ? P(B(actName), ': ', own
        ? t("put a card from your hand (or one of your own lone cards) into another player's {give}. If it completes a set with their lone cards, the whole set is yours and goes to your {capture}.", { give: zl(S.giveZone), capture: zl(S.captureZone) })
        : t("put a card from your hand into another player's {give}. If it completes a set with their lone cards, the whole set is yours and goes to your {capture}.", { give: zl(S.giveZone), capture: zl(S.captureZone) }),
      S.giveNeedsTrick === false ? ` ${t('If it does not, it stays there as their lone card.')}` : '') : null,
      tabs.length > 1 ? h('p', { class: 'pv-tour-hint' }, t('Tap a tab to see that action again.')) : null,
    ],
  });

  // 5. Hand limit and discards, on the same table as the draw piles.
  if (limit && !brief) {
    const md = S.marketDiscard && S.marketDiscard !== 'off' ? S.marketDiscard : null;
    const handIds = variety(limit + 2);
    const onTable = variety(12).slice(5, 5 + showCount);
    pages.push({
      id: 'limit',
      title: tn(limit, 'Hand limit: {n} card', 'Hand limit: {n} cards'),
      scene: () => {
        const row = playersRow(2);
        const cap = caption();
        const tb = tableBox(38);
        onTable.forEach((id, k) => tb.put(k, id));
        const hand = handRow(handIds);
        hand.classList.add('tight');
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-limit' }, row, cap, tb.el, h('div', { class: 'pv-tour-handwrap' }, hand, h('div', { class: 'pv-tour-under' }, t('your hand'))));
        const extra = () => [...hand.children].slice(limit);
        return {
          el,
          async play(A) {
            setTurn(row, 0);
            say(cap, t('End of your turn: {n} cards, but you may keep {keep}', { n: limit + 2, keep: limit }));
            hand.classList.add('pv-tour-over');
            extra().forEach((x) => x.classList.add('pv-tour-extra-card'));
            await A.wait(2200);
            const k = 1;
            let under = 0;
            for (const x of extra()) {
              say(cap, md ? t('Put each extra card on top of a draw pile') : t('Discard the extra cards'));
              x.classList.remove('pv-tour-extra-card');
              if (md) {
                const old = tb.top(k);
                await A.move(x, tb.slots[k]);
                old?.remove();
                under += 1;
                cover(x, under);
                A.flash(x);
              } else {
                await A.flyTo(x, tb.deck);
              }
              await A.wait(900);
            }
            hand.classList.remove('pv-tour-over');
            if (!md) { say(cap, tn(limit, '{n} card: your turn is over', '{n} cards: your turn is over')); return; }
            say(cap, tn(under + 1, 'The pile now has {n} card', 'The pile now has {n} cards'));
            await A.wait(1600);
            setTurn(row, 1);
            say(cap, ...(md === 'all' ? MN(under, '*{name}* takes that card, and the {n} under it comes too: one action', '*{name}* takes that card, and the {n} under it come too: one action', { name: people[1][0] })
              : M('*{name}* takes that card: the one under it is face up again', { name: people[1][0] })));
            const top = tb.top(k);
            top.classList.add('pv-drawable');
            await A.wait(1500);
            if (md === 'all') {
              await A.flyTo(top, whoEl(row, 1));
              await A.wait(300);
              await tb.deal(A, k, variety(12)[10]);
            } else {
              await A.flyTo(top, whoEl(row, 1));
              tb.put(k, handIds[limit]);
            }
            await A.wait(600);
            say(cap, md === 'all' ? t('Think twice before feeding a rival a big pile') : t('The deck fills the gap'));
            setTurn(row, -1);
          },
        };
      },
      text: [
        P(...MN(limit, 'At the end of your turn you may hold at most *{n}* card.', 'At the end of your turn you may hold at most *{n}* cards.')),
        md ? P(...M('Put any extra face up on top of the *draw piles*, covering them (there is no discard pile).')) : P(t('Discard any extra.')),
        md === 'all' ? P(...M('Whoever takes a covered card takes *the whole pile* for one action: each card into their hand or their Night sets. So think twice before feeding a rival.')) : null,
        md === 'reveal' ? P(t('When someone takes a covered card, the card under it is face up again in its place.')) : null,
      ],
    });
  }

  // 6. The end and the final scoring: Night turned up, then the sums.
  const ends = { round: N_('When the deck runs out, play goes on until everyone has had the same number of turns.'), lastTurn: N_('When the deck runs out, everyone gets one last turn.'), now: N_('When the deck runs out, the game ends after that turn.') };
  const endText = r.endGame?.trim() || t(ends[S.endWhenEmpty] || ends.round);
  const tally = [];
  if (big || small) tally.push({ z: day || scoreZones[0]?.zone, ex: big || small });
  if (night && small) tally.push({ z: night, ex: small });
  const loneScore = S.cardsScore && lone ? val(lone.id) || 0 : 0;
  pages.push({
    id: 'end',
    title: t('The end of the game'),
    scene: tally.length ? () => {
      const cap = caption();
      const rows = tally.map((x) => {
        const n = h('b', {}, '');
        const cards = h('span', { class: 'pv-tour-tally-cards' }, x.ex.ids.map((id) => (x.z === night ? backCard() : card(id))));
        return { x, n, cards, el: h('div', { class: 'pv-tour-tally-row' }, h('span', { class: 'pv-tour-tally-zone' }, zl(x.z)), h('span', { class: 'pv-tour-tally-set' }, cards, h('span', {}, x.ex.cb.label)), h('span', { class: 'pv-tour-tally-sum' }, `${x.ex.pts} × ${mult(x.z)}`), n) };
      });
      const loneN = h('b', {}, '');
      const loneRow = lone ? h('div', { class: 'pv-tour-tally-row lone' }, h('span', { class: 'pv-tour-tally-zone' }, t('Lone')), h('span', { class: 'pv-tour-tally-set' }, h('span', { class: 'pv-tour-tally-cards' }, card(lone.id)), h('span', {}, lone.name)), h('span', {}), loneN) : null;
      const totalN = h('b', {}, '0');
      const totalRow = h('div', { class: 'pv-tour-tally-row total' }, h('span', { class: 'pv-tour-tally-zone' }, t('Total')), h('span', {}), h('span', {}), totalN);
      const all = [...rows.map((x) => x.el), loneRow, totalRow].filter(Boolean);
      all.forEach((e) => e.classList.add('pv-tour-hide'));
      const el = h('div', { class: 'pv-tour-scene pv-tour-s-end' }, cap, h('div', { class: 'pv-tour-tally' }, all));
      const count = async (A, node, to) => {
        const from = Number(node.textContent) || 0;
        for (let k = 1; k <= 10; k++) { node.textContent = String(Math.round(from + ((to - from) * k) / 10)); await A.wait(45); }
      };
      return {
        el,
        async play(A) {
          say(cap, t('The deck is empty: the game ends'));
          await A.wait(1300);
          let sum = 0;
          for (const r0 of rows) {
            r0.el.classList.remove('pv-tour-hide');
            await A.anim(r0.el, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
            if (r0.x.z === night) {
              say(cap, t('{zone} are turned face up', { zone: zoneDef(project, night).name }));
              await A.wait(500);
              const backs = [...r0.cards.children];
              for (let k = 0; k < backs.length; k++) await A.turn(backs[k], card(r0.x.ex.ids[k]), 300);
            } else say(cap, t('{zone} score ×{m}', { zone: zoneDef(project, r0.x.z).name, m: mult(r0.x.z) }));
            await count(A, r0.n, r0.x.ex.pts * mult(r0.x.z));
            sum += r0.x.ex.pts * mult(r0.x.z);
            await A.wait(800);
          }
          if (loneRow) {
            loneRow.classList.remove('pv-tour-hide');
            say(cap, S.cardsScore ? t('Lone cards score their value') : t('Lone cards score nothing'));
            await A.anim(loneRow, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
            loneN.textContent = String(loneScore);
            sum += loneScore;
            await A.wait(1000);
          }
          totalRow.classList.remove('pv-tour-hide');
          await A.anim(totalRow, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
          await count(A, totalN, sum);
          A.flash(totalRow);
          say(cap, t('The most points wins'));
        },
      };
    } : null,
    text: [
      h('p', { class: 'pre' }, endText),
      P(B(`${t('Final scoring:')} `), [
        night ? t('{zone} are turned face up.', { zone: zoneDef(project, night).name }) : null,
        ...scoreZones.map((z) => t('{zone} score ×{m}.', { zone: zoneDef(project, z.zone).name, m: Number(z.multiplier) || 1 })),
        S.cardsScore ? t('Lone cards score their value.') : t('Lone cards score nothing.'),
        t('The most points wins.'),
      ].filter(Boolean).join(' ')),
      highScores ? P(...M('The best scores go on the *high score table*.')) : null,
    ],
  });

  // (The spirits have no page here: they are earned by winning, and each new
  // one is announced with spiritUnlockPage.)
  // (The first game shows how a turn goes, as it happens: the tips in player.js.)
  return brief ? pages.filter((x) => x.id !== 'actions') : pages;
}

// The page that announces newly earned spirits: their cards in a carousel,
// and what each one does.
export function spiritUnlockPage(project, spirits, { title, intro }) {
  const spiritFace = (pw) => { const d = spiritDef(project, pw); return d ? cardFace(d, { extraClass: 'pv-tour-card' }) : null; };
  const P = (...kids) => h('p', {}, ...kids);
  const B = (x) => h('b', {}, x);
  return {
    id: 'spirits',
    title,
    art: spiritCarousel(spirits, spiritFace),
    text: [
      P(intro),
      h('ul', { class: 'pv-tour-spirit-list' }, spirits.map((pw) => h('li', {}, B(`${pw.name}: `), pw.text))),
      P(t('Choose a spirit for each seat on the setup screen, or pick Random. Tap a spirit by a player\'s name during the game to see it again.')),
    ],
  };
}

// What a card is worth and the sets it is in, spelled out with the cards in
// this player's deck: { value, wild, sets: [{ cb, ids, parts, pts }], ex (a
// small set to show), range (for a wild card: its cheapest and dearest
// partner, in words) }. Null for a game without sets.
export function cardFacts(project, card) {
  let C;
  try { C = setsCompiled(project, null, null); } catch { return null; }
  if (!C?.combos) return null;
  const out = new Set((project.leftOut || []).filter((id) => id !== card.id));
  const byId = Object.fromEntries(project.cards.map((c) => [c.id, c]));
  const name = (id) => byId[id].name;
  const or = (xs) => list(xs, 'disjunction');
  // The example (ids) takes the first choice in each slot; opts lists them all.
  const sets = C.combos.filter((cb) => cb.slots.some((sl) => sl.ids?.has(card.id))).map((cb) => {
    const ids = [];
    const parts = [];
    let alts = null;
    let varies = false; // the points depend on which cards (a choice of different ones)
    for (const sl of cb.slots) {
      const k = sl.min ?? sl.count ?? 1;
      const mine = sl.ids?.has(card.id) && !ids.includes(card.id);
      const others = [...(sl.ids || project.cards.map((c) => c.id))].filter((id) => id !== card.id && !out.has(id) && byId[id]);
      if (sl.distinct && k > 1) {
        // Different cards: this one (if it fits) and others, all different.
        const need = mine ? k - 1 : k;
        if (others.length < need) return null;
        ids.push(...(mine ? [card.id] : []), ...others.slice(0, need));
        // Nearly every card (Lovers: all but the Piper): say which not.
        const every = project.cards.map((c) => c.id).filter((id) => id !== card.id && !out.has(id) && byId[id].count !== 0);
        const missing = every.filter((id) => !others.includes(id));
        const p = { card: name(card.id) };
        if (!sl.ids || !missing.length) parts.push(mine ? tn(need, '{card} + {n} other different card', '{card} + {n} other different cards', p) : tn(need, '{n} different card', '{n} different cards'));
        else if (missing.length <= 2 && others.length > 4) {
          p.not = or(missing.map(name));
          parts.push(mine ? tn(need, '{card} + {n} other different card, not the {not}', '{card} + {n} other different cards, not the {not}', p) : tn(need, '{n} different card, not the {not}', '{n} different cards, not the {not}', p));
        } else {
          p.cards = or(others.map(name));
          p.n = need;
          parts.push(mine ? t('{card} + {n} other different: {cards}', p) : t('{n} different: {cards}', p));
        }
        varies = varies || others.length > need;
        continue;
      }
      const opts = mine ? [card.id] : others;
      if (!opts.length) return null;
      ids.push(...Array(k).fill(opts[0]));
      if (!mine && k === 1 && opts.length > 1) alts = { at: ids.length - 1, opts };
      parts.push(k > 1 ? `${k} × ${name(opts[0])}` : k === 1 && opts.length > 1 ? t('a {card}', { card: or(opts.map(name)) }) : name(opts[0]));
    }
    const pts = (xs) => (cb.scoreless ? 0 : C.pointsOf(cb, xs));
    return { cb, ids, parts, alts, varies, pts: pts(ids), ptsWith: (id) => { const xs = [...ids]; xs[alts.at] = id; return pts(xs); } };
  }).filter(Boolean);
  // Its own set (the one it leads, as on the card) first, then the rest.
  const own = (x) => !!x.cb.slots[0]?.ids?.has(card.id);
  sets.sort((a, b) => own(b) - own(a));
  const ex = sets.find((x) => own(x) && x.ids.length <= 6) || sets.find((x) => x.ids.length <= 4) || sets[0] || null;
  const wild = C.wild.has(card.id);
  // A penalty card (the Tanner) costs points when it ends in no set.
  const pen = Number(project.automation?.sets?.penalty?.[card.id]) || 0;
  const dbl = project.automation?.sets?.penaltyDouble ? ` ${t('({n} alone in your Day sets)', { n: 2 * pen })}` : '';
  const value = wild ? t('wild: worth as much as the best other card in its set')
    : pen ? `${t('costs {n} if it ends the game in no set', { n: pen })}${dbl}` : t('worth {n}', { n: C.values[card.id] ?? 0 });
  // A wild card with a choice of partners: its lowest and highest partner
  // show how it takes the value of what it is with.
  const choice = wild && sets.find((x) => x.alts && !x.cb.scoreless);
  let range = null;
  if (choice) {
    const by = [...choice.alts.opts].sort((a, b) => (C.values[a] || 0) - (C.values[b] || 0));
    const [lo, hi] = [by[0], by[by.length - 1]];
    if (lo !== hi) range = [lo, hi].map((id) => tn(choice.ptsWith(id), '{card} + {other} scores {n} point', '{card} + {other} scores {n} points', { card: card.name, other: name(id) }));
  }
  return { value, wild, sets, ex, range };
}

// A small set a card makes, as cards with its name and points underneath.
export function factsSetArt(project, facts, cls = 'pv-tour-newset') {
  const ex = facts?.ex;
  if (!ex) return null;
  const byId = Object.fromEntries(project.cards.map((c) => [c.id, c]));
  return h('div', { class: cls }, h('div', { class: `${cls}-cards` }, ex.ids.map((id) => cardFace(byId[id], { extraClass: 'pv-tour-card small' }))),
    h('small', {}, ex.pts ? `${ex.cb.label}: ${tn(ex.pts, '{n} point', '{n} points')}` : ex.cb.label));
}

// A card that has just joined this player's deck (progress.js): the card,
// big, over a set it makes, with its value and sets in words.
// With `power` (and `tip`): its story first, then its power and exceptions,
// then a tip, instead of every set it makes.
export function cardUnlockPage(project, card, { title, intro, story, power, tip }) {
  const f = cardFacts(project, card) || { value: '', sets: [], ex: null, range: null };
  const P = (...kids) => h('p', {}, ...kids);
  const B = (x) => h('b', {}, x);
  const art = h('div', { class: 'pv-tour-newcard' }, cardFace(card, { extraClass: 'pv-tour-card big' }), factsSetArt(project, f));
  if (power) {
    return {
      id: `card-${card.id}`,
      title,
      art,
      text: [
        P(intro),
        story ? h('p', { class: 'pv-tour-story' }, story) : null,
        P(B(`${card.name}: `), power),
        tip ? P(B(`${t('Tip')}: `), tip) : null,
        P(t('It is in every game you set up from now on.'), ' ', ...M('Every set and its points is in *📜 Sets & scores* during the game.')),
      ],
    };
  }
  return {
    id: `card-${card.id}`,
    title,
    art,
    text: [
      P(intro),
      story ? P(story) : null,
      f.value ? P(B(`${card.name}: `), `${f.value}.`) : null,
      f.sets.length ? h('ul', { class: 'pv-tour-spirit-list' }, f.sets.map((x) => h('li', {}, B(`${x.cb.label}: `), x.parts.join(' + ')))) : null,
      f.range ? P(t('So {a}, and {b}.', { a: f.range[0], b: f.range[1] })) : null,
      P(t('It is in every game you set up from now on.'), ' ', ...M('Every set and its points is in *📜 Sets & scores* during the game.')),
    ],
  };
}

// The spirit cards in a line, one brought up big in the middle (its
// neighbours peeking in from the sides); the chevrons, a swipe or a tap on a
// neighbour moves along. They deal in as a row first, then the first grows.
function spiritCarousel(spirits, faceOf) {
  // A row of cards that slides along: sizes are worked out here in pixels
  // (from the space the page has), so every browser lays it out the same.
  let cur = 0;
  let zoomed = false;
  let big = 200; // width of the card in focus
  const GAP = 10;
  const cards = spirits.map((pw) => h('div', { class: 'pv-tour-car-card' }, faceOf(pw)));
  const items = spirits.map((pw, k) => h('div', {
    class: 'pv-tour-car-item', role: 'button', 'aria-label': pw.name, onclick: () => to(k),
  }, cards[k]));
  const name = h('div', { class: 'pv-tour-car-name', 'aria-live': 'polite' });
  const prev = h('button', { type: 'button', class: 'pv-tour-chev prev', 'aria-label': t('Previous spirit'), onclick: () => to(cur - 1) }, '‹');
  const next = h('button', { type: 'button', class: 'pv-tour-chev next', 'aria-label': t('Next spirit'), onclick: () => to(cur + 1) }, '›');
  const track = h('div', { class: 'pv-tour-car-track' }, items);
  const view = h('div', { class: 'pv-tour-car-view' }, track);
  const el = h('div', { class: 'pv-tour-car' }, view, prev, next, name);
  const lay = () => {
    const H = view.clientHeight || 0;
    const W = view.clientWidth || 0;
    if (H > 0 && W > 0) big = Math.max(110, Math.min((H - 12) / 1.4, W * 0.68));
    const n = items.length;
    // Before the zoom the whole row fits across; after it the others are small.
    const small = zoomed ? big * 0.36 : Math.min(big * 0.36, W > 0 ? (W - 24 - (n - 1) * GAP) / n : big * 0.36);
    let x = 0;
    let mid = 0;
    items.forEach((it, k) => {
      const w = zoomed && k === cur ? big : small;
      it.style.width = `${w}px`;
      it.style.height = `${w * 1.4}px`;
      const c = cards[k];
      c.style.width = `${big}px`;
      c.style.setProperty('--cw', `${big}px`);
      c.style.transform = `scale(${w / big})`;
      it.classList.toggle('cur', zoomed && k === cur);
      it.setAttribute('aria-current', String(k === cur));
      it.tabIndex = -1;
      if (k === cur) mid = x + w / 2;
      x += w + GAP;
    });
    const shift = zoomed ? mid : (x - GAP) / 2;
    track.style.transform = `translate(${-shift}px, -50%)`;
    name.replaceChildren(h('b', {}, spirits[cur].name), h('span', {}, ` ${t('{n} of {total}', { n: cur + 1, total: spirits.length })}`));
    prev.disabled = cur === 0;
    next.disabled = cur === spirits.length - 1;
  };
  function to(k) {
    cur = Math.max(0, Math.min(spirits.length - 1, k));
    zoomed = true;
    el.classList.add('zoomed');
    lay();
  }
  // Swipe along the line (and not to the next page of the tour).
  let sx = null;
  el.addEventListener('pointerdown', (e) => { sx = e.clientX; e.stopPropagation(); });
  el.addEventListener('pointerup', (e) => {
    if (sx == null) return;
    const dx = e.clientX - sx;
    sx = null;
    if (Math.abs(dx) > 40) to(cur + (dx < 0 ? 1 : -1));
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); to(cur + (e.key === 'ArrowRight' ? 1 : -1)); }
  });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => lay()).observe(view);
  lay();
  // Each time the page is shown: the row deals in, then the first card grows.
  el.onShow = () => {
    cur = 0;
    zoomed = false;
    el.classList.remove('zoomed');
    lay();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => lay());
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => { if (!zoomed) to(0); }, still ? 0 : 1100);
  };
  return el;
}

