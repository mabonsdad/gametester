// The "How to play" tour: a few full-screen pages, each a picture and a
// little text. It is shown before a player's first game on a link (and again
// from the Rules buttons). Set-collection games get pages built from their
// settings, so the words follow the options in play; other games pass their
// own pages (their written rules).
import { setsCfg, setsCompiled, spiritDef } from './engine.js';
import { zoneDef } from './model.js';
import { themeOf } from './themes.js';
import { cardBack, cardFace, h } from './ui.js';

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
export function showTour({ label = 'How to play', pages, finish = 'Done', extra = null, onClose = () => {}, tele = () => {} }) {
  document.querySelector('.pv-tour')?.remove();
  if (!pages?.length) return null;
  const before = document.activeElement;
  let i = 0;
  let stopScene = null;
  const art = h('div', { class: 'pv-tour-art' });
  const text = h('div', { class: 'pv-tour-text', 'aria-live': 'polite' });
  const step = h('span', { class: 'pv-tour-step' });
  const dots = h('div', { class: 'pv-tour-dots', role: 'tablist', 'aria-label': 'Pages' });
  const back = h('button', { class: 'btn', onclick: () => go(i - 1) }, '◀ Back');
  const next = h('button', { class: 'btn primary', onclick: () => (i === pages.length - 1 ? close('done') : go(i + 1)) });
  const skip = h('button', { class: 'pv-tour-skip', title: 'Close (Esc)', onclick: () => close('skip') }, 'Skip ✕');
  const page = h('div', { class: 'pv-tour-page' }, art, text);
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
      art.setAttribute('aria-hidden', 'true');
      stopScene = runScene(art, p.scene);
    } else {
      art.removeAttribute('aria-hidden');
      art.replaceChildren(p.art || '');
    }
    text.replaceChildren(h('h2', {}, p.title), h('div', { class: 'pv-tour-words' }, p.text));
    text.scrollTop = 0;
    step.textContent = `${i + 1} / ${pages.length}`;
    dots.replaceChildren(...pages.map((x, k) => h('button', {
      class: `pv-tour-dot ${k === i ? 'on' : ''}`, role: 'tab', 'aria-selected': String(k === i), 'aria-label': x.title, title: x.title, onclick: () => go(k),
    })));
    back.disabled = i === 0;
    back.style.visibility = i === 0 ? 'hidden' : '';
    next.textContent = i === pages.length - 1 ? finish : 'Next ▶';
    // Restart the page's entrance animation.
    page.classList.remove('in'); void page.offsetWidth; page.classList.add('in');
    tele('tourPage', { page: i + 1, id: p.id });
  }
  function close(how) {
    stopScene?.();
    overlay.remove();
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
const STOP = Symbol('stop');
function runScene(host, make) {
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  const timers = new Set();
  const anims = new Set();
  const live = () => { if (!alive) throw STOP; };
  const A = {
    still,
    host,
    wait: (ms) => new Promise((res, rej) => {
      if (!alive) return rej(STOP);
      if (still) return res();
      const t = setTimeout(() => { timers.delete(t); if (alive) res(); else rej(STOP); }, ms);
      timers.add(t);
    }),
    // A Web Animation that stops with the scene.
    anim(el, frames, { duration = 500, easing = 'cubic-bezier(.3,.7,.3,1)', fill = 'none', delay = 0 } = {}) {
      live();
      const a = el.animate(frames, { duration: still ? 0 : duration, easing, fill, delay: still ? 0 : delay });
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
      const big = el.animate([{ transform: 'none' }, { transform: to }], { duration: still ? 0 : 650, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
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
  (async () => {
    while (alive) {
      const s = make();
      host.replaceChildren(s.el);
      try {
        await s.play(A);
        if (still) return;
        await A.wait(s.rest ?? 3000);
      } catch (e) {
        if (e !== STOP) console.error(e); // eslint-disable-line no-console
        return;
      }
    }
  })();
  return () => {
    alive = false;
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.cancel());
  };
}

// ================================================================ set games
// The pages for a set-collection game. opts.highScores: the link keeps a
// high score table. opts.inGame: opened during a game (words for the table
// rather than the next screen).
export function setsTourPages(project, { highScores = false, inGame = false } = {}) {
  const S = setsCfg(project);
  const t = themeOf(project);
  const r = project.rules || {};
  const byId = Object.fromEntries(project.cards.map((c) => [c.id, c]));
  const C = setsCompiled(project, null, null);
  const face = (id, extra = '') => (byId[id] ? cardFace(byId[id], { extraClass: `pv-tour-card ${extra}` }) : null);
  const backCard = (extra = '') => cardBack(project, { extraClass: `pv-tour-card ${extra}` });
  const spiritFace = (pw) => { const d = spiritDef(project, pw); return d ? cardFace(d, { extraClass: 'pv-tour-card' }) : null; };
  const zl = (id) => {
    const def = zoneDef(project, id);
    if (!def) return '';
    return t.symbols?.[id] ? `${t.symbols[id]} ${def.name}` : def.name;
  };
  const scoreZones = (S.zones || []).filter((z) => zoneDef(project, z.zone));
  const mult = (id) => Number(scoreZones.find((z) => z.zone === id)?.multiplier) || 1;
  const market = zoneDef(project, S.marketZone)?.name || 'face-up cards';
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
  const lone = project.cards.find((c) => !inSet.has(c.id) && c.image) || project.cards.find((c) => !inSet.has(c.id));
  const val = (id) => (C.wild.has(id) ? null : Number(C.values[id]) || 0);
  const variety = (k) => {
    const pics = project.cards.filter((c) => c.image);
    const list = pics.length >= 3 ? pics : project.cards;
    return Array.from({ length: k }, (_, j) => list[(j * 3 + 1) % list.length]?.id);
  };

  const pages = [];

  // 1. The scene.
  const story = r.intro?.trim() || [t.tagline, project.description].filter(Boolean).join(' ') || String(r.overview || '').split('\n')[0];
  pages.push({
    id: 'intro',
    title: project.name,
    art: h('div', { class: 'pv-tour-fan' }, backCard('back'), variety(5).map((id, k) => face(id, `f${k}`))),
    text: [
      story ? h('p', { class: 'pv-tour-story' }, story) : null,
      t.tagline && r.intro?.trim() ? h('p', { class: 'pv-tour-tagline' }, t.tagline) : null,
      P(inGame ? 'Here is how the game works.' : 'A few pages on how to play, then you choose the players.'),
    ],
  });


  // ---------------------------------------------------------------- scene parts
  // Drawn with the game's own classes, so a set made, a lone card and a
  // covered pile look just as they do at the table.
  const people = [['You', '🙂'], ...(t.opponents || []).slice(0, 3)];
  while (people.length < 4) people.push([`Player ${people.length + 1}`, '🧑']);
  const playersRow = (k = 4) => h('div', { class: 'pv-tour-players' }, people.slice(0, k).map(([nm, em]) => h('span', { class: 'pv-tour-who' }, h('span', { class: 'pv-tour-av' }, em), nm)));
  const setTurn = (row, k) => row.querySelectorAll('.pv-tour-who').forEach((e, j) => e.classList.toggle('on', j === k));
  const whoEl = (row, k) => row.querySelectorAll('.pv-tour-who')[k];
  const caption = () => h('div', { class: 'pv-tour-cap' });
  const say = (el, ...x) => el.replaceChildren(h('span', {}, ...x));
  const isKey = (id, label) => new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:`, 'i').test(byId[id]?.rules || '');
  const keyOf = (ex) => ex.ids.find((id) => isKey(id, ex.cb.label)) || ex.ids[0];
  // The card that makes the set goes in front of the pile (last), as in the game.
  const keyLastEls = (els, label) => [...els.filter((e) => !isKey(e.dataset.def, label)), ...els.filter((e) => isKey(e.dataset.def, label))];
  const card = (id, extra = '') => { const el = face(id, extra); if (el) el.dataset.def = id; return el; };
  const ruleOf = (id) => h('span', {}, h('b', {}, `${byId[id].name}: `), byId[id].rules || byId[id].description || '');
  const calc = (pts, m) => (m === 1 ? `${pts}` : `${pts} ×${m} = ${pts * m}`);
  // A zone panel like your own Day or Night sets.
  const zonePanel = (zid) => {
    const def = zoneDef(project, zid);
    const m = mult(zid);
    const pts = h('span', {}, '0');
    const sets = h('div', { class: 'pv-sets' });
    const el = h('div', { class: `pv-my-zone pv-zone-def-${zid}` },
      h('div', { class: 'pv-zone-label' }, h('b', {}, def.name), ` ×${m}`, h('span', { class: 'pv-zone-desc' }, def.faceUp === false || zid === night ? ' · face down' : ' · face up'), ' · ', pts, ' pts'),
      sets);
    return { el, sets, setPts: (n) => { pts.textContent = String(n); }, m };
  };
  const loneGroup = (secret = false) => {
    const cards = h('div', { class: 'pv-tg-cards' });
    const label = h('div', { class: 'pv-tg-label' }, secret ? 'not in a set yet' : 'lone - others can use these');
    return { el: h('div', { class: `pv-tg loose pv-tour-side ${secret ? '' : 'risk'}` }, cards, label), cards, label };
  };
  // The made set's label, as the game writes it.
  const setLabel = (g, ex, m) => g.label.replaceChildren(`🔒 ${ex.cb.label} `, h('span', { class: 'pv-tg-calc' }, calc(ex.pts, m)), h('span', { class: 'pv-tg-total' }, String(ex.pts * m)));
  // The table: the deck and the draw piles (empty places for those still to come).
  const tableBox = (startLeft) => {
    const count = h('b', {}, String(startLeft));
    const deck = h('div', { class: 'pv-pile', style: { '--depth': 5 } }, backCard(), h('span', { class: 'pv-pile-count' }, count, h('small', {}, 'cards left')));
    const slots = Array.from({ length: showCount }, (_, k) => h('div', { class: 'pv-tour-slot', dataset: { k: k + 1 } }));
    const el = h('div', { class: 'pv-table pv-tour-table' }, h('div', { class: 'pv-zones' },
      h('div', { class: 'pv-zone pv-role-draw' }, h('div', { class: 'pv-zone-cards' }, deck), h('div', { class: 'pv-tour-under' }, 'deck')),
      h('div', { class: 'pv-zone pv-role-market' }, h('div', { class: 'pv-zone-cards' }, slots), h('div', { class: 'pv-tour-under' }, 'draw piles'))));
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
    };
    return tb;
  };
  // A card's pile: the cards under the top one (the game's covered look).
  const cover = (el, n) => {
    el.classList.add('pv-covered');
    el.style.setProperty('--under', Math.min(3, n));
    el.querySelector('.pv-under')?.remove();
    el.append(h('span', { class: 'pv-under' }, h('b', {}, `+${n}`), h('small', {}, 'under')));
  };
  const handRow = (ids) => h('div', { class: 'pv-tour-handrow' }, ids.map((id) => card(id)));

  // 2. Sets are the game: a card's rule, a lone card, the set made, then grown.
  if (small) {
    const key = keyOf(small);
    const partners = small.ids.filter((id, k) => k !== small.ids.indexOf(key));
    const filler = lone?.id;
    pages.push({
      id: 'sets',
      title: 'Make sets: that is the game',
      scene: () => {
        const dz = zonePanel(day || scoreZones[0].zone);
        const hand = handRow([key, ...partners, ...added, filler].filter(Boolean));
        const cap = caption();
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-sets' }, cap, dz.el, h('div', { class: 'pv-tour-handwrap' }, hand, h('div', { class: 'pv-tour-under' }, 'your hand')));
        const inHand = (id) => [...hand.children].find((c) => c.dataset.def === id);
        return {
          el,
          async play(A) {
            say(cap, 'Every card says which set it makes');
            await A.wait(900);
            await A.zoom(inHand(key), ruleOf(key), 2600);
            say(cap, `Play the ${byId[key].name}...`);
            const g = loneGroup();
            dz.sets.append(g.el);
            await A.move(inHand(key), g.cards);
            A.flash(g.el, 'red');
            say(cap, 'A card in no set is a lone card: it scores nothing, and others can use it');
            await A.wait(2600);
            say(cap, `...add the ${partners.map((id) => byId[id].name).join(' and ')}...`);
            for (const id of partners) await A.move(inHand(id), g.cards);
            await A.wait(500);
            // The set is made: side by side first, then stacked like the game.
            g.el.className = 'pv-tg stacked pv-tour-side';
            setLabel(g, small, dz.m);
            dz.setPts(small.pts * dz.m);
            A.flash(g.el);
            say(cap, 'A ', h('b', {}, small.cb.label), `! ${small.pts} points, ×${dz.m} in your ${zoneDef(project, day || scoreZones[0].zone).name}`);
            await A.wait(2200);
            const cards = [...g.cards.children];
            await A.flip(cards, () => { g.el.classList.remove('pv-tour-side'); dz.sets.classList.add('vertical'); g.cards.replaceChildren(...keyLastEls(cards, small.cb.label)); }, 700);
            say(cap, 'A set is stacked: its cards are locked together and safe');
            await A.wait(2200);
            if (!big) return;
            say(cap, 'Sets can grow');
            await A.zoom(inHand(added[0]), ruleOf(added[0]), 2200);
            say(cap, `Add the ${added.map((id) => byId[id].name).join(' and ')}...`);
            await A.flip([...g.cards.children], () => { g.el.classList.add('pv-tour-side'); dz.sets.classList.remove('vertical'); }, 450);
            for (const id of added) await A.move(inHand(id), g.cards);
            setLabel(g, big, dz.m);
            dz.setPts(big.pts * dz.m);
            A.flash(g.el);
            say(cap, 'Now it is ', h('b', {}, big.cb.label), `: ${big.pts} points, ×${dz.m}`);
            await A.wait(1600);
            const all = [...g.cards.children];
            await A.flip(all, () => { g.el.classList.remove('pv-tour-side'); dz.sets.classList.add('vertical'); g.cards.replaceChildren(...keyLastEls(all, big.cb.label)); }, 700);
          },
        };
      },
      text: [
        P('Collect cards and lay them down in ', B('sets'), '. ', S.cardsScore
          ? 'Every card scores its value, and a set adds a bonus on top.'
          : 'Only cards in a set score: a card in no set (a lone card) scores nothing.'),
        P(`Each card's rule says which set it makes: the ${byId[key].name}'s is "${byId[key].rules || small.cb.label}"`),
        P(`A ${small.cb.label} is ${small.ids.map((id) => byId[id].name).join(' + ')}${S.cardsScore ? ` (bonus ${small.pts})` : ` (${small.pts} points)`}.`,
          big ? ` Add ${added.map((id) => `a ${byId[id].name}`).join(' and ')} and it becomes ${big.cb.label}${S.cardsScore ? ` (bonus ${big.pts})` : ` (${big.pts})`}: small sets grow into bigger ones.` : ''),
        S.arrange === 'auto' ? P('Your cards sort themselves into the best sets as you play them.') : null,
        P('Every set and its points is in ', B('📜 Sets & scores'), ' during the game.'),
      ],
    });
  }

  // 3. The draw piles build up over the first round.
  if (S.marketRamp && S.marketZone) {
    const deal = variety(12).concat(variety(12).reverse());
    pages.push({
      id: 'ramp',
      title: 'The draw piles build up',
      scene: () => {
        const row = playersRow();
        const cap = caption();
        const tb = tableBox(64);
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-ramp' }, row, cap, tb.el);
        let d = 0;
        tb.put(0, deal[d++]);
        return {
          el,
          async play(A) {
            for (let turn = 1; turn <= showCount + 1; turn++) {
              const k = (turn - 1) % people.length;
              setTurn(row, k);
              const n = Math.min(turn, showCount);
              say(cap, h('b', {}, `Turn ${turn} · ${people[k][0]}`), turn <= showCount ? ` · ${n} draw pile${n > 1 ? 's' : ''}` : ` · still ${showCount}: the most there will be`);
              await A.wait(900);
              if (turn > 1 && turn <= showCount) {
                say(cap, h('b', {}, `Turn ${turn} · ${people[k][0]}`), ' · a new pile is turned up');
                const c = await tb.deal(A, turn - 1, deal[d++]);
                A.flash(c);
                await A.wait(700);
                say(cap, h('b', {}, `Turn ${turn} · ${people[k][0]}`), ` · ${n} draw piles`);
                await A.wait(500);
              }
              // They pick up a card; the deck fills the gap.
              const from = [0, 1, 0, 2, 3][turn - 1] ?? (turn % n);
              const top = tb.top(from);
              top.classList.add('pv-drawable');
              await A.wait(600);
              await A.flyTo(top, whoEl(row, k));
              await A.wait(250);
              await tb.deal(A, from, deal[d++]);
              await A.wait(turn === showCount + 1 ? 400 : 900);
            }
            setTurn(row, -1);
            say(cap, `From turn ${showCount + 1}: always ${showCount} piles, and the deck fills each gap`);
          },
        };
      },
      text: [
        P('The face-up cards are the ', B('draw piles'), ': you pick up from them, and the deck fills each gap.'),
        P('The first player starts with just ', B('1'), ` pile. Each turn of the first round turns one more face up (2 for the second player, 3 for the third) until there are `, B(String(showCount)), `. From then on there are always ${showCount}.`),
        P('So going first is not a big head start: the first players have less to choose from.'),
        S.draw === false ? P('You pick up only from the draw piles, never blind from the deck.') : null,
      ],
    });
  }

  // 4. The actions.
  const takeTo = S.takeTo || [];
  const own = (S.giveFrom || ['hand']).includes(S.giveZone);
  const act = (icon, name, ...lines) => h('div', { class: 'pv-tour-act' }, h('span', { class: 'pv-tour-ico', 'aria-hidden': 'true' }, icon), h('div', {}, B(name), lines.filter(Boolean).map((l) => h('span', {}, l))));
  pages.push({
    id: 'actions',
    title: `Your turn: ${n} action${n > 1 ? 's' : ''}`,
    art: h('div', { class: 'pv-tour-acts' },
      act('⤴', 'Pick up',
        takeTo.length || S.swap ? `one of the ${marketLc}` : null,
        takeTo.includes('night') && night ? `into your hand, or straight to your ${zl(night)}` : takeTo.length ? 'into your hand' : null,
        S.draw !== false ? 'or draw from the deck' : null),
      act('⤵', 'Play', 'a card from your hand', `to your ${scoreZones.map((z) => zl(z.zone)).join(' or ')}`),
      S.giveZone ? act('⇄', S.captureZone ? 'Steal' : 'Give',
        `a card from your hand${own ? ` or your ${zl(S.giveZone)}` : ''}`,
        `into another player's ${zl(S.giveZone)}`) : null),
    text: [
      P(n > 1 ? `Take ${n} actions, in any mix: the same one twice is fine.` : 'Take one action.'),
      S.giveZone && S.captureZone ? P(B('Steal'), `: put a card into another player's ${zl(S.giveZone)}. If it completes a set with their lone cards, the whole set is yours and goes to your ${zl(S.captureZone)}.`,
        S.giveNeedsTrick === false ? ' If it does not, it stays there as their lone card.' : '') : null,
    ],
  });


  // 4b. Day and Night: a lone card stolen, a card hidden at Night.
  if (day && night) {
    const shown = big || small || examples[0];
    const bait = small ? small.ids.find((id) => id !== keyOf(small)) : null;
    const hook = small ? keyOf(small) : null;
    const hidden = variety(3)[2];
    pages.push({
      id: 'zones',
      title: `${zoneDef(project, day).name} and ${zoneDef(project, night).name}`,
      scene: () => {
        const row = playersRow(2);
        const cap = caption();
        const dz = zonePanel(day);
        const nz = zonePanel(night);
        const sg = { el: h('div', { class: 'pv-tg stacked' }, h('div', { class: 'pv-tg-cards' }, keyLastEls(shown.ids.map((id) => card(id)), shown.cb.label)), h('div', { class: 'pv-tg-label' })) };
        sg.label = sg.el.lastChild;
        setLabel(sg, shown, dz.m);
        dz.sets.classList.add('vertical');
        dz.sets.append(sg.el);
        const lg = loneGroup();
        if (bait) { lg.cards.append(card(bait)); dz.sets.append(lg.el); }
        dz.setPts(shown.pts * dz.m);
        const ng = loneGroup(true);
        ng.label.textContent = 'face down: only you see them';
        ng.cards.append(backCard(), backCard());
        nz.sets.append(ng.el);
        const hand = handRow([hidden]);
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-zones' }, row, cap, h('div', { class: 'pv-tour-zonepair' }, dz.el, nz.el), h('div', { class: 'pv-tour-handwrap small' }, hand));
        return {
          el,
          async play(A) {
            setTurn(row, 0);
            say(cap, h('b', {}, zl(day)), ` score ×${dz.m}, face up for all to see`);
            A.flash(dz.el);
            await A.wait(2200);
            say(cap, h('b', {}, zl(night)), ` score ×${nz.m}, face down and safe`);
            const c = hand.firstChild;
            await A.move(c, ng.cards);
            await A.turn(c, backCard());
            A.flash(nz.el);
            await A.wait(2000);
            if (!bait) return;
            setTurn(row, 1);
            say(cap, h('b', {}, people[1][0]), `'s turn: your lone ${byId[bait].name} is at risk`);
            A.flash(lg.el, 'red');
            await A.wait(1800);
            // The rival plays the card that completes a set with it...
            const theirs = card(hook, 'pv-tour-flying');
            whoEl(row, 1).append(theirs);
            await A.move(theirs, lg.cards, { then: () => theirs.classList.remove('pv-tour-flying') });
            lg.el.className = 'pv-tg stacked pv-tour-side';
            setLabel(lg, small, dz.m);
            A.flash(lg.el, 'red');
            say(cap, h('b', {}, small.cb.label), ` - and ${people[1][0]} takes it to their ${zoneDef(project, night).name}`);
            await A.wait(1600);
            await A.flyTo(lg.el, whoEl(row, 1), 800);
            setTurn(row, -1);
            say(cap, `Finish a set in one turn and nothing is left lone to steal`);
          },
        };
      },
      text: [
        P(B(zl(day)), ` are face up and score ×${mult(day)}. But a lone card there can be stolen: another player adds a card that completes a set with it, and takes the set.`),
        P(B(zl(night)), ` are face down: secret and safe, but they score ×${mult(night)}.`),
        P(`Tip: finish a set in your ${zl(day)} within one turn (play both cards) and nothing is left lone to steal.`),
      ],
    });
  }

  // 5. Hand limit and discards, on the same table as the draw piles.
  if (limit) {
    const md = S.marketDiscard && S.marketDiscard !== 'off' ? S.marketDiscard : null;
    const handIds = variety(limit + 2);
    const onTable = variety(12).slice(5, 5 + showCount);
    pages.push({
      id: 'limit',
      title: `Keep ${limit} cards`,
      scene: () => {
        const row = playersRow(2);
        const cap = caption();
        const tb = tableBox(38);
        onTable.forEach((id, k) => tb.put(k, id));
        const hand = handRow(handIds);
        hand.classList.add('tight');
        const el = h('div', { class: 'pv-tour-scene pv-tour-s-limit' }, row, cap, tb.el, h('div', { class: 'pv-tour-handwrap' }, hand, h('div', { class: 'pv-tour-under' }, 'your hand')));
        const extra = () => [...hand.children].slice(limit);
        return {
          el,
          async play(A) {
            setTurn(row, 0);
            say(cap, `End of your turn: ${limit + 2} cards, but you may keep ${limit}`);
            hand.classList.add('pv-tour-over');
            extra().forEach((x) => x.classList.add('pv-tour-extra-card'));
            await A.wait(2200);
            const k = 1;
            let under = 0;
            for (const x of extra()) {
              say(cap, md ? 'Put each extra card on top of a draw pile' : 'Discard the extra cards');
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
            if (!md) { say(cap, `${limit} cards: your turn is over`); return; }
            say(cap, `The pile now has ${under + 1} cards`);
            await A.wait(1600);
            setTurn(row, 1);
            say(cap, h('b', {}, people[1][0]), md === 'all' ? ` takes that card, and the ${under} under it come too: one action` : ' takes that card: the one under it is face up again');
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
            say(cap, md === 'all' ? 'Think twice before feeding a rival a big pile' : 'The deck fills the gap');
            setTurn(row, -1);
          },
        };
      },
      text: [
        P(`At the end of your turn you may hold at most `, B(String(limit)), ' cards.'),
        md ? P('Put any extra face up on top of the ', B('draw piles'), ', covering them (there is no discard pile).') : P('Discard any extra.'),
        md === 'all' ? P('Whoever takes a covered card takes ', B('the whole pile'), ' for one action: each card into their hand or their Night sets. So think twice before feeding a rival.') : null,
        md === 'reveal' ? P('When someone takes a covered card, the card under it is face up again in its place.') : null,
      ],
    });
  }

  // 6. The end and the final scoring: Night turned up, then the sums.
  const ends = { round: 'When the deck runs out, play goes on until everyone has had the same number of turns.', lastTurn: 'When the deck runs out, everyone gets one last turn.', now: 'When the deck runs out, the game ends after that turn.' };
  const endText = r.endGame?.trim() || ends[S.endWhenEmpty] || ends.round;
  const tally = [];
  if (big || small) tally.push({ z: day || scoreZones[0]?.zone, ex: big || small });
  if (night && small) tally.push({ z: night, ex: small });
  const loneScore = S.cardsScore && lone ? val(lone.id) || 0 : 0;
  pages.push({
    id: 'end',
    title: 'The end of the game',
    scene: tally.length ? () => {
      const cap = caption();
      const rows = tally.map((x) => {
        const n = h('b', {}, '');
        const cards = h('span', { class: 'pv-tour-tally-cards' }, x.ex.ids.map((id) => (x.z === night ? backCard() : card(id))));
        return { x, n, cards, el: h('div', { class: 'pv-tour-tally-row' }, h('span', { class: 'pv-tour-tally-zone' }, zl(x.z)), h('span', { class: 'pv-tour-tally-set' }, cards, h('span', {}, x.ex.cb.label)), h('span', { class: 'pv-tour-tally-sum' }, `${x.ex.pts} × ${mult(x.z)}`), n) };
      });
      const loneN = h('b', {}, '');
      const loneRow = lone ? h('div', { class: 'pv-tour-tally-row lone' }, h('span', { class: 'pv-tour-tally-zone' }, 'Lone'), h('span', { class: 'pv-tour-tally-set' }, h('span', { class: 'pv-tour-tally-cards' }, card(lone.id)), h('span', {}, lone.name)), h('span', {}), loneN) : null;
      const totalN = h('b', {}, '0');
      const totalRow = h('div', { class: 'pv-tour-tally-row total' }, h('span', { class: 'pv-tour-tally-zone' }, 'Total'), h('span', {}), h('span', {}), totalN);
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
          say(cap, 'The deck is empty: the game ends');
          await A.wait(1300);
          let sum = 0;
          for (const r0 of rows) {
            r0.el.classList.remove('pv-tour-hide');
            await A.anim(r0.el, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
            if (r0.x.z === night) {
              say(cap, `${zoneDef(project, night).name} are turned face up`);
              await A.wait(500);
              const backs = [...r0.cards.children];
              for (let k = 0; k < backs.length; k++) await A.turn(backs[k], card(r0.x.ex.ids[k]), 300);
            } else say(cap, `${zoneDef(project, r0.x.z).name} score ×${mult(r0.x.z)}`);
            await count(A, r0.n, r0.x.ex.pts * mult(r0.x.z));
            sum += r0.x.ex.pts * mult(r0.x.z);
            await A.wait(800);
          }
          if (loneRow) {
            loneRow.classList.remove('pv-tour-hide');
            say(cap, S.cardsScore ? 'Lone cards score their value' : 'Lone cards score nothing');
            await A.anim(loneRow, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
            loneN.textContent = String(loneScore);
            sum += loneScore;
            await A.wait(1000);
          }
          totalRow.classList.remove('pv-tour-hide');
          await A.anim(totalRow, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 400 });
          await count(A, totalN, sum);
          A.flash(totalRow);
          say(cap, 'The most points wins');
        },
      };
    } : null,
    text: [
      h('p', { class: 'pre' }, endText),
      P(B('Final scoring: '), [
        night ? `${zoneDef(project, night).name} are turned face up.` : null,
        ...scoreZones.map((z) => `${zoneDef(project, z.zone).name} score ×${Number(z.multiplier) || 1}.`),
        S.cardsScore ? 'Lone cards score their value.' : 'Lone cards score nothing.',
        'The most points wins.',
      ].filter(Boolean).join(' ')),
      highScores ? P('The best scores on this link go on its ', B('high score table'), '.') : null,
    ],
  });

  // 7. Spirits.
  const spirits = S.powers?.list || [];
  if (spirits.length) {
    pages.push({
      id: 'spirits',
      title: 'Bonus: the spirits',
      art: h('div', { class: 'pv-tour-spirits' }, spirits.map((pw) => h('div', { class: 'pv-tour-spirit' }, spiritFace(pw), h('b', {}, pw.name)))),
      text: [
        P('Each player can be a spirit with a power that bends the rules for their own sets.'),
        h('ul', { class: 'pv-tour-spirit-list' }, spirits.map((pw) => h('li', {}, B(`${pw.name}: `), pw.text))),
        P(inGame ? 'Tap a spirit by a player\'s name during the game to see it again.' : 'Choose a spirit for each seat on the next screen, pick Random, or play without.'),
      ],
    });
  }
  return pages;
}
