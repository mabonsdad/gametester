// The "How to play" tour: a few full-screen pages, each a picture and a
// little text. It is shown before a player's first game on a link (and again
// from the Rules buttons). Set-collection games get pages built from their
// settings, so the words follow the options in play; other games pass their
// own pages (their written rules).
import { setsCfg, setsCompiled } from './engine.js';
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
    page.className = `pv-tour-page pv-tour-p-${p.id} ${p.art ? '' : 'no-art'} ${dir}`;
    art.replaceChildren(p.art || '');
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
  // bigger one built on it (a Dinner that grows into Potions).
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
  const setRow = (ex, { extraIds = [], note = null } = {}) => h('div', { class: 'pv-tour-set' },
    h('div', { class: 'pv-tour-cards' }, ex.ids.map((id) => face(id, extraIds.includes(id) ? 'new' : ''))),
    h('div', { class: 'pv-tour-tag' }, B(ex.cb.label), h('span', { class: 'pv-tour-pts' }, `${ex.pts}`), note));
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

  // 2. Sets are the game.
  if (small) {
    pages.push({
      id: 'sets',
      title: 'Make sets: that is the game',
      art: h('div', { class: 'pv-tour-sets' },
        setRow(small),
        big ? h('div', { class: 'pv-tour-grow', 'aria-hidden': 'true' }, `+ ${added.map((id) => byId[id].name).join(' + ')}`, ' ⬇') : null,
        big ? setRow(big, { extraIds: added }) : null,
        lone ? h('div', { class: 'pv-tour-set lone' }, h('div', { class: 'pv-tour-cards' }, face(lone.id)),
          h('div', { class: 'pv-tour-tag' }, B('Lone card'), h('span', { class: 'pv-tour-pts' }, S.cardsScore ? `${val(lone.id) ?? '?'}` : '0'))) : null),
      text: [
        P('Collect cards and lay them down in ', B('sets'), '. ', S.cardsScore
          ? 'Every card scores its value, and a set adds a bonus on top.'
          : 'Only cards in a set score: a card in no set (a lone card) scores nothing.'),
        P(`A ${small.cb.label} is ${small.ids.map((id) => byId[id].name).join(' + ')}${S.cardsScore ? ` (bonus ${small.pts})` : ` (${small.pts} points)`}.`,
          big ? ` Add ${added.map((id) => `a ${byId[id].name}`).join(' and ')} and it becomes ${big.cb.label}${S.cardsScore ? ` (bonus ${big.pts})` : ` (${big.pts})`}: small sets grow into bigger ones.` : ''),
        S.arrange === 'auto' ? P('Your cards sort themselves into the best sets as you play them.') : null,
        P('Every set and its points is in ', B('📜 Sets & scores'), ' during the game.'),
      ],
    });
  }

  // 3. The face-up row grows over the first round.
  if (S.marketRamp && S.marketZone) {
    const pics = variety(showCount);
    pages.push({
      id: 'ramp',
      title: `The ${marketLc} fill up`,
      art: h('div', { class: 'pv-tour-ramp' }, Array.from({ length: showCount }, (_, k) => h('div', { class: 'pv-tour-ramp-row' },
        h('span', { class: 'pv-tour-ramp-who' }, `Turn ${k + 1}`),
        h('div', { class: 'pv-tour-cards' }, pics.slice(0, k + 1).map((id, j) => face(id, j === k ? 'new' : '')))))),
      text: [
        P('The first player starts with just ', B('1'), ` card face up. Each turn of the first round turns one more face up (2 for the second player, 3 for the third) until there are `, B(String(showCount)), '.'),
        P('So going first is not a big head start: the first players have less to choose from.'),
        S.draw === false ? P(`You pick up only from the ${marketLc}. The deck fills each gap.`) : null,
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

  // 4b. Day and Night.
  if (day && night) {
    const dayEx = small || examples[0];
    const steal = lone || null;
    pages.push({
      id: 'zones',
      title: `${zoneDef(project, day).name} and ${zoneDef(project, night).name}`,
      art: h('div', { class: 'pv-tour-zones' },
        h('div', { class: 'pv-tour-zone day' },
          h('div', { class: 'pv-tour-zone-head' }, B(zl(day)), h('span', { class: 'pv-tour-mult' }, `×${mult(day)}`)),
          dayEx ? h('div', { class: 'pv-tour-cards' }, dayEx.ids.map((id) => face(id))) : null,
          steal ? h('div', { class: 'pv-tour-cards lone' }, face(steal.id, 'at-risk'), h('span', { class: 'pv-tour-risk' }, 'lone: can be stolen')) : null),
        h('div', { class: 'pv-tour-zone night' },
          h('div', { class: 'pv-tour-zone-head' }, B(zl(night)), h('span', { class: 'pv-tour-mult' }, `×${mult(night)}`)),
          h('div', { class: 'pv-tour-cards' }, backCard(), backCard(), backCard()),
          h('span', { class: 'pv-tour-safe' }, 'secret and safe'))),
      text: [
        P(B(zl(day)), ` are face up and score ×${mult(day)}. But a lone card there can be stolen: another player adds a card that completes a set with it, and takes the set.`),
        P(B(zl(night)), ` are face down: secret and safe, but they score ×${mult(night)}.`),
        P(`Tip: finish a set in your ${zl(day)} within one turn (play both cards) and nothing is left lone to steal.`),
      ],
    });
  }

  // 5. Hand limit and discards.
  if (limit) {
    const handIds = variety(limit + 2);
    const md = S.marketDiscard && S.marketDiscard !== 'off' ? S.marketDiscard : null;
    pages.push({
      id: 'limit',
      title: `Keep ${limit} cards`,
      art: h('div', { class: 'pv-tour-limit' },
        h('div', { class: 'pv-tour-hand' }, handIds.map((id, k) => face(id, k >= limit ? 'extra' : ''))),
        h('div', { class: 'pv-tour-arrow', 'aria-hidden': 'true' }, md ? `2 extra ⬇ onto the ${marketLc}` : '2 extra ⬇ discarded'),
        md ? h('div', { class: 'pv-tour-cards row' },
          h('div', { class: 'pv-tour-pile' }, face(variety(1)[0]), face(handIds[limit], 'on'), face(handIds[limit + 1], 'on two')),
          variety(showCount).slice(1, showCount).map((id) => face(id))) : null),
      text: [
        P(`At the end of your turn you may hold at most `, B(String(limit)), ' cards.'),
        md ? P(`Put any extra face up on top of the ${marketLc}, covering them (there is no discard pile).`) : P('Discard any extra.'),
        md === 'all' ? P('Whoever takes a covered card takes ', B('the whole pile'), ' for one action: each card into their hand or their Night sets. So think twice before feeding a rival.') : null,
        md === 'reveal' ? P('When someone takes a covered card, the card under it is face up again in its place.') : null,
      ],
    });
  }

  // 6. The end and the final scoring.
  const ends = { round: 'When the deck runs out, play goes on until everyone has had the same number of turns.', lastTurn: 'When the deck runs out, everyone gets one last turn.', now: 'When the deck runs out, the game ends after that turn.' };
  const endText = r.endGame?.trim() || ends[S.endWhenEmpty] || ends.round;
  const tally = [];
  if (big || small) tally.push({ z: day || scoreZones[0]?.zone, ex: big || small });
  if (night && small) tally.push({ z: night, ex: small });
  const total = tally.reduce((a, x) => a + x.ex.pts * mult(x.z), 0) + (S.cardsScore && lone ? val(lone.id) || 0 : 0);
  pages.push({
    id: 'end',
    title: 'The end of the game',
    art: tally.length ? h('div', { class: 'pv-tour-tally' },
      tally.map((x) => h('div', { class: 'pv-tour-tally-row' },
        h('span', { class: 'pv-tour-tally-zone' }, zl(x.z)),
        h('span', { class: 'pv-tour-tally-set' }, x.ex.cb.label),
        h('span', { class: 'pv-tour-tally-sum' }, `${x.ex.pts} × ${mult(x.z)}`),
        h('b', {}, String(x.ex.pts * mult(x.z))))),
      lone ? h('div', { class: 'pv-tour-tally-row lone' }, h('span', { class: 'pv-tour-tally-zone' }, 'Lone'), h('span', { class: 'pv-tour-tally-set' }, lone.name), h('span', {}), h('b', {}, S.cardsScore ? String(val(lone.id) || 0) : '0')) : null,
      h('div', { class: 'pv-tour-tally-row total' }, h('span', { class: 'pv-tour-tally-zone' }, 'Total'), h('span', {}), h('span', {}), h('b', {}, String(total)))) : null,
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
      art: h('div', { class: 'pv-tour-spirits' }, spirits.map((pw) => h('div', { class: 'pv-tour-spirit' }, face(pw.card), h('b', {}, pw.name)))),
      text: [
        P('Each player can be a spirit with a power that bends the rules for their own sets.'),
        h('ul', { class: 'pv-tour-spirit-list' }, spirits.map((pw) => h('li', {}, B(`${pw.name}: `), pw.text))),
        P(inGame ? 'Tap a spirit by a player\'s name during the game to see it again.' : 'Choose a spirit for each seat on the next screen, pick Random, or play without.'),
      ],
    });
  }
  return pages;
}
