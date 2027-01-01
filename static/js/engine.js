// Game engine: a rules-agnostic "card table" with an event log.
//
// By default the engine does not enforce game rules (those are free text
// written by the designer and interpreted by humans or AI). Projects can opt in
// to automation (project.automation): trick-taking play, legal-move checks,
// formula-based scoring and end conditions - see the "automation" section.
// It provides:
//   * zones (shared or per player) holding ordered cards (last = top)
//   * primitive actions: move, draw, flip, shuffle, counter, phase, endTurn, endGame, note
//   * a seeded RNG so a game can be replayed exactly from its seed + actions
//   * a log of every action (with a redacted public text for hidden info)
//   * a per-turn timeline of counters, used by the Insights panel and later analysis
//
// State is plain JSON; callers keep snapshots for undo.

import { END_AT, ENFORCE, SCORE_EVENTS, SCORE_WHO, zoneDef } from './model.js';
import { run as runExpr } from './expr.js';
import { named } from './names.js';
import { BONUS, CHARACTER, HERO_NAMES, needOf, placing, rateOrders, scoreOf } from './duel.js';
import { assignCards, bestTrickUsing, bestTrickWith, bestTricks, compileSets, matchGroup, tricksUsing } from './sets.js';

// ------------------------------------------------------------------ RNG
function rand(st) {
  let t = (st.rng = (st.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffleArray(st, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand(st) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// ------------------------------------------------------------------ helpers
export const clone = (x) => JSON.parse(JSON.stringify(x));

export function player(st, pid) {
  return st.players.find((p) => p.id === pid);
}

export function activePlayer(st) {
  return st.players[st.turn.active];
}

export function cardDef(project, st, uid) {
  const c = st.cards[uid];
  return c && project.cards.find((d) => d.id === c.defId);
}

export function zoneOf(st, uid) {
  const c = st.cards[uid];
  return c && st.zones[c.zone];
}

// Resolve a zone reference: an instance id ("deck", "p2.hand") or a
// per-player zone definition id ("hand") meaning that player's own zone.
export function resolveZone(st, ref, pid) {
  if (!ref) return null;
  if (st.zones[ref]) return ref;
  if (pid && st.zones[`${pid}.${ref}`]) return `${pid}.${ref}`;
  return null;
}

// Is this card's face visible to player `pid`? (pid null = public / everyone)
export function isVisibleTo(project, st, uid, pid) {
  const c = st.cards[uid];
  const z = st.zones[c.zone];
  const def = zoneDef(project, z.defId) || {};
  if (def.visibility === 'owner') return (!!pid && z.owner === pid) || (!!st.revealed?.includes(z.defId) && def.layout !== 'hand');
  if (!c.faceUp && pid && isSets(project) && reserveOf(project, st, pid) === uid) return true; // a power that sees the top of the deck
  if (!c.faceUp) return st.revealed?.includes(z.defId) || false;
  if (def.layout === 'stack') return z.cards[z.cards.length - 1] === uid; // only the top of a pile
  return true;
}

function isPublic(project, st, uid) {
  return isVisibleTo(project, st, uid, null);
}

function cardName(project, st, uid) {
  return cardDef(project, st, uid)?.name || uid;
}

// "a Villager", "an Alpha Wolf": for the short move messages.
const aName = (name) => (/^The \p{Lu}/u.test(String(name)) ? String(name) : `${/^[aeiou]/i.test(String(name)) ? 'an' : 'a'} ${name}`);

function zoneLabel(st, zid) {
  return st.zones[zid]?.name || zid;
}

// A move message as a template and its values (logMsg), kept in the log
// beside its English text so the player view can show it in the player's
// language (i18n.js renderMessage; tools/i18n_check.mjs lists the templates).
// In a template {x|a} puts "a" or "an" before x in English; a list value
// reads "A, B", { and: [...] } "A and B", { or } "A or B", { plus } "A + B";
// a value can be a logMsg itself. logMsgN: one for a count of 1.
const logMsg = (id, params = {}) => ({ id, params });
const logMsgN = (n, one, id, params = {}) => ({ id, one, params: { n, ...params } });
function english(m) {
  const tpl = m.one && m.params.n === 1 ? m.one : m.id;
  return tpl.replace(/\{(\w+)(\|a)?\}/g, (all, k, a, at) => named(fill(all, k, a), tpl.slice(0, at)));
  function fill(all, k, a) {
    const v = m.params[k];
    if (v == null) return all;
    // ([card, zone] in a list: "Seer (hand)"; a logMsg in a message is its text.)
    const one = (x) => (Array.isArray(x) ? `${x[0]} (${x[1]})` : x && typeof x === 'object' ? english(x) : a ? aName(x) : String(x));
    if (Array.isArray(v)) return v.map(one).join(', ');
    // (Later names in a list: "Seer or the Piper", as list() in i18n.js.)
    const many = (xs, sep) => xs.map(one).map((x, i) => (i ? named(x, ' ') : x)).join(sep);
    if (typeof v === 'object') return v.id ? english(v) : v.or ? many(v.or, ' or ') : v.plus ? v.plus.map(one).join(' + ') : many(v.and || [], ' and ');
    return one(v);
  }
}

// text: the English, or a logMsg. extra.publicText / publicMsg: what the
// other players are told (when it is not the same).
function log(st, actor, type, text, extra = {}) {
  const m = text && typeof text === 'object' ? text : null;
  const pub = extra.publicMsg ? english(extra.publicMsg) : extra.publicText;
  st.log.push({
    i: st.log.length,
    turn: st.turn.number,
    phase: st.turn.phase,
    actor,
    type,
    text: m ? english(m) : text,
    publicText: pub ?? (m ? english(m) : text),
    ...(m ? { msg: m, publicMsg: extra.publicMsg ?? (extra.publicText === undefined ? m : undefined) } : {}),
    data: extra.data,
    t: Date.now(),
  });
}

function addZone(st, def, owner) {
  const id = owner ? `${owner}.${def.id}` : def.id;
  const ownerName = owner ? player(st, owner).name : null;
  st.zones[id] = { id, defId: def.id, owner, name: owner ? `${ownerName}: ${def.name}` : def.name, cards: [] };
  st.zoneOrder.push(id);
}

function zonesFor(st, project, ref) {
  // A setup reference to a per-player zone def means "every player's".
  const def = zoneDef(project, ref);
  if (def?.scope === 'player') return st.players.map((p) => `${p.id}.${ref}`);
  return st.zones[ref] ? [ref] : [];
}

function placeCard(project, st, uid, toZid, { faceUp, position } = {}) {
  const c = st.cards[uid];
  const from = st.zones[c.zone];
  from.cards.splice(from.cards.indexOf(uid), 1);
  const to = st.zones[toZid];
  const def = zoneDef(project, to.defId) || {};
  c.zone = toZid;
  c.faceUp = faceUp ?? def.faceUp ?? true;
  if (position === 'bottom') to.cards.unshift(uid);
  else if (Number.isInteger(position) && position >= 0 && position < to.cards.length) to.cards.splice(position, 0, uid);
  else to.cards.push(uid);
}

// ------------------------------------------------------------------ create
const KNOWN_STYLES = ['free', 'tricks', 'shedding', 'sets', 'duel'];

export function createGame(project, { players, seed, options } = {}) {
  const style = project.automation?.style;
  if (style && !KNOWN_STYLES.includes(style)) {
    // An open page running older code than the project needs: playing on would ignore the rules.
    throw new Error(`This game uses rules ("${style}") that this copy of the app does not know yet. Reload the page to get the latest version.`);
  }
  seed = Number.isFinite(seed) ? seed >>> 0 : Math.floor(Math.random() * 2 ** 31);
  const st = {
    v: 1,
    projectId: project.id,
    seed,
    rng: seed,
    players: [],
    zones: {},
    zoneOrder: [],
    cards: {},
    turn: { number: 1, active: 0, phase: 0 },
    status: 'playing',
    result: null,
    log: [],
    timeline: [],
    assessments: [],
    teams: [],
    dealer: 0,
    hand: null,
    handsPlayed: 0,
    lastTrick: null,
    lastHand: null,
    pending: null, // a pause waiting for 'continue' (see options)
    dir: 1, // 1 = the project's turn direction, -1 = reversed
    announce: null, // announcements made this turn, before playing: { pid, ids }
    catchable: null, // a missed announcement that other players can still catch
    annStats: {}, // per player, per announcement: made / missed / caught / catches / unnecessary
    options: { pauseTricks: false, pauseHands: false, ...(options || {}) },
    created: Date.now(),
  };
  players.forEach((p, i) => {
    st.players.push({
      id: 'p' + (i + 1),
      seat: i,
      name: p.name || `Player ${i + 1}`,
      controller: p.controller || 'human',
      counters: Object.fromEntries(project.counters.map((c) => [c.id, Number(c.start) || 0])),
    });
  });
  for (const def of project.zones) {
    if (def.scope === 'player') st.players.forEach((p) => addZone(st, def, p.id));
    else addZone(st, def, null);
  }
  const fallback = project.zones.find((z) => z.scope === 'shared' && z.layout === 'stack')?.id
    || project.zones.find((z) => z.scope === 'shared')?.id;
  if (!fallback) throw new Error('The project needs at least one shared zone (e.g. a draw pile).');
  let n = 0;
  // Set games can leave some cards out with fewer players (removeFor: { 3: { witch: 1 } }).
  const removed = (isSets(project) && setsCfg(project).removeFor?.[players.length]) || {};
  for (const def of project.cards) {
    const copies = Math.max(0, (parseInt(def.count ?? 1, 10) || 0) - (Number(removed[def.id]) || 0));
    const zid = st.zones[def.startZone] ? def.startZone : fallback;
    const zdef = zoneDef(project, st.zones[zid].defId);
    for (let i = 0; i < copies; i++) {
      const id = 'c' + ++n;
      st.cards[id] = { uid: id, defId: def.id, zone: zid, faceUp: !!zdef.faceUp };
      st.zones[zid].cards.push(id);
    }
  }
  if (isSets(project)) n += setupPowers(project, st, fallback, n);
  log(st, 'system', 'setup', `New game: ${players.length} players, ${n} cards, seed ${seed}.`);
  st.teams = makeTeams(project, st);
  if (st.teams.length) log(st, 'system', 'setup', `Teams: ${st.teams.map((t) => t.name).join(' vs ')}.`);
  if (isAutomated(project)) {
    st.dealer = project.turn.firstPlayer === 'random'
      ? Math.floor(rand(st) * st.players.length)
      : (st.players.length - 1); // so seat 1 (left of the dealer) leads first
    startHand(project, st, true);
    return st;
  }
  for (const step of project.setup || []) {
    try {
      runSetupStep(project, st, step);
    } catch (e) {
      log(st, 'system', 'warning', `Setup step "${step.op}" failed: ${e.message}`);
    }
  }
  if (project.turn.firstPlayer === 'random') st.turn.active = Math.floor(rand(st) * st.players.length);
  if (isDuel(project)) {
    if (!duelReady(project)) throw new Error('This game was made with older rules. Create a new copy of it to play with the new ones.');
    if (st.players.length < 2) throw new Error('This game needs at least 2 players. Add a quick bot to play on your own.');
    st.duel = { battle: 0, stage: 'build', names: {}, plans: {}, swapped: {}, results: [] };
    duelMixCharacters(project, st);
    st.turn.active = 0;
  }
  startTurn(project, st);
  return st;
}

// Player powers (set collection): who has which, and the extra cards they
// bring into the deck. -> the number of cards added
function setupPowers(project, st, fallback, n) {
  const P = setsCfg(project).powers;
  // minPlayers: a power only dealt out with at least that many players.
  const list = Array.isArray(P?.list) ? P.list.filter((x) => x?.id && !((Number(x.minPlayers) || 0) > st.players.length)) : [];
  if (!P || P.mode !== 'random' || !list.length) return 0;
  // fixed: { p2: '<power id>' } gives that player a power, { p3: 'none' } none;
  // everyone else gets a random one (all different while there are enough).
  const fixed = P.fixed || {};
  const free = list.filter((x) => !Object.values(fixed).includes(x.id));
  shuffleArray(st, free);
  st.powers = {};
  for (const p of st.players) {
    if (fixed[p.id] === 'none') continue;
    const want = list.find((x) => x.id === fixed[p.id]);
    st.powers[p.id] = (want || free.shift() || list[Math.floor(rand(st) * list.length)]).id;
  }
  let added = 0;
  for (const p of st.players.filter((x) => st.powers[x.id])) {
    for (const [defId, k] of Object.entries(playerPower(project, st, p.id).deck || {})) {
      const def = project.cards.find((c) => c.id === defId);
      if (!def) continue;
      const zid = st.zones[def.startZone] ? def.startZone : fallback;
      for (let i = 0; i < (Number(k) || 0); i++) {
        const id = 'c' + (n + ++added);
        st.cards[id] = { uid: id, defId, zone: zid, faceUp: !!zoneDef(project, st.zones[zid].defId)?.faceUp };
        st.zones[zid].cards.push(id);
      }
    }
  }
  log(st, 'system', 'setup', `Powers: ${st.players.map((p) => `${p.name} - ${playerPower(project, st, p.id)?.name || 'none'}`).join('; ')}.`,
    { data: { powers: { ...st.powers } } });
  return added;
}

// After the deal: the cards a player's power lets them start with. With
// powers.startExtra they are extra cards, kept apart from the deck (only the
// spirits in play use theirs); otherwise they come from the draw pile (or, if
// none is left there, the face-up cards, refilled).
function powerStartCards(project, st) {
  const S = setsCfg(project);
  for (const p of st.players) {
    const pw = playerPower(project, st, p.id);
    const hand = `${p.id}.hand`;
    if (!pw?.start?.length || !st.zones[hand]) continue;
    for (const defId of pw.start) {
      if (S.powers?.startExtra) {
        if (!project.cards.some((c) => c.id === defId)) continue;
        const u = `c${Object.keys(st.cards).length + 1}`;
        st.cards[u] = { uid: u, defId, zone: hand, faceUp: true };
        st.zones[hand].cards.push(u);
        log(st, 'system', 'setup', `${p.name} starts with a ${cardName(project, st, u)} (${pw.name}).`, { data: { player: p.id, card: u } });
        continue;
      }
      const find = (zid) => (st.zones[zid]?.cards || []).slice().reverse().find((u) => st.cards[u].defId === defId);
      let u = find(S.drawZone);
      if (u) placeCard(project, st, u, hand);
      else if ((u = find(S.marketZone))) {
        const at = st.zones[S.marketZone].cards.indexOf(u);
        placeCard(project, st, u, hand);
        const top = st.zones[S.drawZone]?.cards.at(-1);
        if (top) placeCard(project, st, top, S.marketZone, { faceUp: true, position: at });
      }
      if (u) log(st, 'system', 'setup', `${p.name} starts with a ${cardName(project, st, u)} (${pw.name}).`, { data: { player: p.id, card: u } });
    }
  }
}

function runSetupStep(project, st, step) {
  const count = Math.max(0, parseInt(step.count ?? 1, 10) || 0);
  if (step.op === 'shuffle') {
    for (const zid of zonesFor(st, project, step.zone)) shuffleArray(st, st.zones[zid].cards);
    log(st, 'system', 'setup', `Shuffled ${zoneLabel(st, step.zone) || step.zone}.`);
  } else if (step.op === 'deal' || step.op === 'move') {
    const from = st.zones[step.from];
    if (!from) throw new Error(`no zone "${step.from}"`);
    const targets = zonesFor(st, project, step.to);
    if (!targets.length) throw new Error(`no zone "${step.to}"`);
    // Deal round-robin one card at a time: from seat 1, or (trick games) from
    // the player to the dealer's left, so the last card goes to the dealer.
    if (isAutomated(project) && targets.length === st.players.length) {
      const start = nextSeat(project, st, st.dealer);
      for (let r = 0; r < start; r++) targets.push(targets.shift());
    }
    for (let k = 0; k < count; k++) {
      for (const zid of targets) {
        const top = from.cards[from.cards.length - 1];
        if (!top) break;
        placeCard(project, st, top, zid, { faceUp: step.faceUp });
        if (st.hand) st.hand.lastDealt = top;
      }
    }
    log(st, 'system', 'setup', `${step.op === 'deal' ? 'Dealt' : 'Moved'} ${count} card(s) from ${from.name} to ${targets.length > 1 ? 'each player\'s ' + (zoneDef(project, step.to)?.name || step.to) : zoneLabel(st, targets[0])}.`);
  } else if (step.op === 'counter') {
    for (const p of st.players) p.counters[step.counter] = Number(step.value) || 0;
    log(st, 'system', 'setup', `Set ${step.counter} to ${step.value} for everyone.`);
  }
}

function startTurn(project, st) {
  if (isAutomated(project)) return; // automated games advance by themselves
  const p = activePlayer(st);
  log(st, 'system', 'turn', `Turn ${st.turn.number}: ${p.name}`);
  const d = project.turn.drawAtStart || {};
  const count = parseInt(d.count, 10) || 0;
  if (count > 0 && st.status === 'playing') {
    const from = resolveZone(st, d.from, p.id);
    const to = resolveZone(st, 'hand', p.id);
    if (from && to) doDraw(project, st, p.id, from, to, count, true);
  }
}

function doDraw(project, st, actor, fromZid, toZid, count, auto = false) {
  const from = st.zones[fromZid];
  let drawn = 0;
  const names = [];
  for (let k = 0; k < count; k++) {
    const top = from.cards[from.cards.length - 1];
    if (!top) break;
    placeCard(project, st, top, toZid);
    names.push(cardName(project, st, top));
    drawn++;
  }
  const who = player(st, actor)?.name || actor;
  const pub = isPublicZone(project, st, toZid);
  const base = `${who} ${auto ? 'drew (start of turn)' : 'drew'} ${drawn} card(s) from ${from.name} to ${zoneLabel(st, toZid)}`;
  log(st, actor, 'draw', `${base}: ${names.join(', ') || 'none - empty'}`, {
    publicText: pub ? `${base}: ${names.join(', ')}` : `${base}.`,
    data: { from: fromZid, to: toZid, count: drawn },
  });
  return drawn;
}

function isPublicZone(project, st, zid) {
  const def = zoneDef(project, st.zones[zid].defId) || {};
  return def.visibility !== 'owner' && def.faceUp !== false;
}

function snapshotTimeline(st) {
  st.timeline.push({
    turn: st.turn.number,
    player: activePlayer(st).id,
    counters: Object.fromEntries(st.players.map((p) => [p.id, { ...p.counters }])),
  });
}

// ------------------------------------------------------------------ actions
// apply() mutates `st` in place and throws on an invalid action.
export function apply(project, st, action) {
  const a = action || {};
  const actor = a.actor || activePlayer(st).id;
  const who = player(st, actor)?.name || actor;
  if (isSets(project) && st.hand && st.status === 'playing' && player(st, actor) && ['move', 'draw', 'swap', 'take', 'placeUnder', 'endTurn', 'stack', 'arrange', 'steal', 'retire', 'ward'].includes(a.type)) {
    setsApply(project, st, a, actor);
    return st;
  }
  if (st.duel && ['build', 'swap', 'plan', 'vote', 'endTurn'].includes(a.type)) {
    duelApply(project, st, a, actor);
    return st;
  }
  if (st.catchable && ['move', 'draw', 'endTurn'].includes(a.type) && player(st, actor)) {
    log(st, 'system', 'announce', `Nobody caught ${player(st, st.catchable.pid).name} in time.`);
    st.catchable = null;
  }
  switch (a.type) {
    case 'move': {
      const c = st.cards[a.card];
      if (!c) throw new Error(`no card "${a.card}"`);
      const to = resolveZone(st, a.to, actor);
      if (!to) throw new Error(`no zone "${a.to}"`);
      const fromZid = c.zone;
      if (isShedPlay(project, st, fromZid, to) || isTrickPlay(project, st, fromZid, to)) {
        const owner = st.zones[fromZid].owner;
        const said = announcedIds(st, owner, a.announce);
        const before = requiredAnnouncements(project, st, owner, 'beforePlay');
        placeCard(project, st, a.card, to, { faceUp: true });
        const after = requiredAnnouncements(project, st, owner, 'afterPlay');
        const handNo = st.hand.number;
        if (isShedding(project)) {
          playShed(project, st, owner, a.card, a.choose);
        } else {
          log(st, owner, 'play', `${player(st, owner).name} played ${cardName(project, st, a.card)}`, { data: { card: a.card, from: fromZid, to } });
          playToTrick(project, st, owner, a.card);
        }
        // Announcements are settled after the play, unless the hand/round just ended.
        if (st.status === 'playing' && st.hand?.number === handNo) settleAnnouncements(project, st, owner, { ...before, ...after }, said);
        if (st.announce?.pid === owner) st.announce = null;
        break;
      }
      const wasPublic = isPublic(project, st, a.card);
      placeCard(project, st, a.card, to, { faceUp: a.faceUp, position: a.position });
      const nowPublic = isPublic(project, st, a.card);
      const name = cardName(project, st, a.card);
      const text = `${who} moved ${name} from ${zoneLabel(st, fromZid)} to ${zoneLabel(st, to)}`;
      log(st, actor, 'move', text, {
        publicText: wasPublic || nowPublic ? text : `${who} moved a card from ${zoneLabel(st, fromZid)} to ${zoneLabel(st, to)}`,
        data: { card: a.card, from: fromZid, to },
      });
      break;
    }
    case 'draw': {
      if (isShedding(project) && st.hand && st.status === 'playing' && player(st, actor)) {
        shedDraw(project, st, actor);
        break;
      }
      const from = resolveZone(st, a.from || 'deck', actor);
      if (!from) throw new Error(`no zone "${a.from}"`);
      const to = resolveZone(st, a.to || 'hand', actor);
      if (!to) throw new Error(`no zone "${a.to}"`);
      doDraw(project, st, actor, from, to, Math.max(1, parseInt(a.count ?? 1, 10) || 1));
      break;
    }
    case 'swap': {
      // Exchange two cards' places (zone and position).
      const x = st.cards[a.card];
      const y = st.cards[a.with];
      if (!x || !y) throw new Error(`no card "${x ? a.with : a.card}"`);
      swapCards(project, st, a.card, a.with);
      log(st, actor, 'swap', `${who} swapped ${cardName(project, st, a.card)} and ${cardName(project, st, a.with)}`, { data: { card: a.card, with: a.with } });
      break;
    }
    case 'flip': {
      const c = st.cards[a.card];
      if (!c) throw new Error(`no card "${a.card}"`);
      c.faceUp = !c.faceUp;
      const text = `${who} flipped ${cardName(project, st, a.card)} face ${c.faceUp ? 'up' : 'down'}`;
      log(st, actor, 'flip', text, { publicText: c.faceUp ? text : `${who} flipped a card face down`, data: { card: a.card } });
      break;
    }
    case 'shuffle': {
      const zid = resolveZone(st, a.zone, actor);
      if (!zid) throw new Error(`no zone "${a.zone}"`);
      shuffleArray(st, st.zones[zid].cards);
      log(st, actor, 'shuffle', `${who} shuffled ${zoneLabel(st, zid)}`, { data: { zone: zid } });
      break;
    }
    case 'counter': {
      const p = player(st, a.player || actor);
      if (!p) throw new Error(`no player "${a.player}"`);
      if (!(a.counter in p.counters)) throw new Error(`no counter "${a.counter}"`);
      const before = p.counters[a.counter];
      p.counters[a.counter] = a.value !== undefined ? Number(a.value) : before + (Number(a.delta) || 0);
      log(st, actor, 'counter', `${p.name} ${a.counter}: ${before} → ${p.counters[a.counter]}${actor !== p.id ? ` (by ${who})` : ''}`, {
        data: { player: p.id, counter: a.counter, before, after: p.counters[a.counter] },
      });
      break;
    }
    case 'phase': {
      const phases = project.turn.phases || [];
      if (st.turn.phase < phases.length - 1) st.turn.phase++;
      log(st, actor, 'phase', `Phase: ${phases[st.turn.phase]?.name || st.turn.phase + 1}`);
      break;
    }
    case 'announce': {
      const rule = announcementRules(project).find((r) => r.id === a.id);
      if (!rule) throw new Error(`no announcement "${a.id}"`);
      if (!st.announce || st.announce.pid !== actor) st.announce = { pid: actor, ids: [] };
      if (!st.announce.ids.includes(a.id)) st.announce.ids.push(a.id);
      log(st, actor, 'announce', `${who}: "${rule.label}"`, { data: { id: a.id } });
      break;
    }
    case 'catch': {
      const C = st.catchable;
      if (!C) throw new Error('there is nobody to catch');
      if (actor === C.pid) throw new Error('you cannot catch yourself');
      st.catchable = null;
      const rule = announcementRules(project).find((r) => r.id === C.id);
      applyPenalty(project, st, C.pid, rule, player(st, actor) ? actor : null, true);
      break;
    }
    case 'continue': {
      const pause = st.pending;
      if (!pause) break;
      st.pending = null;
      if (pause.type === 'duel') duelContinue(project, st);
      else if (pause.type === 'trick') resolveTrick(project, st);
      else if (pause.type === 'hand') startHand(project, st, false);
      break;
    }
    case 'endTurn': {
      if (st.status !== 'playing') throw new Error('the game has ended');
      if (isShedding(project) && st.hand) {
        const p = activePlayer(st);
        log(st, p.id, 'pass', `${p.name} ${st.hand.drew ? 'keeps the drawn card and passes' : 'passes'}.`);
        shedAdvance(project, st, p.id, 0);
        break;
      }
      log(st, actor, 'endTurn', `${who} ended their turn`);
      if (announcementRules(project).length) {
        const pid = activePlayer(st).id;
        settleAnnouncements(project, st, pid, requiredAnnouncements(project, st, pid, 'afterPlay'), announcedIds(st, pid, a.announce));
        st.announce = null;
      }
      fireScoring(project, st, 'turnEnd', { actor: activePlayer(st).id });
      snapshotTimeline(st);
      if (checkEnd(project, st, 'turnEnd')) break;
      const n = st.players.length;
      const step = project.turn.direction === 'counterclockwise' ? -1 : 1;
      st.turn.active = (st.turn.active + step + n) % n;
      st.turn.number++;
      st.turn.phase = 0;
      startTurn(project, st);
      break;
    }
    case 'endGame': {
      snapshotTimeline(st);
      finishGame(st, [].concat(a.winner || []), a.reason || '', actor);
      break;
    }
    case 'note': {
      // actor 'designer' = playtester observation; 'system' = harness warning.
      const label = actor === 'designer' ? 'Designer note: ' : actor === 'system' ? '⚠ ' : `${who}: `;
      log(st, actor, 'note', label + (a.text || ''), {
        publicText: a.private ? `${who} (private reasoning hidden)` : undefined,
        data: a.kind ? { kind: a.kind } : undefined,
      });
      break;
    }
    case 'assess': {
      // AI self-assessment for analysis: how a seat feels about its chances.
      st.assessments.push({ turn: st.turn.number, player: actor, winConfidence: a.winConfidence, experience: a.experience || '' });
      break;
    }
    default:
      throw new Error(`unknown action type "${a.type}"`);
  }
  if (isSets(project) && st.hand && st.status === 'playing' && ['move', 'swap', 'flip'].includes(a.type)) setsRescore(project, st);
  return st;
}

// ------------------------------------------------------------------ analysis helpers
// Competitors are teams when the game has partnerships, otherwise players.
export function competitors(st) {
  return st.teams?.length
    ? st.teams.map((t) => ({ id: t.id, name: t.name, rep: t.players[0] }))
    : st.players.map((p) => ({ id: p.id, name: p.name, rep: p.id }));
}

export function competitorName(st, id) {
  return st.teams?.find((t) => t.id === id)?.name || player(st, id)?.name || id;
}

// Leader per timeline entry by a counter, and number of lead changes.
export function leadStats(st, counterId) {
  const comps = competitors(st);
  const points = st.timeline.map((t) => {
    let best = null; let bestV = -Infinity; let tie = false;
    for (const c of comps) {
      const v = t.counters[c.rep]?.[counterId] ?? 0;
      if (v > bestV) { best = c.id; bestV = v; tie = false; } else if (v === bestV) tie = true;
    }
    return { turn: t.turn, leader: tie ? null : best, value: bestV };
  });
  let changes = 0; let last = null; let lastChangeTurn = null;
  for (const p of points) {
    if (p.leader && p.leader !== last) {
      if (last) changes++;
      last = p.leader;
      lastChangeTurn = p.turn;
    }
  }
  return { points, changes, leader: last, lastChangeTurn };
}

// ================================================================== automation
// Optional, per project (project.automation). Free-form projects only use the
// scoring rules / end conditions on 'turnEnd'; trick-taking projects get the
// full flow: deal, trumps, follow suit, trick resolution, hand scoring, redeal.

const NO_AUTOMATION = { style: 'free', enforce: 'off', autoScore: false, teams: 'none', scoring: [], endWhen: [], tricks: {} };
export const automation = (project) => project.automation || NO_AUTOMATION;
export const isTricks = (project) => automation(project).style === 'tricks';
export const isShedding = (project) => automation(project).style === 'shedding';
export const isSets = (project) => automation(project).style === 'sets';
export const isAutomated = (project) => isTricks(project) || isShedding(project) || isSets(project);

function statOf(project, st, uid, stat) {
  return cardDef(project, st, uid)?.stats?.[stat];
}

function nextSeat(project, st, seat, from = 1) {
  const n = st.players.length;
  const step = (project.turn.direction === 'counterclockwise' ? -1 : 1) * (st.dir || 1);
  return (((seat + step * from) % n) + n) % n;
}

export function teamOf(st, pid) {
  return st.teams?.find((t) => t.players.includes(pid)) || null;
}

function makeTeams(project, st) {
  const n = st.players.length;
  if (automation(project).teams !== 'partners' || n < 4 || n % 2) return [];
  const k = n / 2;
  const letters = 'ABC';
  return Array.from({ length: k }, (_, i) => {
    const members = [st.players[i], st.players[i + k]];
    return { id: `t${i + 1}`, name: `Team ${letters[i]} (${members.map((p) => p.name).join(' & ')})`, players: members.map((p) => p.id) };
  });
}

function packZone(project, st) {
  const deal = (project.setup || []).find((s) => s.op === 'deal' && st.zones[s.from]);
  if (deal) return deal.from;
  return st.zoneOrder.find((z) => !st.zones[z].owner && zoneDef(project, st.zones[z].defId)?.layout === 'stack') || st.zoneOrder[0];
}

function isTrickPlay(project, st, fromZid, toZid) {
  if (!isTricks(project) || st.status !== 'playing' || !st.hand) return false;
  const from = st.zones[fromZid];
  const to = st.zones[toZid];
  return from?.defId === 'hand' && !!from.owner && to?.defId === automation(project).tricks.zone && !to.owner;
}

function startHand(project, st, first) {
  const T = automation(project).tricks;
  st.dir = 1;
  if (!first) {
    const pack = packZone(project, st);
    for (const uid of Object.keys(st.cards)) {
      if (st.cards[uid].zone !== pack) placeCard(project, st, uid, pack, { faceUp: false });
    }
    st.dealer = nextSeat(project, st, st.dealer);
  }
  st.hand = {
    number: (st.hand?.number || 0) + 1,
    trick: [],
    led: null,
    trump: null,
    trumpCard: null,
    tricksWon: Object.fromEntries(st.players.map((p) => [p.id, 0])),
    tricksPlayed: 0,
    lastDealt: null,
    colour: null, // shedding: colour and value to match
    value: null,
    drew: false,
    drawn: null,
    pendingDraw: 0, // shedding with stacking: cards waiting for the next player
    pendingDrawSize: 0,
  };
  st.lastTrick = null;
  st.announce = null;
  st.catchable = null;
  if (!isSets(project)) log(st, 'system', 'hand', `${isShedding(project) ? 'Round' : 'Hand'} ${st.hand.number}: ${st.players[st.dealer].name} deals.`);
  for (const step of project.setup || []) {
    if (!first && step.op === 'counter') continue; // keep scores between hands
    try {
      runSetupStep(project, st, step);
    } catch (e) {
      log(st, 'system', 'warning', `Setup step "${step.op}" failed: ${e.message}`);
    }
  }
  if (isShedding(project)) {
    startShedRound(project, st);
    return;
  }
  if (isSets(project)) {
    startSets(project, st);
    return;
  }
  if (T.trump === 'fixed' && T.trumpSuit) {
    st.hand.trump = T.trumpSuit;
    log(st, 'system', 'trump', `Trumps: ${T.trumpSuit}.`);
  } else if (T.trump === 'lastDealt' && st.hand.lastDealt) {
    const uid = st.hand.lastDealt;
    st.hand.trump = statOf(project, st, uid, T.suitStat) ?? null;
    st.hand.trumpCard = uid;
    log(st, 'system', 'trump', `Trumps: ${st.hand.trump} - the last card dealt, ${cardName(project, st, uid)}, is turned up (it belongs to ${st.players[st.dealer].name}).`);
  } else {
    log(st, 'system', 'trump', 'No trumps this hand.');
  }
  st.turn.active = T.firstLead === 'dealer' ? st.dealer : nextSeat(project, st, st.dealer);
  st.turn.phase = 0;
  log(st, 'system', 'turn', `${activePlayer(st).name} leads.`);
}

function playToTrick(project, st, pid, uid) {
  const H = st.hand;
  const T = automation(project).tricks;
  if (!H.trick.length) H.led = statOf(project, st, uid, T.suitStat) ?? null;
  H.trick.push({ pid, card: uid });
  st.turn.number++;
  if (H.trick.length < st.players.length) {
    st.turn.active = nextSeat(project, st, player(st, pid).seat);
    return;
  }
  if (st.options?.pauseTricks) {
    const best = trickWinner(project, st, H.trick, H.trump);
    st.pending = { type: 'trick', number: H.tricksPlayed + 1, winner: best.pid, winningCard: best.card };
    log(st, 'system', 'pause', `Trick ${H.tricksPlayed + 1} complete: ${player(st, best.pid).name} wins with ${cardName(project, st, best.card)}. Paused - press Next.`);
    return;
  }
  resolveTrick(project, st);
}

export function trickWinner(project, st, plays, trump) {
  const T = automation(project).tricks;
  const suit = (u) => statOf(project, st, u, T.suitStat);
  const rank = (u) => Number(statOf(project, st, u, T.rankStat)) || 0;
  let best = plays[0];
  for (const play of plays.slice(1)) {
    const bestTrump = !!trump && suit(best.card) === trump;
    const thisTrump = !!trump && suit(play.card) === trump;
    if (thisTrump && !bestTrump) best = play;
    else if (thisTrump === bestTrump && suit(play.card) === suit(best.card) && rank(play.card) > rank(best.card)) best = play;
  }
  return best;
}

function resolveTrick(project, st) {
  const H = st.hand;
  const T = automation(project).tricks;
  const best = trickWinner(project, st, H.trick, H.trump);
  const winner = best.pid;
  H.tricksWon[winner] = (H.tricksWon[winner] || 0) + 1;
  H.tricksPlayed++;
  const dest = resolveZone(st, T.wonZone, winner) || packZone(project, st);
  for (const play of H.trick) placeCard(project, st, play.card, dest, { faceUp: false });
  st.lastTrick = { number: H.tricksPlayed, plays: H.trick, winner, winningCard: best.card, led: H.led };
  const team = teamOf(st, winner);
  log(st, 'system', 'trick', `Trick ${H.tricksPlayed} won by ${player(st, winner).name} with ${cardName(project, st, best.card)}${team ? ` - ${team.name}` : ''} (${H.trick.map((p) => cardName(project, st, p.card)).join(', ')}).`);
  H.trick = [];
  H.led = null;
  fireScoring(project, st, 'trickWon', { winner });
  snapshotTimeline(st);
  if (checkEnd(project, st, 'trickWon')) return;
  const handsEmpty = st.players.every((p) => !(st.zones[`${p.id}.hand`]?.cards.length));
  if (handsEmpty) {
    endHand(project, st);
    return;
  }
  st.turn.active = player(st, winner).seat;
  log(st, 'system', 'turn', `${player(st, winner).name} leads trick ${H.tricksPlayed + 1}.`);
}

function endHand(project, st, ctx = {}) {
  const H = st.hand;
  const comps = competitors(st);
  const membersOf = (c) => teamOf(st, c.rep)?.players || [c.rep];
  let summary;
  if (isShedding(project)) {
    const left = st.players.filter((p) => p.id !== ctx.winner)
      .map((p) => `${p.name} ${st.zones[`${p.id}.hand`]?.cards.length ?? 0}`);
    summary = `Round ${H.number} over - ${player(st, ctx.winner)?.name} went out. Cards left: ${left.join(', ')}.`;
  } else {
    summary = `Hand ${H.number} over - tricks: ${comps.map((c) => `${c.name} ${membersOf(c).reduce((s, m) => s + (H.tricksWon[m] || 0), 0)}`).join(', ')}.`;
  }
  log(st, 'system', 'hand', summary);
  st.handsPlayed++;
  const before = Object.fromEntries(comps.map((c) => [c.id, { ...player(st, c.rep).counters }]));
  const logMark = st.log.length;
  fireScoring(project, st, 'handEnd', ctx);
  const scoreLines = st.log.slice(logMark).filter((e) => e.type === 'score' || e.type === 'note').map((e) => e.text);
  snapshotTimeline(st);
  st.lastHand = {
    number: H.number,
    summary,
    winner: ctx.winner || null,
    scoreLines,
    tricks: isTricks(project) ? Object.fromEntries(comps.map((c) => [c.id, membersOf(c).reduce((s, m) => s + (H.tricksWon[m] || 0), 0)])) : null,
    changes: comps.map((c) => {
      const now = player(st, c.rep).counters;
      return { id: c.id, name: c.name, deltas: Object.fromEntries(Object.keys(now).map((k) => [k, now[k] - (before[c.id][k] ?? 0)])), totals: { ...now } };
    }),
  };
  if (checkEnd(project, st, 'handEnd')) return;
  const again = isShedding(project) ? (automation(project).endWhen || []).length > 0 : automation(project).tricks.redeal;
  if (again) {
    if (st.options?.pauseHands) {
      st.pending = { type: 'hand', number: H.number };
      log(st, 'system', 'pause', `Paused after ${isShedding(project) ? 'round' : 'hand'} ${H.number} - press Deal to continue.`);
      return;
    }
    startHand(project, st, false);
  } else if (isShedding(project)) {
    finishGame(st, [ctx.winner], `${player(st, ctx.winner)?.name} went out`, 'system');
  } else {
    const c = project.counters[0]?.id;
    const best = c ? Math.max(...st.players.map((p) => p.counters[c] ?? 0)) : 0;
    finishGame(st, c ? st.players.filter((p) => (p.counters[c] ?? 0) === best).map((p) => p.id) : [], 'All cards played', 'system');
  }
}

function finishGame(st, winners, reason, by) {
  st.status = 'ended';
  winners = winners.filter((w) => player(st, w));
  st.result = { winners, reason, by, turn: st.turn.number };
  const names = winners.map((w) => player(st, w).name).join(' & ') || 'no winner recorded';
  log(st, by, 'endGame', `Game over: ${names}${reason ? ' - ' + reason : ''}`);
}

// Variables and functions available to scoring/end formulas, from pid's view.
export function formulaScope(project, st, pid, ctx = {}) {
  const p = player(st, pid);
  const H = st.hand;
  const mates = teamOf(st, pid)?.players || [pid];
  const tricksOf = (id) => H?.tricksWon?.[id] ?? 0;
  const zoneCards = (ref) => {
    const zid = resolveZone(st, ref, pid);
    return zid ? st.zones[zid].cards : [];
  };
  const matches = (uid, stat, value) => stat == null || (value === undefined
    ? statOf(project, st, uid, stat) != null
    : String(statOf(project, st, uid, stat)) === String(value));
  const T = automation(project).tricks;
  return {
    ...p.counters,
    tricks: tricksOf(pid),
    teamTricks: mates.reduce((s, m) => s + tricksOf(m), 0),
    handTricks: H?.tricksPlayed ?? 0,
    hand: H?.number ?? 0,
    handsPlayed: st.handsPlayed || 0,
    players: st.players.length,
    seat: p.seat + 1,
    turn: st.turn.number,
    cardsInHand: st.zones[`${pid}.hand`]?.cards.length ?? 0,
    isWinner: ctx.winner === pid ? 1 : 0,
    wentOut: ctx.winner === pid ? 1 : 0,
    handSum: (stat) => zoneCards('hand').reduce((s, u) => s + (Number(statOf(project, st, u, stat)) || 0), 0),
    othersHandSum: (stat) => st.players.filter((o) => o.id !== pid)
      .reduce((s, o) => s + (st.zones[`${o.id}.hand`]?.cards || []).reduce((t, u) => t + (Number(statOf(project, st, u, stat)) || 0), 0), 0),
    othersCardsInHand: st.players.filter((o) => o.id !== pid).reduce((s, o) => s + (st.zones[`${o.id}.hand`]?.cards.length || 0), 0),
    announced: (id) => st.annStats?.[pid]?.[id]?.made || 0,
    missed: (id) => st.annStats?.[pid]?.[id]?.missed || 0,
    caught: (id) => st.annStats?.[pid]?.[id]?.caught || 0,
    catches: (id) => st.annStats?.[pid]?.[id]?.catches || 0,
    zoneCount: (zone, stat, value) => zoneCards(zone).filter((u) => matches(u, stat, value)).length,
    setPoints: (zone) => {
      const zid = resolveZone(st, zone, pid);
      return zid && isSets(project) ? zoneTricks(project, st, zid).total : 0;
    },
    pileLeft: isSets(project) ? (st.zones[setsCfg(project).drawZone]?.cards.length ?? 0) : (st.zones[packZone(project, st)]?.cards.length ?? 0),
    zoneSum: (zone, stat) => zoneCards(zone).reduce((s, u) => s + (Number(statOf(project, st, u, stat)) || 0), 0),
    wonCount: (stat, value) => zoneCards(T.wonZone).filter((u) => matches(u, stat, value)).length,
    wonSum: (stat) => zoneCards(T.wonZone).reduce((s, u) => s + (Number(statOf(project, st, u, stat)) || 0), 0),
  };
}

export const FORMULA_HELP = [
  ['tricks / teamTricks', 'tricks won this hand by the player / their team'],
  ['handTricks', 'tricks played so far this hand'],
  ['hand, handsPlayed', 'current hand number / hands finished'],
  ['cardsInHand, players, seat, turn', 'as named'],
  ['wentOut', '1 for the player who emptied their hand this round (shedding games), else 0'],
  ['handSum("points"), othersHandSum("points")', 'sum of a stat over their own hand / everyone else\'s hands'],
  ['othersCardsInHand', "number of cards in everyone else's hands"],
  ['announced("lastCard"), missed("lastCard")', 'times the player made / missed a required announcement (whole game)'],
  ['caught("lastCard"), catches("lastCard")', 'times the player was caught / caught someone else'],
  ['any counter id (e.g. score)', "that player's counter"],
  ['wonCount("suit","Hearts")', 'cards in their tricks-won zone (optionally matching a stat)'],
  ['wonSum("points")', 'sum of a stat over their tricks-won zone'],
  ['zoneCount("haul"), zoneSum("haul","number")', 'the same for any zone'],
  ['setPoints("day")', 'set-collection games: the score of the sets in one of their zones (before any multiplier)'],
  ['pileLeft', 'cards left in the draw pile'],
  ['max, min, abs, floor, ceil, round', 'functions'],
  ['+ - * / %   < <= > >= == !=   && || !   a ? b : c', 'operators'],
];

function fireScoring(project, st, event, ctx) {
  const A = automation(project);
  if (!A.autoScore) return;
  for (const rule of A.scoring || []) {
    if (rule.event !== event || !rule.counter || !rule.expr) continue;
    let groups;
    if (rule.who === 'winner') groups = ctx.winner ? [[ctx.winner]] : [];
    else if (rule.who === 'winnerTeam') groups = ctx.winner ? [teamOf(st, ctx.winner)?.players || [ctx.winner]] : [];
    else if (rule.who === 'active') groups = [[ctx.actor || activePlayer(st).id]];
    else if (rule.who === 'team') groups = st.teams.length ? st.teams.map((t) => t.players) : st.players.map((p) => [p.id]);
    else groups = st.players.map((p) => [p.id]);
    for (const g of groups) {
      try {
        const vars = formulaScope(project, st, g[0], ctx);
        if (rule.when && !runExpr(rule.when, vars)) continue;
        const amount = Number(runExpr(rule.expr, vars)) || 0;
        if (!amount) continue;
        let after;
        for (const pid of g) {
          const p = player(st, pid);
          if (!(rule.counter in p.counters)) throw new Error(`no counter "${rule.counter}"`);
          p.counters[rule.counter] += amount;
          after = p.counters[rule.counter];
        }
        const label = g.length > 1 ? teamOf(st, g[0])?.name : player(st, g[0]).name;
        const cname = project.counters.find((c) => c.id === rule.counter)?.name || rule.counter;
        log(st, 'system', 'score', `Score: ${label} ${amount > 0 ? '+' : ''}${amount} ${cname} (${rule.label || rule.expr}) - now ${after}.`,
          { data: { players: g, counter: rule.counter, amount } });
      } catch (e) {
        log(st, 'system', 'note', `⚠ Scoring rule "${rule.label || rule.expr}" failed: ${e.message}`);
      }
    }
  }
}

function checkEnd(project, st, at) {
  for (const rule of automation(project).endWhen || []) {
    if (rule.at !== at || !rule.expr || st.status !== 'playing') continue;
    let matching;
    try {
      matching = st.players.filter((p) => runExpr(rule.expr, formulaScope(project, st, p.id)));
    } catch (e) {
      log(st, 'system', 'note', `⚠ End condition "${rule.label || rule.expr}" failed: ${e.message}`);
      continue;
    }
    if (!matching.length) continue;
    let winners = matching.map((p) => p.id);
    if (rule.winner) {
      const best = Math.max(...st.players.map((p) => p.counters[rule.winner] ?? 0));
      winners = st.players.filter((p) => (p.counters[rule.winner] ?? 0) === best).map((p) => p.id);
    }
    finishGame(st, winners, rule.label ? `${rule.label} (${rule.expr})` : rule.expr, 'system');
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ duels
// Everyone builds a hero (a character, a name and `size` powers), then plays
// `battles` battles together. A battle turns up `size` situations; each player
// secretly decides which power meets which. They are revealed one at a time: the
// best score wins `best` points (see duel.js for the scoring). A tie for best goes
// to a vote or, with nobody to vote, to a secret situation (duelShowdown). Whoever
// won the most situations in the battle gets `bonus` more (all of them, if level).
// Nobody has to wait to build or plan: anyone who has not done it yet may
// (duelToDo); the turn stays with the first of them. st.duel holds the state:
//   { battle, stage: 'build' | 'plan' | 'result', names: { pid }, plans: { pid: [uid] }, swapped: { pid }, results }
// and each revealed situation is a result:
//   { sit, entries: [{ pid, card, total, parts }], tied: [pid], winner: pid | 'share' | null, votes: { pid }, showdown, bonus: [pid] }

const DUEL_DEFAULTS = { size: 3, battles: 3, best: 1, bonus: 1, handZone: 'hand', teamZone: 'hero', characterZone: 'character', situationZone: 'situations', arenaZone: 'arena', usedZone: 'used', counter: 'score' };
export const isDuel = (project) => automation(project).style === 'duel';
export const duelCfg = (project) => ({ ...DUEL_DEFAULTS, ...(automation(project).duel || {}) });
export const duelTeam = (project, st, pid) => st.zones[`${pid}.${duelCfg(project).teamZone}`].cards;
export const duelCharacter = (project, st, pid) => st.zones[`${pid}.${duelCfg(project).characterZone}`]?.cards[0] || null;
export const isCharacter = (def) => (def?.tags || []).includes('character');
export const duelSituations = (project, st) => st.zones[duelCfg(project).arenaZone].cards.slice(0, duelCfg(project).size);
// Projects made before the scales went from evil to good (and so on) cannot be judged by these rules.
export const duelReady = (project) => project.cards.some((c) => /^needs /i.test(c.rules || '') && needOf(c)) && zoneDef(project, duelCfg(project).characterZone);

// Whether a player still has to build their hero, or to plan this battle.
export const duelToDo = (project, st, pid) => st.status === 'playing' && !st.pending && !!st.duel
  && (st.duel.stage === 'build' ? !duelTeam(project, st, pid).length : st.duel.stage === 'plan' && !st.duel.plans[pid]);
// Which result is on the table: a Next sent for an older one is ignored (online, two people may press it).
export const duelSeen = (st) => (st.pending ? `${st.duel.battle}.${st.duel.results.length}.${st.duel.results.at(-1).winner ? 1 : 0}` : '');

const defsOf = (project, st, uids) => uids.map((u) => cardDef(project, st, u));

// Everyone, in the order they plan (the first to plan moves round each battle).
function duelOrder(st) {
  const n = st.players.length;
  return st.players.map((_, i) => st.players[(i + st.duel.battle - 1) % n].id);
}

function duelTurnTo(project, st, pid) {
  snapshotTimeline(st);
  st.turn.active = player(st, pid).seat;
  st.turn.number++;
  st.turn.phase = st.duel.stage === 'plan' ? Math.min(1, project.turn.phases.length - 1) : 0;
  startTurn(project, st);
}

function duelTurnUp(project, st) {
  const D = duelCfg(project);
  const u = st.zones[D.situationZone].cards.at(-1);
  if (!u) throw new Error(`${st.zones[D.situationZone].name} has run out of cards`);
  placeCard(project, st, u, D.arenaZone, { faceUp: true });
  return u;
}

function duelNextBattle(project, st) {
  const D = duelCfg(project);
  Object.assign(st.duel, { battle: st.duel.battle + 1, stage: 'plan', plans: {}, results: [] });
  const names = [];
  for (let i = 0; i < D.size; i++) names.push(cardName(project, st, duelTurnUp(project, st)));
  log(st, 'system', 'setup', `Battle ${st.duel.battle}: ${names.join(', ')}.`);
  duelTurnTo(project, st, duelOrder(st)[0]);
}

// Quick bots: an order that does well against whatever the others may send, using only what everyone can see.
export function duelBotOrder(project, st, pid, random = Math.random) {
  const sits = defsOf(project, st, duelSituations(project, st));
  const table = (id) => defsOf(project, st, duelTeam(project, st, id)).map((p) => sits.map((s) => scoreOf(s, [p], cardDef(project, st, duelCharacter(project, st, id))).total));
  const rated = rateOrders(table(pid), st.players.filter((p) => p.id !== pid).map((p) => table(p.id)));
  const top = Math.max(...rated.map((r) => r.value));
  const good = rated.filter((r) => r.value >= top - 0.25);
  return good[Math.floor(random() * good.length)].order.map((i) => duelTeam(project, st, pid)[i]);
}

// Turn over what everyone sent to the next situation.
function duelReveal(project, st) {
  const H = st.duel;
  const i = H.results.length;
  const sit = duelSituations(project, st)[i];
  const entries = st.players.map((p) => ({ pid: p.id, card: H.plans[p.id][i], ...scoreOf(cardDef(project, st, sit), defsOf(project, st, [H.plans[p.id][i]]), cardDef(project, st, duelCharacter(project, st, p.id))) }));
  const res = { sit, entries, tied: placing(entries.map((e) => e.total)).map((k) => entries[k].pid), winner: null };
  H.results.push(res);
  H.stage = 'result';
  log(st, 'system', 'play', `${cardName(project, st, sit)}: ${entries.map((e) => `${player(st, e.pid).name}'s ${cardName(project, st, e.card)} ${signed(e.total)}`).join(', ')}.`);
  if (res.tied.length === 1) duelWin(project, st, res, res.tied[0]);
  else log(st, 'system', 'note', `${res.tied.map((id) => player(st, id).name).join(' and ')} tie for best: ${duelVoters(st, res).length ? 'argue it out, then vote' : 'a secret situation will decide'}.`);
  st.pending = { type: 'duel' };
}
const signed = (n) => (n > 0 ? `+${n}` : String(n));

// People at the table who can vote on a tie: not the tied players, and not AI seats.
export const duelVoters = (st, res) => st.players.filter((p) => p.controller === 'human' && !res.tied.includes(p.id));

// How many situations each player has won in this battle (a shared one counts for each).
export const duelWins = (st) => Object.fromEntries(st.players.map((p) => [p.id, st.duel.results.filter((r) => r.winner === p.id || (r.winner === 'share' && r.tied.includes(p.id))).length]));

// winner: a player id or 'share' (everyone who tied).
function duelWin(project, st, res, winner, how = '') {
  const D = duelCfg(project);
  res.winner = winner;
  const ids = winner === 'share' ? res.tied : [winner];
  for (const id of ids) player(st, id).counters[D.counter] += D.best;
  log(st, 'system', 'score', `Best${how}: ${ids.map((id) => player(st, id).name).join(' and ')} (${signed(D.best)}).`);
  if (st.duel.results.length < D.size || !D.bonus) return;
  const wins = duelWins(st);
  const most = Math.max(...Object.values(wins));
  res.bonus = st.players.filter((p) => wins[p.id] === most).map((p) => p.id);
  for (const id of res.bonus) player(st, id).counters[D.counter] += D.bonus;
  log(st, 'system', 'score', `Most wins in battle ${st.duel.battle}: ${res.bonus.map((id) => player(st, id).name).join(' and ')} (${signed(D.bonus)}).`);
}

// A tie that nobody votes on: turn over a secret situation, which the tied heroes
// face with all their powers at once. Whoever is still tied faces another (but
// leave enough situations for the battles to come).
function duelShowdown(project, st, res) {
  const D = duelCfg(project);
  const keep = D.size * (D.battles - st.duel.battle);
  let left = res.tied;
  res.showdown = [];
  while (st.zones[D.situationZone].cards.length > keep) {
    const sit = duelTurnUp(project, st);
    const entries = left.map((pid) => ({ pid, ...scoreOf(cardDef(project, st, sit), defsOf(project, st, duelTeam(project, st, pid)), cardDef(project, st, duelCharacter(project, st, pid))) }));
    left = placing(entries.map((e) => e.total)).map((k) => entries[k].pid);
    res.showdown.push({ sit, entries, best: left });
    log(st, 'system', 'setup', `Secret situation: ${cardName(project, st, sit)}. All powers together: ${entries.map((e) => `${player(st, e.pid).name} ${signed(e.total)}`).join(', ')}.`);
    if (left.length === 1) return duelWin(project, st, res, left[0], ' in the secret situation');
  }
  duelWin(project, st, res, 'share');
}

// Next: settle a tie nobody voted on (and stop to show it), reveal the next situation, start the next battle or end.
function duelContinue(project, st) {
  const D = duelCfg(project);
  const res = st.duel.results.at(-1);
  if (!res.winner) {
    duelShowdown(project, st, res);
    st.pending = { type: 'duel' };
    return;
  }
  if (st.duel.results.length < D.size) return duelReveal(project, st);
  for (const u of [...st.zones[D.arenaZone].cards]) placeCard(project, st, u, D.usedZone, { faceUp: true });
  if (st.duel.battle < D.battles) return duelNextBattle(project, st);
  snapshotTimeline(st);
  const top = Math.max(...st.players.map((p) => p.counters[D.counter]));
  finishGame(st, st.players.filter((p) => p.counters[D.counter] === top).map((p) => p.id), 'Top of the Superhero Rankings', 'system');
}

const duelHand = (project, st, pid, character) => st.zones[`${pid}.${duelCfg(project).handZone}`].cards.filter((u) => isCharacter(cardDef(project, st, u)) === character);

// Nobody should have to choose between two characters who are good at the same thing:
// change one for a different character from the pile, or from another player.
function duelMixCharacters(project, st) {
  const need = (u) => needOf(cardDef(project, st, u))?.id;
  for (const p of st.players) {
    const mine = duelHand(project, st, p.id, true);
    if (mine.length < 2 || new Set(mine.map(need)).size > 1) continue;
    const other = Object.values(st.zones).flatMap((z) => z.cards.map((u) => ({ u, z }))).find(({ u }) => isCharacter(cardDef(project, st, u)) && need(u) !== need(mine[0]));
    if (!other) continue;
    const from = st.zones[`${p.id}.${duelCfg(project).handZone}`].cards;
    const [i, k] = [from.indexOf(mine[0]), other.z.cards.indexOf(other.u)];
    from[i] = other.u;
    other.z.cards[k] = mine[0];
    // (The cards know where they are too: who may see them depends on it.)
    const [x, y] = [st.cards[mine[0]], st.cards[other.u]];
    [x.zone, y.zone, x.faceUp, y.faceUp] = [y.zone, x.zone, y.faceUp, x.faceUp];
  }
}

// Online each voter has their own screen: when they have all voted the most votes win,
// and a tied vote goes to a secret situation.
function duelBallot(project, st, res, pid, choice) {
  if (res.votes?.[pid] === choice) return;
  const votes = { ...res.votes, [pid]: choice };
  res.votes = votes;
  log(st, pid, 'note', `${player(st, pid).name} votes: ${choice === 'share' ? 'share it' : player(st, choice).name}.`);
  if (duelVoters(st, res).some((p) => !votes[p.id])) return;
  const count = (c) => Object.values(votes).filter((v) => v === c).length;
  const most = Math.max(...Object.values(votes).map(count));
  const top = [...new Set(Object.values(votes))].filter((c) => count(c) === most);
  if (top.length === 1) duelWin(project, st, res, top[0], ', on a vote');
  else duelShowdown(project, st, res);
}

// build { character, cards, name }, swap { give, take }, plan { order } and vote { winner, ballot }
// (ballot: this is one player's own vote, not the table's decision).
// Building and planning end the turn. endTurn (an AI that did not answer) chooses for the player.
function duelApply(project, st, a, actor) {
  const why = checkDuel(project, st, a, actor);
  const D = duelCfg(project);
  const H = st.duel;
  const who = player(st, actor)?.name;
  const team = `${actor}.${D.teamZone}`;
  if (a.type === 'endTurn') {
    if (st.pending || st.status !== 'playing') return;
    if (H.stage === 'build') duelApply(project, st, { type: 'build', character: duelHand(project, st, actor, true)[0], cards: duelHand(project, st, actor, false).slice(0, D.size) }, actor);
    else duelApply(project, st, { type: 'plan', order: shuffled(st, duelTeam(project, st, actor)) }, actor);
    return;
  }
  if (why) throw new Error(why);
  if (a.type === 'vote' && a.ballot) duelBallot(project, st, H.results.at(-1), actor, a.winner);
  else if (a.type === 'vote') duelWin(project, st, H.results.at(-1), a.winner, ', on a vote');
  else if (a.type === 'build') {
    const free = HERO_NAMES.filter((n) => !Object.values(H.names).includes(n));
    H.names[actor] = String(a.name || '').trim().slice(0, 30) || free[Math.floor(rand(st) * free.length)];
    placeCard(project, st, a.character, `${actor}.${D.characterZone}`, { faceUp: true });
    for (const u of duelHand(project, st, actor, true)) placeCard(project, st, u, D.usedZone, { faceUp: true });
    for (const u of a.cards) placeCard(project, st, u, team, { faceUp: true });
    log(st, actor, 'play', `${who} is ${H.names[actor]} (${cardName(project, st, a.character)}): ${a.cards.map((u) => cardName(project, st, u)).join(', ')}.`);
    const next = st.players.find((p) => !duelTeam(project, st, p.id).length);
    if (next) { if (next.id !== activePlayer(st).id) duelTurnTo(project, st, next.id); }
    else duelNextBattle(project, st);
  } else if (a.type === 'swap') {
    placeCard(project, st, a.give, `${actor}.${D.handZone}`, { faceUp: true });
    placeCard(project, st, a.take, team, { faceUp: true });
    H.swapped[actor] = true;
    log(st, actor, 'play', `${who} swaps ${cardName(project, st, a.give)} for ${cardName(project, st, a.take)}.`);
  } else if (a.type === 'plan') {
    H.plans[actor] = [...a.order];
    // (Not what they chose, even in the full log: a rival may be looking at the same screen.)
    log(st, actor, 'play', `${who} has decided which power to use when.`);
    const next = duelOrder(st).find((pid) => !H.plans[pid]);
    if (next) { if (next !== activePlayer(st).id) duelTurnTo(project, st, next); }
    else duelReveal(project, st);
  }
}

function shuffled(st, list) {
  const out = [...list];
  shuffleArray(st, out);
  return out;
}

const usesEach = (a, b) => Array.isArray(a) && a.length === b.length && new Set(a).size === a.length && a.every((u) => b.includes(u));

function checkDuel(project, st, a, actor) {
  const D = duelCfg(project);
  if (['note', 'assess', 'continue', 'endGame', 'phase'].includes(a.type)) return null;
  if (a.type === 'vote') {
    const r = st.pending && st.duel.results.at(-1);
    if (!r || r.winner) return 'There is nothing to vote on.';
    if (!duelVoters(st, r).length) return 'There is nobody to vote: turn over the secret situation.';
    if (a.ballot && !duelVoters(st, r).some((p) => p.id === actor)) return 'The players who tied cannot vote.';
    return a.winner === 'share' || r.tied.includes(a.winner) ? null : 'Vote for one of the players who tied.';
  }
  if (st.pending) return 'Look at the result first, then press Next.';
  if (!duelToDo(project, st, actor)) return 'You are ready: wait for the others.';
  const hand = duelHand(project, st, actor, false);
  const team = duelTeam(project, st, actor);
  if (st.duel.stage === 'build') {
    if (a.type !== 'build') return `Choose a character and ${D.size} powers for your hero first.`;
    if (!duelHand(project, st, actor, true).includes(a.character)) return 'Choose one of your characters.';
    return Array.isArray(a.cards) && a.cards.length === D.size && new Set(a.cards).size === D.size && a.cards.every((u) => hand.includes(u))
      ? null : `Choose ${D.size} different powers from your hand.`;
  }
  if (a.type === 'swap') {
    if (st.duel.swapped[actor]) return 'You have already swapped a power in this game.';
    return team.includes(a.give) && hand.includes(a.take) ? null : 'Swap one power in your hero with one in your hand.';
  }
  if (a.type !== 'plan') return 'Decide which power meets which situation.';
  return usesEach(a.order, team) ? null : 'Use each power in your hero once.';
}

// ------------------------------------------------------------------ shedding (match & discard)
// Play a card matching the current colour or value of the top discard (or a
// wild). Otherwise draw one; the drawn card may be played straight away
// (playDrawn) or the turn passes. Effects come from a card stat (default
// "effect"), as space-separated words: skip, reverse, wild, draw:N.

const SHED_DEFAULTS = { drawZone: 'deck', discardZone: 'discard', colourStat: 'colour', valueStat: 'value', effectStat: 'effect', wildColour: 'Wild', playDrawn: true, stackDraws: 'off' };
const stacking = (project) => ['same', 'any'].includes(shedCfg(project).stackDraws);
const shedCfg = (project) => ({ ...SHED_DEFAULTS, ...(automation(project).shedding || {}) });

export function cardEffects(project, st, uid) {
  const S = shedCfg(project);
  const fx = { skip: false, reverse: false, wild: false, draw: 0 };
  const raw = String(statOf(project, st, uid, S.effectStat) ?? '').toLowerCase();
  for (const tok of raw.split(/[\s,]+/).filter(Boolean)) {
    if (tok === 'skip') fx.skip = true;
    else if (tok === 'reverse') fx.reverse = true;
    else if (tok === 'wild') fx.wild = true;
    else {
      const m = tok.match(/^(?:draw|\+):?(\d+)$/);
      if (m) fx.draw = Number(m[1]);
    }
  }
  if (S.wildColour && String(statOf(project, st, uid, S.colourStat)) === S.wildColour) fx.wild = true;
  return fx;
}

// Colours a wild card can name: every colour on a non-wild card.
export function shedColours(project) {
  const S = shedCfg(project);
  const out = [];
  for (const c of project.cards) {
    const v = c.stats?.[S.colourStat];
    if (v != null && String(v) !== S.wildColour && !out.includes(String(v))) out.push(String(v));
  }
  return out;
}

export function shedTop(project, st) {
  const z = st.zones[shedCfg(project).discardZone];
  return z?.cards[z.cards.length - 1] || null;
}

function canPlayOn(project, st, uid) {
  const S = shedCfg(project);
  const H = st.hand;
  if (cardEffects(project, st, uid).wild) return true;
  return String(statOf(project, st, uid, S.colourStat)) === H.colour
    || (H.value != null && String(statOf(project, st, uid, S.valueStat)) === H.value);
}

function isShedPlay(project, st, fromZid, toZid) {
  if (!isShedding(project) || st.status !== 'playing' || !st.hand) return false;
  const from = st.zones[fromZid];
  const to = st.zones[toZid];
  return from?.defId === 'hand' && !!from.owner && to?.id === shedCfg(project).discardZone;
}

function shedReshuffle(project, st) {
  const S = shedCfg(project);
  const discard = st.zones[S.discardZone];
  const deck = st.zones[S.drawZone];
  if (!discard || discard.cards.length < 2) return;
  const keep = discard.cards[discard.cards.length - 1];
  for (const u of discard.cards.slice(0, -1)) placeCard(project, st, u, deck.id, { faceUp: false });
  discard.cards = [keep];
  shuffleArray(st, deck.cards);
  log(st, 'system', 'shuffle', `The ${discard.name} (except its top card) is shuffled to make a new ${deck.name}.`);
}

function drawCards(project, st, pid, n) {
  const S = shedCfg(project);
  const deck = st.zones[S.drawZone];
  const got = [];
  for (let k = 0; k < n; k++) {
    if (!deck.cards.length) shedReshuffle(project, st);
    const top = deck.cards[deck.cards.length - 1];
    if (!top) break;
    placeCard(project, st, top, `${pid}.hand`);
    got.push(top);
  }
  return got;
}

function startShedRound(project, st) {
  const S = shedCfg(project);
  const deck = st.zones[S.drawZone];
  const discard = st.zones[S.discardZone];
  if (!deck || !discard) {
    log(st, 'system', 'note', `⚠ Shedding needs zones "${S.drawZone}" and "${S.discardZone}".`);
    return;
  }
  if (!discard.cards.length && deck.cards.length) placeCard(project, st, deck.cards[deck.cards.length - 1], discard.id, { faceUp: true });
  // The starting card must be a plain card: action and wild cards go back under the pile.
  for (let i = 0; i < deck.cards.length + 1; i++) {
    const top = shedTop(project, st);
    const fx = top && cardEffects(project, st, top);
    if (!top || !(fx.wild || fx.skip || fx.reverse || fx.draw) || !deck.cards.length) break;
    placeCard(project, st, top, deck.id, { faceUp: false, position: 'bottom' });
    placeCard(project, st, deck.cards[deck.cards.length - 1], discard.id, { faceUp: true });
  }
  const top = shedTop(project, st);
  st.hand.colour = top ? String(statOf(project, st, top, S.colourStat)) : null;
  st.hand.value = top ? String(statOf(project, st, top, S.valueStat)) : null;
  st.turn.active = nextSeat(project, st, st.dealer);
  st.turn.phase = 0;
  log(st, 'system', 'turn', `Starting card: ${top ? cardName(project, st, top) : 'none'}. ${activePlayer(st).name} plays first.`);
}

function shedAdvance(project, st, pid, skip) {
  st.hand.drew = false;
  st.hand.drawn = null;
  if (st.announce?.pid === pid) st.announce = null;
  st.turn.active = nextSeat(project, st, player(st, pid).seat, 1 + skip);
  st.turn.number++;
}

function favouriteColour(project, st, pid) {
  const S = shedCfg(project);
  const counts = {};
  for (const u of st.zones[`${pid}.hand`]?.cards || []) {
    const c = String(statOf(project, st, u, S.colourStat));
    if (c !== S.wildColour) counts[c] = (counts[c] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || shedColours(project)[0] || null;
}

function playShed(project, st, pid, uid, choose) {
  const S = shedCfg(project);
  const H = st.hand;
  const fx = cardEffects(project, st, uid);
  const who = player(st, pid).name;
  H.value = String(statOf(project, st, uid, S.valueStat));
  if (fx.wild) {
    const colours = shedColours(project);
    H.colour = colours.includes(choose) ? choose : favouriteColour(project, st, pid);
  } else {
    H.colour = String(statOf(project, st, uid, S.colourStat));
  }
  log(st, pid, 'play', `${who} played ${cardName(project, st, uid)}${fx.wild ? ` and chose ${H.colour}` : ''}.`, { data: { card: uid, choose: fx.wild ? H.colour : undefined } });
  let skip = 0;
  if (fx.reverse) {
    st.dir = -(st.dir || 1);
    log(st, 'system', 'effect', `Direction of play reversed.`);
    if (st.players.length === 2) skip = 1;
  }
  const victim = st.players[nextSeat(project, st, player(st, pid).seat)];
  const out = !st.zones[`${pid}.hand`].cards.length;
  if (fx.draw && stacking(project)) {
    H.pendingDraw = (H.pendingDraw || 0) + fx.draw;
    H.pendingDrawSize = fx.draw;
    if (out) {
      // Going out ends the round: the waiting cards are drawn now.
      const got = drawCards(project, st, victim.id, H.pendingDraw);
      log(st, 'system', 'effect', `${victim.name} draws ${got.length}.`);
      H.pendingDraw = 0;
    } else {
      log(st, 'system', 'effect', `${victim.name} must stack a draw card or take ${H.pendingDraw} card(s).`);
    }
  } else if (fx.draw) {
    const got = drawCards(project, st, victim.id, fx.draw);
    log(st, 'system', 'effect', `${victim.name} draws ${got.length} and misses a turn: ${got.map((u) => cardName(project, st, u)).join(', ')}.`,
      { publicText: `${victim.name} draws ${got.length} and misses a turn.` });
    skip = 1;
  } else if (fx.skip) {
    log(st, 'system', 'effect', `${victim.name} misses a turn.`);
    skip = 1;
  }
  if (!st.zones[`${pid}.hand`].cards.length) {
    st.turn.number++;
    endHand(project, st, { winner: pid });
    return;
  }
  if (st.zones[`${pid}.hand`].cards.length === 1) log(st, 'system', 'effect', `${who} has one card left!`);
  shedAdvance(project, st, pid, skip);
}

function shedDraw(project, st, pid) {
  const S = shedCfg(project);
  const H = st.hand;
  const who = player(st, pid).name;
  if (H.pendingDraw > 0) {
    const n = H.pendingDraw;
    H.pendingDraw = 0;
    H.pendingDrawSize = 0;
    const got = drawCards(project, st, pid, n);
    log(st, pid, 'draw', `${who} takes ${got.length} card(s) and misses the turn: ${got.map((u) => cardName(project, st, u)).join(', ')}.`,
      { publicText: `${who} takes ${got.length} card(s) and misses the turn.` });
    shedAdvance(project, st, pid, 0);
    return;
  }
  const got = drawCards(project, st, pid, 1);
  H.drew = true;
  H.drawn = got[0] || null;
  if (!got.length) {
    log(st, pid, 'draw', `${who} cannot draw - no cards left. The turn passes.`);
    shedAdvance(project, st, pid, 0);
    return;
  }
  const playable = S.playDrawn && canPlayOn(project, st, got[0]);
  log(st, pid, 'draw', `${who} drew ${cardName(project, st, got[0])}${playable ? ' - it can be played' : ''}.`, { publicText: `${who} drew a card.` });
  if (!playable) {
    log(st, 'system', 'turn', `${who} cannot play the drawn card; the turn passes.`, { publicText: `${who} could not play; the turn passes.` });
    shedAdvance(project, st, pid, 0);
  }
}

function shedLegal(project, st, pid, out) {
  const S = shedCfg(project);
  const H = st.hand;
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  out.target = S.discardZone;
  out.colours = shedColours(project);
  const need = `${H.colour}${H.value != null ? ` or a ${H.value}` : ''}`;
  if (H.pendingDraw > 0) {
    const any = shedCfg(project).stackDraws === 'any';
    for (const u of hand) {
      const d = cardEffects(project, st, u).draw;
      const ok = d > 0 && (any || d === H.pendingDrawSize);
      out.cards[u] = ok ? '' : `${H.pendingDraw} card(s) are waiting for you: stack ${any ? 'a draw card' : `another draw-${H.pendingDrawSize} card`} or take them.`;
      if (ok) out.legal.push(u);
    }
    out.canDraw = true;
    out.takeCount = H.pendingDraw;
    out.summary = out.legal.length
      ? `Stack a draw card to pass the penalty on, or take ${H.pendingDraw} card(s) and miss your turn.`
      : `Take ${H.pendingDraw} card(s) - you have no draw card to stack.`;
    return out;
  }
  if (H.drew) {
    for (const u of hand) {
      const ok = u === H.drawn && canPlayOn(project, st, u);
      out.cards[u] = ok ? '' : u === H.drawn ? `It does not match ${need}.` : 'After drawing you may only play the card you drew - or pass.';
      if (ok) out.legal.push(u);
    }
    out.canPass = true;
    out.summary = out.legal.length ? `You drew ${cardName(project, st, H.drawn)}: play it, or pass to keep it.` : 'Pass.';
    return out;
  }
  for (const u of hand) {
    const ok = canPlayOn(project, st, u);
    out.cards[u] = ok ? '' : `It must match ${need}, or be a wild card.`;
    if (ok) out.legal.push(u);
  }
  out.canDraw = true;
  out.summary = out.legal.length ? `Play a ${need} card (or a wild), or draw a card.` : `No card matches ${need}: draw a card.`;
  return out;
}

// ------------------------------------------------------------------ set collection
// Players take a few actions per turn (draw, swap with a face-up market card,
// play a card to one of their own scoring zones, or use a card to complete a
// trick in another player's zone and take that trick). Each scoring zone is
// worth the best split of its cards into combos (see sets.js) times the
// zone's multiplier. Secret zones (face down) are only added to the score
// when the game ends.
// Stacking: in stackable zones (default: the zone others can complete
// tricks in) a player may stack cards that form a trick. A stack always
// scores as that trick and is safe; only unstacked cards can be used by
// other players. Stacks live in st.stacks[zoneId] as lists of card ids.

const SETS_DEFAULTS = {
  drawZone: 'deck', marketZone: 'market', discardZone: 'discard', actions: 2, handLimit: 6, valueStat: 'value',
  zones: [{ zone: 'day', multiplier: 2, secret: false }, { zone: 'night', multiplier: 1, secret: true }],
  giveZone: 'day', captureZone: 'night', giveNeedsTrick: true, counter: 'score', combos: [], endWhenEmpty: 'round',
  stackZones: null, // zone ids where tricks are protected; null = the give zone
  // In those zones: 'auto' = cards are grouped into tricks automatically, leaving
  // as few lone cards as possible (the least valuable ones if there is a choice),
  // and every trick is safe; 'lock' = a trick is fixed (and safe) as soon as it
  // forms, so its cards cannot be regrouped later; 'manual' = players stack
  // tricks themselves.
  arrange: 'manual',
  // Most cards a player may play to their own zone of each type per turn,
  // e.g. { day: 1 } (steals and swaps do not count). {} = no limit.
  zoneLimits: {},
  // A combo may also say moveTo: '<zone id>': when it forms in a stacking zone
  // its cards move to the owner's zone of that type (e.g. Night roles' sets
  // "go to sleep": they move to the Night sets).
  // The village vote at the end of each round: 'off', or 'night' = the player
  // with the most points in the give zone (Day) moves their most valuable set
  // there to their capture zone (Night), where it scores less and is out of play.
  vote: 'off',
  // Most sets a player may keep in a zone type at the end of their turn, e.g.
  // { day: 3 }: with more, they move whole sets of their choice to their
  // capture zone (Night) until they are within the limit.
  setLimits: {},
  // true: every card scores its value wherever it lies in a scoring zone (in a
  // set or not); a set then scores its combo's points as a bonus on top.
  cardsScore: false,
  // Zone types a face-up (market) card may go straight into: swapTo = in
  // exchange for a card from your hand (one action), takeTo = without a swap,
  // the gap refilled from the draw pile (one action).
  swapTo: [],
  takeTo: [], // may include 'hand': take a face-up card into your hand
  draw: true, // false: no drawing blind from the draw pile (it only refills the face-up cards)
  // Discards over the hand limit: 'off' = onto the discard pile; otherwise face
  // up on top of one of the face-up cards, covering it. Taking a covered card:
  // 'reveal' = the card under it is face up again (no refill from the deck);
  // 'all' = you take the cards under it too (the gap is refilled), each into
  // your hand or a zone of takeTo (action field under: { uid: zone }; by
  // default where the top card goes).
  // The cards under a face-up card are kept in st.hand.piles[top card] (bottom
  // first) and lie in the discard zone meanwhile.
  marketDiscard: 'off',
  // Where cards put into another player's give zone may come from: 'hand',
  // and/or the give zone itself (your own lone cards there).
  giveFrom: ['hand'],
  swap: true, // false: no swapping a hand card for a face-up card
  // Player powers (e.g. Weirdwolves spirits): { mode: 'off' | 'random',
  // list: [{ id, name, card, text, values, combos, bonus, deck, start }],
  // fixed: { p1: '<power id>' } }. With 'random' every player gets a different
  // power (fixed ones as given). A power changes the sets for that player only
  // (values, combos, bonus: see compileSets in sets.js); deck: { cardId: n }
  // extra cards shuffled into the draw pile while it is in play; start:
  // [cardId] cards that player starts with, on top of the deal (from the draw
  // pile, or new extra cards with startExtra: true);
  // reserve: true - that player sees the top card of the draw pile and may
  // take it as if it were one more face-up card ('once': once a turn); actions: n - that player's
  // actions per turn. In combos, { off: true } means that player cannot make that set.
  powers: null,
  // Cards left out of the deck for a number of players: { 3: { witch: 1 } }.
  removeFor: null,
};
export const setsCfg = (project) => ({ ...SETS_DEFAULTS, ...(automation(project).sets || {}) });
const scoreZones = (project) => (setsCfg(project).zones || []).filter((z) => zoneDef(project, z.zone));
const mult = (z) => Number(z?.multiplier) || 1;

// The power (e.g. Weirdwolves spirit) player pid has in this game, or null.
export function playerPower(project, st, pid) {
  const id = st?.powers?.[pid];
  const list = setsCfg(project).powers?.list;
  return id && Array.isArray(list) ? list.find((x) => x.id === id) || null : null;
}

// A spirit drawn as a card: its own card art when it has some (image, thumb),
// in the colour of its game card (pw.card); else that game card itself.
export function spiritDef(project, pw) {
  if (!pw) return null;
  const base = project.cards.find((c) => c.id === pw.card) || null;
  if (!pw.image) return base;
  return {
    ...(base || {}), id: `spirit-${pw.id}`, name: pw.name, icon: '', description: '', rules: pw.text || '', stats: {},
    image: pw.image, imageMode: 'card', thumb: pw.thumb || '', thumbSmall: pw.thumbSmall || pw.thumb || '',
  };
}

// A power with walls (the Shield Spirit): nothing can be taken from that
// player's give zone (Day sets), and no one can put cards into it; no raider
// (the Piper, the Robber) can take from any of their zones.
const hasWalls = (project, st, pid) => !!pid && !!playerPower(project, st, pid)?.walls;
// The lone cards in a give zone that other players can use: none behind walls.
const openLone = (project, st, zid, lone) => (hasWalls(project, st, st.zones[zid]?.owner) ? [] : lone);
// Raiders (the Piper, the Robber): a card played into another player's zone
// that takes cards from it. automation.sets.raids { defId: {
//   take: 'set' (a whole set of at least `min` cards) or 'lone' (one lone card),
//   zones: the other player's zones it can be played into. In a hidden zone
//     (Night) the set or card is picked at random; if there is none, the card
//     comes back to its player's hand (the action is still used). A wall
//     (the Shield Spirit) keeps it out of all of that player's zones.
//   ward: a card type the victim may give up instead (from their hand or any of
//     their zones). A person is asked when the game's options say so
//     (options.askWards: st.hand.ward waits for their { type: 'ward', give });
//     otherwise it is decided for them: whichever costs them less, counting
//     what the raider's player gains. The raider and what it takes (or the
//     ward card) go to the raider's player's capture zone (Night).
//   alone: the raider stays a lone card there afterwards, in no set (st.spent),
//     so a Robber can take it - the Piper.
//   makes: the set id the raider makes with what it takes (a made-only combo,
//     kept in st.made), e.g. the Robber's Robbery. } }
const raidOf = (project, st, u) => setsCfg(project).raids?.[st.cards[u]?.defId] || null;
// Cards that stay alone in the zone they are in (st.spent: [[card, zone]], a
// Piper after his raid): in no set there, but lone cards others can take.
const spentIn = (st, zid) => new Set((st.spent || []).filter(([u, z]) => z === zid && st.cards[u]?.zone === zid).map(([u]) => u));

// The sets (or lone cards) a raider could take from zone zid.
function raidTargets(project, st, R, zid) {
  const r = zoneTricks(project, st, zid);
  if (R.take === 'set') return r.tricks.filter((t) => t.cards.length >= (Number(R.min) || 1)).map((t) => ({ cards: t.cards.slice(), label: t.label, points: t.points }));
  return r.loose.map((u) => ({ cards: [u] }));
}

// Can pid play raider card u into zone zid? -> '' or why not. In a hidden zone
// only what everyone can see counts (how many cards are there).
function raidProblem(project, st, pid, u, zid) {
  const R = raidOf(project, st, u);
  const z = st.zones[zid];
  if (!R || !z?.owner || z.owner === pid || !(R.zones || []).includes(z.defId)) return 'no';
  const S = setsCfg(project);
  const name = cardName(project, st, u);
  const zname = zoneDef(project, z.defId)?.name || z.name;
  const victim = player(st, z.owner).name;
  if (hasWalls(project, st, z.owner)) return `${victim}'s ${zname} are protected by the Shield Spirit.`;
  const need = R.take === 'set' ? Number(R.min) || 1 : 1;
  if (z.cards.length < need) return `${victim}'s ${zname} hold fewer than ${need} card${need === 1 ? '' : 's'}: there is nothing for ${name} to take.`;
  if (isPublicZone(project, st, zid) && !raidTargets(project, st, R, zid).length) return R.take === 'set' ? `${victim} has no set of ${need} or more cards in their ${zname}.` : `${victim} has no lone card in their ${zname}.`;
  return '';
}

// Move what a raid takes: the raider and `cards` to pid's capture zone, and
// record a made set (or that the raider stays alone there).
function raidMove(project, st, pid, raider, cards, R) {
  const S = setsCfg(project);
  const dest = st.zones[`${pid}.${S.captureZone}`] ? `${pid}.${S.captureZone}` : `${pid}.hand`;
  for (const u of [raider, ...cards]) placeCard(project, st, u, dest);
  if (R.makes) {
    st.made ||= {};
    (st.made[dest] ||= []).push([raider, ...cards]);
  }
  if (R.alone) st.spent = [...(st.spent || []).filter(([u]) => u !== raider), [raider, dest]];
  return dest;
}

// The cards the victim could give up instead (R.ward), from their hand and sets.
function wardCards(project, st, victim, R) {
  if (!R.ward) return [];
  const zids = [`${victim}.hand`, ...scoreZones(project).map((z) => `${victim}.${z.zone}`)].filter((z) => st.zones[z]);
  return zids.flatMap((z) => st.zones[z].cards).filter((u) => st.cards[u].defId === R.ward);
}
// Is the victim asked whether to give one up? (A person, when the game says so;
// never in a bot's look ahead.)
const askWard = (st, victim) => !!st.options?.askWards && !st.noAsk && player(st, victim)?.controller === 'human';
const defName = (project, d) => project.cards.find((c) => c.id === d)?.name || d;

// The victim's ward card to give up instead of `pick`, or null: the one that
// costs them least, if that is no more than losing `pick` (each loss counts
// the points they lose, what the raider's player gains, and a little for cards
// in no set that might still make one).
function wardChoice(project, st, pid, victim, raider, pick, R) {
  const wards = wardCards(project, st, victim, R);
  if (!wards.length) return null;
  const S = setsCfg(project);
  const zids = [`${victim}.hand`, ...scoreZones(project).map((z) => `${victim}.${z.zone}`)].filter((z) => st.zones[z]);
  const VC = setsC(project, st, `${victim}.${S.captureZone}`);
  const before = { v: setsBreakdown(project, st, victim).total, p: setsBreakdown(project, st, pid).total };
  const cost = (cards) => {
    const s = clone({ ...st, log: [], timeline: [] });
    const loose = new Set(zids.flatMap((z) => (st.zones[z].defId === 'hand' ? st.zones[z].cards : zoneTricks(project, st, z).loose)));
    raidMove(project, s, pid, raider, cards, R);
    const spare = cards.filter((u) => loose.has(u)).reduce((a, u) => a + 0.3 * VC.worth(st.cards[u].defId), 0);
    return before.v - setsBreakdown(project, s, victim).total + setsBreakdown(project, s, pid).total - before.p + spare;
  };
  const keep = cost(pick.cards);
  let best = null;
  for (const w of wards) {
    const c = cost([w]);
    if (c <= keep && (!best || c < best.c)) best = { c, u: w };
  }
  return best?.u || null;
}

// Play raider card a.card into another player's zone a.to (a.target: which of
// their sets, in a zone everyone can see; else the one worth most to pid).
function raidApply(project, st, a, actor) {
  const R = raidOf(project, st, a.card);
  const problem = raidProblem(project, st, actor, a.card, a.to);
  if (problem) throw new Error(problem === 'no' ? 'That card cannot go there.' : problem);
  const z = st.zones[a.to];
  const victim = z.owner;
  const hidden = !isPublicZone(project, st, a.to);
  const targets = raidTargets(project, st, R, a.to);
  const C = thiefC(project, st, actor);
  let pick = null;
  if (hidden) pick = targets.length ? targets[Math.floor(rand(st) * targets.length)] : null;
  else if (a.target?.length) {
    pick = targets.find((t) => sameCards(t.cards, a.target));
    if (!pick) throw new Error(`Choose one of ${player(st, victim).name}'s sets of ${Number(R.min) || 1} or more cards.`);
  } else {
    const worth = (t) => (matchGroup(C, t.cards.map((u) => st.cards[u].defId))?.points || 0);
    pick = targets.slice().sort((x, y) => worth(y) - worth(x))[0];
  }
  const p = { who: player(st, actor).name, card: cardName(project, st, a.card), victim: player(st, victim).name, zone: zoneDef(project, z.defId)?.name || z.name };
  if (!pick) {
    log(st, actor, 'raid', logMsg("{who} played {card|a} into {victim}'s {zone}, but found nothing to take: it goes back to their hand.", p), { data: { card: a.card, to: a.to, victim, cards: [] } });
    setsUsed(project, st, actor);
    return;
  }
  // A person may choose: the raid waits for their { type: 'ward' }.
  const wards = wardCards(project, st, victim, R);
  if (wards.length && askWard(st, victim)) {
    st.hand.ward = { raider: actor, victim, card: a.card, raid: st.cards[a.card].defId, to: a.to, pick: pick.cards.slice(), wards };
    log(st, actor, 'raid', logMsg("{who} played {card|a} into {victim}'s {zone}: {victim} may give up {ward|a} instead.", { ...p, ward: defName(project, R.ward) }), { data: { card: a.card, to: a.to, victim, cards: [], asking: true } });
    return;
  }
  finishRaid(project, st, actor, a.card, a.to, pick, wardChoice(project, st, actor, victim, a.card, pick, R));
}

// The victim's answer to st.hand.ward: give (one of their ward cards) or null.
function wardResolve(project, st, a, actor) {
  const W = st.hand?.ward;
  if (!W) throw new Error('There is nothing to decide.');
  if (actor !== W.victim) throw new Error(`It is for ${player(st, W.victim).name} to decide.`);
  const give = a.give || null;
  if (give && !W.wards.includes(give)) throw new Error(`Choose one of your ${defName(project, raidOf(project, st, W.card)?.ward)} cards, or none.`);
  st.hand.ward = null;
  const R = raidOf(project, st, W.card);
  const pick = raidTargets(project, st, R, W.to).find((t) => sameCards(t.cards, W.pick)) || { cards: W.pick };
  finishRaid(project, st, W.raider, W.card, W.to, pick, give);
}

// The raid happens: the raider takes `pick`, or the ward card given up instead.
function finishRaid(project, st, actor, card, to, pick, ward) {
  const R = raidOf(project, st, card);
  const S = setsCfg(project);
  const z = st.zones[to];
  const victim = z.owner;
  const hidden = !isPublicZone(project, st, to);
  const p = { who: player(st, actor).name, card: cardName(project, st, card), victim: player(st, victim).name, zone: zoneDef(project, z.defId)?.name || z.name };
  const capZ = `${actor}.${S.captureZone}`;
  const before = st.zones[capZ] ? zoneTricks(project, st, capZ).total : 0;
  const taken = ward ? [ward] : pick.cards;
  const names = taken.map((u) => cardName(project, st, u));
  raidMove(project, st, actor, card, taken, R);
  const sz = scoreZoneOf(project, st, capZ);
  const gain = sz ? (zoneTricks(project, st, capZ).total - before) * mult(sz) : 0;
  const set = pick.label || '';
  const night = zoneDef(project, S.captureZone)?.name || 'Night';
  const msg = ward
    ? (gain > 0
      ? logMsg("{who} played {card|a} into {victim}'s {zone}. {victim} gave up {ward|a} instead: +{gain}!", { ...p, ward: names[0], gain })
      : logMsg("{who} played {card|a} into {victim}'s {zone}. {victim} gave up {ward|a} instead: it goes to {who}'s {night}, with {card}.", { ...p, ward: names[0], night }))
    : R.take === 'set'
      ? (hidden ? logMsg("{who} played {card|a} into {victim}'s {zone} and led away one of their sets: +{gain}!", { ...p, gain }) : logMsg("{who} played {card|a} into {victim}'s {zone} and led away their {set} ({cards}): +{gain}!", { ...p, set, cards: names, gain }))
      : logMsg("{who} played {card|a} into {victim}'s {zone} and took a card: +{gain}!", { ...p, gain });
  log(st, actor, 'steal', msg, { data: { card, to, victim, cards: taken, combo: ward ? '' : set, gain, raid: st.cards[card].defId, ward: !!ward } });
  setsUsed(project, st, actor);
}

// While a raid waits for its victim's answer: what each player may do.
function wardLegal(project, st, pid, out) {
  const W = st.hand.ward;
  const R = raidOf(project, st, W.card) || setsCfg(project).raids?.[W.raid] || {};
  const p = { victim: player(st, W.victim).name, ward: defName(project, R.ward), who: player(st, W.raider).name, card: defName(project, W.raid) };
  out.options = [];
  out.cardsMsg = {};
  out.ward = W;
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  if (pid !== W.victim) {
    const m = logMsg('Waiting for {victim} to decide whether to give up {ward|a}.', p);
    for (const u of hand) { out.cards[u] = english(m); out.cardsMsg[u] = m; }
    out.summary = english(m);
    out.summaryMsg = m;
    return out;
  }
  const m = logMsg('{who} played {card|a} into your sets. Give up {ward|a} instead?', p);
  for (const u of hand) { out.cards[u] = english(m); out.cardsMsg[u] = m; }
  out.summary = english(m);
  out.summaryMsg = m;
  for (const u of W.wards) {
    const z = st.zones[st.cards[u].zone];
    const m = z.defId === 'hand' ? logMsg('Give up {ward|a} from your hand instead', { ward: cardName(project, st, u) }) : logMsg('Give up {ward|a} from your {zone} instead', { ward: cardName(project, st, u), zone: zoneDef(project, z.defId)?.name || z.name });
    out.options.push(labelled({ kind: 'ward', card: u, action: { type: 'ward', give: u } }, m));
  }
  out.options.push(labelled({ kind: 'ward', action: { type: 'ward', give: null } }, logMsg('Let {who} take it', p)));
  return out;
}

// Cards that cost points when they end in no set (the Tanner): automation.sets.penalty { defId: points }.
const penaltyOf = (project, d) => Number(setsCfg(project).penalty?.[d]) || 0;

// Actions per turn for pid: the game's, unless their power gives another number.
function actionsOf(project, st, pid) {
  const n = Number(playerPower(project, st, pid)?.actions);
  return n > 0 ? n : setsCfg(project).actions;
}

// The top card of the draw pile, if pid's power lets them see and take it.
function reserveOf(project, st, pid) {
  if (!playerPower(project, st, pid)?.reserve) return null;
  const deck = st.zones[setsCfg(project).drawZone]?.cards;
  return deck?.length ? deck[deck.length - 1] : null;
}
// The top card if pid may take it now: reserve: 'once' allows it once a turn.
function reserveTake(project, st, pid) {
  if (playerPower(project, st, pid)?.reserve === 'once' && st.hand?.reserveTurn === st.turn.number) return null;
  return reserveOf(project, st, pid);
}

// The compiled set rules for a zone (or, given a player id, for that player):
// the game's sets, changed by the zone owner's power if they have one.
function setsC(project, st, where) {
  const S = setsCfg(project);
  if (!st?.powers || !where) return compileSets(project, S);
  const z = st.zones[where];
  const pid = z ? z.owner : String(where).split('.')[0];
  const pw = pid && playerPower(project, st, pid);
  if (!pw) return compileSets(project, S);
  const sz = z ? scoreZones(project).find((x) => x.zone === z.defId) : null;
  return compileSets(project, S, { power: pw, multiplier: mult(sz) });
}
export const setsCompiled = setsC;
// The rules a player uses to complete a set in another player's zone and take
// it: their own, as scored in their capture zone.
const thiefC = (project, st, pid) => setsC(project, st, `${pid}.${setsCfg(project).captureZone}`);

function scoreZoneOf(project, st, zid) {
  const z = st.zones[zid];
  return z?.owner ? scoreZones(project).find((s) => s.zone === z.defId) : null;
}

const stackZones = (project) => {
  const S = setsCfg(project);
  return Array.isArray(S.stackZones) ? S.stackZones : S.giveZone ? [S.giveZone] : [];
};
export const canStack = (project, st, zid) => !!st.zones[zid]?.owner && stackZones(project).includes(st.zones[zid].defId);
const autoArranged = (project, st, zid) => setsCfg(project).arrange === 'auto' && canStack(project, st, zid);
const locking = (project, st, zid) => setsCfg(project).arrange === 'lock' && canStack(project, st, zid);
const zoneLimit = (project, st, zid) => {
  const n = Number(setsCfg(project).zoneLimits?.[st.zones[zid]?.defId]);
  return n > 0 ? n : 0;
};
const zonePlays = (st, zid) => st.hand.zonePlays?.[zid] || 0;
// cardsScore: what the cards themselves are worth - wild cards are worth the
// best other card in their set, and nothing on their own.
function cardsBase(project, st, uids, tricks, zid) {
  if (!setsCfg(project).cardsScore) return 0;
  const C = setsC(project, st, zid);
  const inSet = new Map();
  for (const t of tricks) {
    const ids = t.cards.map((u) => st.cards[u].defId);
    for (const u of t.cards) if (C.wild.has(st.cards[u].defId)) inSet.set(u, C.wildWorth(st.cards[u].defId, ids));
  }
  return uids.reduce((a, u) => a + (C.wild.has(st.cards[u].defId) ? inSet.get(u) || 0 : C.values[st.cards[u].defId] || 0), 0);
}

// The first of pid's zones that holds more sets than its limit, or null.
function overSetLimit(project, st, pid) {
  const S = setsCfg(project);
  for (const [defId, max] of Object.entries(S.setLimits || {})) {
    const zid = `${pid}.${defId}`;
    if (Number(max) > 0 && st.zones[zid] && st.zones[`${pid}.${S.captureZone}`] && zoneTricks(project, st, zid).tricks.length > Number(max)) return zid;
  }
  return null;
}

// The zone's stacks that are still valid (all cards there, still a trick).
// Sets a card's action made (st.made[zoneId], e.g. a Robber's Robbery set)
// come first: they can be made-only combos, which no stack can be.
function zoneStacks(project, st, zid) {
  const C = setsC(project, st, zid);
  const groups = (list, made) => (list || []).map((g) => {
    if (!g.length || !g.every((u) => st.cards[u]?.zone === zid)) return null;
    const m = matchGroup(C, g.map((u) => st.cards[u].defId), made);
    return m ? { ...m, cards: g.slice(), stacked: true, ...(made ? { made: true } : {}) } : null;
  }).filter(Boolean);
  return [...groups(st.made?.[zid], true), ...groups(st.stacks?.[zid], false)];
}

// The automatically made sets of an auto-arranged zone that still hold
// (all their cards there, none arranged by hand since, still a set).
function keptAutoSets(project, st, zid, pinned) {
  const C = setsC(project, st, zid);
  const seen = new Set();
  return (st.autoSets?.[zid] || []).map((g) => {
    if (!g.length || g.some((u) => st.cards[u]?.zone !== zid || pinned.has(u) || seen.has(u))) return null;
    const m = matchGroup(C, g.map((u) => st.cards[u].defId));
    if (!m) return null;
    g.forEach((u) => seen.add(u));
    return { ...m, cards: g.slice(), stacked: true };
  }).filter(Boolean);
}

// What another player could take from these lone cards in one turn: the best
// set one or two of their cards would complete, times the chance they hold them.
function stealRisk(project, st, zid, loose) {
  loose = openLone(project, st, zid, loose);
  if (!loose.length) return 0;
  const owner = st.zones[zid].owner;
  const total = project.cards.reduce((a, c) => a + (Number(c.count) || 0), 0) || 1;
  const odds = Object.fromEntries(project.cards.map((c) => [c.id, 1 - (1 - (Number(c.count) || 0) / total) ** 13]));
  const types = project.cards.map((c) => c.id);
  const common = types.slice().sort((a, b) => odds[b] - odds[a]).slice(0, 4);
  const thieves = [...new Set(st.players.filter((o) => o.id !== owner).map((o) => thiefC(project, st, o.id)))];
  let worst = 0;
  for (const C of thieves) {
    for (const t of types) {
      const b = bestTrickUsing(C, loose, [t]);
      if (b) worst = Math.max(worst, b.points * odds[t]);
    }
    if ((Number(setsCfg(project).actions) || 2) > 1) {
      for (const t of common) for (const u of common) {
        const b = bestTrickUsing(C, loose, [t, u]);
        if (b) worst = Math.max(worst, b.points * odds[t] * odds[u]);
      }
    }
  }
  return worst;
}

// Group an auto-arranged zone's cards (other than those arranged by hand) into
// sets: the fewest lone cards, unless a higher-scoring grouping is worth more
// than the extra risk of its lone cards being taken (three Villagers left out
// of a Wolfpack are less of a loss than an Alpha Wolf left out of three Dinners).
// At the end of the game nothing can be taken: the most points.
function autoGroup(project, st, zid, final) {
  const defOf = (u) => st.cards[u].defId;
  const pinned = new Set(zoneStacks(project, st, zid).flatMap((g) => g.cards));
  const rest = st.zones[zid].cards.filter((u) => !pinned.has(u));
  return assignCards(groupPick(project, st, zid, rest.map(defOf), final), rest, defOf).tricks.map((t) => t.cards);
}

// The grouping autoGroup makes of these cards (types): the fewest lone cards,
// or the most points when that is worth the risk (always at the end).
function groupPick(project, st, zid, ids, final) {
  const C = setsC(project, st, zid);
  const cover = bestTricks(C, ids, 'cover');
  const most = bestTricks(C, ids, 'points');
  if (most.total <= cover.total) return cover;
  const s = scoreZones(project).find((z) => z.zone === st.zones[zid].defId);
  const m = s ? mult(s) : 1;
  return final || most.total * m - stealRisk(project, st, zid, most.loose) > cover.total * m - stealRisk(project, st, zid, cover.loose) ? most : cover;
}

// Sets you arranged yourself (dropping a card onto another) stay as they are,
// unless grouping all the cards again is better: no more lone cards and no
// fewer points, and one of them better (e.g. your Magic, then a Seer and an
// Alpha Wolf join its Witch and Werewolf in a Vision); or more points, by
// more than the extra risk of its lone cards being taken, the same test
// autoGroup makes (a Power Spirit's four Dinners score nothing, so a Cannibal
// and a Villager take their Villagers for a Feast and leave the Werewolves
// out). At the end: more points.
// add: a card type about to join the zone.
function pinsInTheWay(project, st, zid, final = false, add = null) {
  const pins = zoneStacks(project, st, zid);
  if (!pins.length) return false;
  const defOf = (u) => st.cards[u].defId;
  const pinned = new Set(pins.flatMap((g) => g.cards));
  const extra = add ? [add] : [];
  const used = (b) => b.tricks.reduce((a, t) => a + t.defIds.length, 0);
  const cur = groupPick(project, st, zid, [...st.zones[zid].cards.filter((u) => !pinned.has(u)).map(defOf), ...extra], final);
  const all = [...st.zones[zid].cards.map(defOf), ...extra];
  const alt = groupPick(project, st, zid, all, final);
  const curUsed = pinned.size + used(cur);
  const curPts = pins.reduce((a, g) => a + g.points, 0) + cur.total;
  if (final) return alt.total > curPts;
  // Either the grouping the cards would get, or the one with the fewest lone cards.
  if ([alt, bestTricks(setsC(project, st, zid), all, 'cover')].some((b) => used(b) >= curUsed && b.total >= curPts && (used(b) > curUsed || b.total > curPts))) return true;
  if (alt.total <= curPts) return false;
  const s = scoreZones(project).find((z) => z.zone === st.zones[zid].defId);
  const m = s ? mult(s) : 1;
  return alt.total * m - stealRisk(project, st, zid, alt.loose) > curPts * m - stealRisk(project, st, zid, cur.loose);
}

// What a zone would hold with these groups arranged by hand and the rest of
// its cards (and `add`, a card about to join it) grouped automatically.
// -> { lone, points } | null (a group that is not a set)
export function groupsOutcome(project, st, zid, groups, add = null) {
  const C = setsC(project, st, zid);
  const defOf = (u) => st.cards[u].defId;
  const pins = groups.map((g) => matchGroup(C, g.map(defOf)));
  if (pins.some((m) => !m)) return null;
  const inGroups = new Set(groups.flat());
  const cards = st.zones[zid].cards.includes(add) || !add ? st.zones[zid].cards : [...st.zones[zid].cards, add];
  const rest = cards.filter((u) => !inGroups.has(u)).map(defOf);
  const b = groupPick(project, st, zid, rest, false);
  const used = b.tricks.reduce((a, t) => a + t.defIds.length, 0);
  const sig = (id, ids) => `${id}:${ids.slice().sort().join(',')}`;
  const sets = [...pins.map((m) => sig(m.id, m.defIds)), ...b.tricks.map((t) => sig(t.id, t.defIds))];
  return { lone: rest.length - used, points: pins.reduce((a, m) => a + m.points, 0) + b.total, sets, sig };
}

// Dropping card x (from the hand, or from this zone) onto card y in the zone:
// of every set holding both, the one that leaves the fewest lone cards in the
// zone, then the most points - not simply the best-scoring set. (A Cannibal
// dropped on a Dinner takes the two Dinners for a Feast, not every
// Werewolf, which would break up the Revenge and the Bloodlust and leave their
// cards lone.) Other cards it needs come from lone cards first, then from
// sets made automatically, then from sets arranged by hand.
// -> { m: the set, set: its cards, groups: the zone's arranged groups after,
//      broken: labels of the sets it breaks up } | null
export function dropGroups(project, st, zid, x, y) {
  const C = setsC(project, st, zid);
  const defOf = (u) => st.cards[u].defId;
  const r = zoneTricks(project, st, zid);
  const order = [...r.lone, ...r.stacks.filter((t) => !t.pinned).flatMap((t) => t.cards), ...r.stacks.filter((t) => t.pinned).flatMap((t) => t.cards)];
  const pool = st.zones[zid].cards.filter((u) => u !== x && u !== y);
  const two = [defOf(x), defOf(y)];
  const cands = [matchGroup(C, two), ...tricksUsing(C, pool.map(defOf), two)].filter(Boolean);
  let best = null;
  for (const m of cands) {
    const need = m.defIds.slice();
    for (const d of two) need.splice(need.indexOf(d), 1);
    const set = [x, y];
    for (const d of need) set.push(order.find((u) => u !== x && u !== y && !set.includes(u) && defOf(u) === d));
    if (set.some((u) => !u)) continue;
    const groups = [];
    for (const t of r.stacks) {
      if (!t.cards.some((u) => set.includes(u))) { if (t.pinned) groups.push(t.cards.slice()); continue; }
      const rest = t.cards.filter((u) => !set.includes(u));
      if (t.pinned && rest.length && matchGroup(C, rest.map(defOf))) groups.push(rest);
    }
    groups.push(set);
    const o = groupsOutcome(project, st, zid, groups, x);
    if (!o) continue;
    // The sets that are gone afterwards (the others may swap cards but look the same).
    const left = o.sets.slice();
    const broken = [];
    for (const t of r.stacks) {
      const i = left.indexOf(o.sig(t.id, t.cards.map(defOf)));
      if (i >= 0) left.splice(i, 1);
      else if (!t.cards.every((u) => set.includes(u))) broken.push(t.label);
    }
    if (!best || o.lone < best.o.lone || (o.lone === best.o.lone && o.points > best.o.points)) best = { m, set, groups, broken, o };
  }
  return best;
}

function addStack(st, zid, cards) {
  st.stacks ||= {};
  (st.stacks[zid] ||= []).push(cards.slice());
}

// The tricks in one zone: stacks first, then the best split of the other
// cards. -> { total, tricks: [{ id, label, cards, points, stacked }],
//   loose: cards in no trick, lone: cards in no stack, stacks }
export function zoneTricks(project, st, zid) {
  const uids = st.zones[zid]?.cards || [];
  const defOf = (u) => st.cards[u]?.defId;
  if (autoArranged(project, st, zid)) {
    // Every trick is protected; only the cards left alone can be used by others.
    // Sets the player arranged by hand stay as they are. The sets made
    // automatically (st.autoSets) change only on the owner's own turn (see
    // setsRescore): cards other players put there meanwhile stay lone.
    const C = setsC(project, st, zid);
    const pins = zoneStacks(project, st, zid);
    const pinned = new Set(pins.flatMap((g) => g.cards));
    const kept = keptAutoSets(project, st, zid, pinned);
    const used = new Set([...pinned, ...kept.flatMap((g) => g.cards)]);
    const alone = spentIn(st, zid);
    const rest = uids.filter((u) => !used.has(u) && !alone.has(u));
    const r = assignCards(bestTricks(C, rest.map(defOf), 'cover'), rest, defOf);
    const tricks = [...pins.map((g) => ({ ...g, pinned: true })), ...kept, ...r.tricks.map((t) => ({ ...t, stacked: true }))];
    const total = [...pins, ...kept].reduce((a, g) => a + g.points, 0) + r.total;
    const loose = [...r.loose, ...uids.filter((u) => alone.has(u) && !used.has(u))];
    return { total: total + cardsBase(project, st, uids, tricks, zid), tricks, loose, lone: loose, stacks: tricks };
  }
  const stacks = zoneStacks(project, st, zid);
  const inStack = new Set(stacks.flatMap((g) => g.cards));
  const lone = uids.filter((u) => !inStack.has(u));
  const alone = spentIn(st, zid);
  const free = lone.filter((u) => !alone.has(u));
  const r = assignCards(bestTricks(setsC(project, st, zid), free.map(defOf)), free, defOf);
  const tricks = [...stacks, ...r.tricks.map((t) => ({ ...t, stacked: false }))];
  return {
    total: stacks.reduce((a, g) => a + g.points, 0) + r.total + cardsBase(project, st, uids, tricks, zid),
    tricks,
    loose: [...r.loose, ...lone.filter((u) => alone.has(u))],
    lone,
    stacks,
  };
}

// Raw points of a zone if card type `add` were played there, optionally
// stacked as the trick `stackAs` ({ defIds, points }).
function zonePointsIf(project, st, zid, add, stackAs) {
  const C = setsC(project, st, zid);
  // cardsScore: the cards' own values (wild cards counted as nothing here).
  const base = setsCfg(project).cardsScore ? [...(st.zones[zid]?.cards || []).map((u) => st.cards[u].defId), ...(add ? [add] : [])].reduce((a, d) => a + (C.wild.has(d) ? 0 : C.values[d] || 0), 0) : 0;
  return base + zonePointsIfSets(project, st, zid, add, stackAs);
}

function zonePointsIfSets(project, st, zid, add, stackAs) {
  const C = setsC(project, st, zid);
  const alone = spentIn(st, zid);
  if (autoArranged(project, st, zid)) {
    const pins = zoneStacks(project, st, zid);
    const pinned = new Set(pins.flatMap((g) => g.cards));
    const all = [...(st.zones[zid]?.cards || []).filter((u) => !alone.has(u)).map((u) => st.cards[u].defId), ...(add ? [add] : [])];
    const rest = (st.zones[zid]?.cards || []).filter((u) => !pinned.has(u) && !alone.has(u)).map((u) => st.cards[u].defId);
    const kept = bestTricks(C, [...rest, ...(add ? [add] : [])], 'cover');
    const free = bestTricks(C, all, 'cover');
    if (pinsInTheWay(project, st, zid, false, add)) return free.total; // the arranged sets give way (see pinsInTheWay)
    return pins.reduce((a, g) => a + g.points, 0) + kept.total;
  }
  const t = zoneTricks(project, st, zid);
  const stacked = t.stacks.reduce((a, g) => a + g.points, 0);
  const lone = t.lone.filter((u) => !alone.has(u)).map((u) => st.cards[u].defId);
  if (add) lone.push(add);
  if (locking(project, st, zid)) return stacked + bestTricks(C, lone, 'cover').total;
  if (!stackAs) return stacked + bestTricks(C, lone).total;
  for (const d of stackAs.defIds) lone.splice(lone.indexOf(d), 1);
  return stacked + stackAs.points + bestTricks(C, lone).total;
}

// Cards from pid's hand put into another player's give zone: the trick they
// complete with that player's lone cards. -> { to, best, taken } or { error }
function stealPlan(project, st, pid, cards, to) {
  const S = setsCfg(project);
  const H = st.hand;
  const z = to && st.zones[to];
  if (!z || !z.owner || z.owner === pid || z.defId !== S.giveZone) return { error: `Steal from another player's ${zoneDef(project, S.giveZone)?.name || 'zone'}.` };
  if (!Array.isArray(cards) || !cards.length || new Set(cards).size !== cards.length) return { error: 'Say which cards from your hand to use ("cards": [ids]).' };
  if (cards.some((u) => st.cards[u]?.zone !== `${pid}.hand`)) return { error: 'Use cards from your own hand.' };
  const left = Math.max(0, actionsOf(project, st, pid) - H.actionsUsed);
  if (H.discarding) return { error: 'Discard first.' };
  if (cards.length > left) return { error: `That needs ${cards.length} actions; you have ${left} left (each card you put down is one action).` };
  if (hasWalls(project, st, z.owner)) return { error: `${player(st, z.owner).name}'s ${zoneDef(project, z.defId).name} are protected by the Shield Spirit: no set can be taken from them.` };
  const lone = openLone(project, st, to, zoneTricks(project, st, to).lone);
  const best = bestTrickUsing(thiefC(project, st, pid), lone.map((u) => st.cards[u].defId), cards.map((u) => st.cards[u].defId));
  if (!best) return { error: `${cards.map((u) => cardName(project, st, u)).join(' and ')} do not complete a set with ${player(st, z.owner).name}'s lone cards.` };
  const pool = lone.slice();
  const need = best.defIds.slice();
  for (const u of cards) need.splice(need.indexOf(st.cards[u].defId), 1);
  const taken = [...cards];
  for (const d of need) taken.push(pool.splice(pool.findIndex((u) => st.cards[u].defId === d), 1)[0]);
  return { to, best, taken };
}

// Every steal pid can make now with up to `max` cards from their hand
// (best first). -> [{ victim, to, cards, best, gain }]
function stealChoices(project, st, pid, max) {
  const S = setsCfg(project);
  if (!S.giveZone || max < 1) return [];
  const C = thiefC(project, st, pid);
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  const capZ = scoreZones(project).find((z) => z.zone === S.captureZone);
  const out = [];
  const subsets = [];
  const pick = (from, cur) => {
    if (cur.length) subsets.push(cur.slice());
    if (cur.length >= max) return;
    for (let i = from; i < hand.length; i++) { cur.push(hand[i]); pick(i + 1, cur); cur.pop(); }
  };
  pick(0, []);
  for (const o of st.players.filter((x) => x.id !== pid)) {
    const to = `${o.id}.${S.giveZone}`;
    if (!st.zones[to]) continue;
    const lone = openLone(project, st, to, zoneTricks(project, st, to).lone).map((u) => st.cards[u].defId);
    if (!lone.length) continue;
    const seen = new Set();
    for (const cards of subsets) {
      const key = cards.map((u) => st.cards[u].defId).sort().join(',');
      if (seen.has(key)) continue; // the same card types: one choice is enough
      seen.add(key);
      const best = bestTrickUsing(C, lone, cards.map((u) => st.cards[u].defId));
      if (best) out.push({ victim: o.id, to, cards, best, gain: best.points * mult(capZ) });
    }
  }
  return out.sort((a, b) => b.gain / b.cards.length - a.gain / a.cards.length || b.gain - a.gain);
}

// Why these cards cannot be stacked by pid, or null.
function stackProblem(project, st, pid, cards) {
  if (!Array.isArray(cards) || !cards.length) return 'Say which cards to stack ("cards": [ids]).';
  if (new Set(cards).size !== cards.length || cards.some((u) => !st.cards[u])) return 'Those are not distinct cards on the table.';
  const zid = st.cards[cards[0]].zone;
  if (cards.some((u) => st.cards[u].zone !== zid)) return 'The cards of a stack must all be in the same zone.';
  if (st.zones[zid].owner !== pid) return 'You can only stack cards in your own zones.';
  if (!canStack(project, st, zid)) return `Cards cannot be stacked in the ${zoneDef(project, st.zones[zid].defId)?.name || zid}.`;
  if (autoArranged(project, st, zid) || locking(project, st, zid)) return 'Sets there are grouped automatically - no need to stack them.';
  const lone = zoneTricks(project, st, zid).lone;
  if (cards.some((u) => !lone.includes(u))) return 'Some of those cards are already in a stack.';
  if (!matchGroup(setsC(project, st, zid), cards.map((u) => st.cards[u].defId))) return `${cards.map((u) => cardName(project, st, u)).join(', ')} is not a set.`;
  return null;
}

// Why pid cannot arrange zone zid's stacked sets as groups ([[uid...]...]), or null.
// Cards left out of every group are lone; each group must be a whole set.
function arrangeProblem(project, st, pid, zid, groups) {
  const z = st.zones[zid];
  if (!z) return 'Say which zone to arrange.';
  if (z.owner !== pid) return 'You can only arrange your own sets.';
  if (!['manual', 'auto'].includes(setsCfg(project).arrange) || !canStack(project, st, zid)) return `Sets in the ${zoneDef(project, z.defId)?.name || zid} are not arranged by hand.`;
  if (!Array.isArray(groups) || groups.some((g) => !Array.isArray(g) || !g.length)) return 'Give the sets as lists of cards.';
  const all = groups.flat();
  if (new Set(all).size !== all.length) return 'A card can be in only one set.';
  if (all.some((u) => !z.cards.includes(u))) return `Those cards are not all in your ${zoneDef(project, z.defId)?.name || 'zone'}.`;
  const C = setsC(project, st, zid);
  const bad = groups.find((g) => !matchGroup(C, g.map((u) => st.cards[u].defId)));
  if (bad) return `${bad.map((u) => cardName(project, st, u)).join(', ')} is not a set.`;
  return null;
}

// Every scoring zone of a player, with tricks and points.
export function setsBreakdown(project, st, pid) {
  const zones = scoreZones(project).map((s) => {
    const zid = `${pid}.${s.zone}`;
    const r = zoneTricks(project, st, zid);
    // A zone may also score cards in no set: s.lone x their value (not multiplied).
    const C = setsC(project, st, zid);
    const loneValue = Number(s.lone) > 0 ? r.loose.reduce((a, u) => a + (C.wild.has(st.cards[u].defId) ? 0 : C.values[st.cards[u].defId] || 0), 0) * Number(s.lone) : 0;
    return { zid, defId: s.zone, name: zoneDef(project, s.zone).name, multiplier: mult(s), secret: !!s.secret, raw: r.total, loneValue, points: r.total * mult(s) + loneValue, tricks: r.tricks, loose: r.loose };
  });
  // Penalty cards (the Tanner) cost points when they end in no set: lone in a
  // zone (penaltyDouble: times its multiplier where it is face up, so double
  // in the Day) or in the hand. A lone one in the Day is on show to everyone.
  let shown = 0;
  let held = 0;
  if (setsCfg(project).penalty) {
    const dbl = !!setsCfg(project).penaltyDouble;
    for (const z of zones) {
      const n = z.loose.reduce((a, u) => a + penaltyOf(project, st.cards[u].defId), 0);
      if (z.secret) held += n;
      else shown += n * (dbl ? z.multiplier : 1);
    }
    held += (st.zones[`${pid}.hand`]?.cards || []).reduce((a, u) => a + penaltyOf(project, st.cards[u].defId), 0);
  }
  const pub = zones.filter((z) => !z.secret).reduce((a, z) => a + z.points, 0) - shown;
  const hidden = zones.filter((z) => z.secret).reduce((a, z) => a + z.points, 0) - held;
  return { zones, public: pub, hidden, penalty: shown + held, total: pub + hidden };
}

function setsRescore(project, st, final = false) {
  const S = setsCfg(project);
  for (const zid of Object.keys(st.stacks || {})) st.stacks[zid] = zoneStacks(project, st, zid).filter((g) => !g.made).map((g) => g.cards);
  for (const zid of Object.keys(st.made || {})) st.made[zid] = zoneStacks(project, st, zid).filter((g) => g.made).map((g) => g.cards);
  if (st.spent) st.spent = st.spent.filter(([u, z]) => st.cards[u]?.zone === z);
  // Sets grouped automatically are regrouped only on their owner's own turn
  // (and once more when the game ends); on other turns they stay as they were.
  const active = st.status === 'playing' ? activePlayer(st)?.id : null;
  for (const zid of Object.keys(st.zones)) {
    if (!autoArranged(project, st, zid)) continue;
    st.autoSets ||= {};
    if (final && pinsInTheWay(project, st, zid, true)) st.stacks[zid] = [];
    if (final || st.zones[zid].owner === active) st.autoSets[zid] = autoGroup(project, st, zid, final);
    else if (st.autoSets[zid]) st.autoSets[zid] = keptAutoSets(project, st, zid, new Set(zoneStacks(project, st, zid).flatMap((g) => g.cards))).map((g) => g.cards);
  }
  setsSettle(project, st);
  if (!automation(project).autoScore) return;
  for (const p of st.players) {
    if (!(S.counter in p.counters)) continue;
    const b = setsBreakdown(project, st, p.id);
    p.counters[S.counter] = st.revealed ? b.total : b.public;
  }
}

// 'lock' zones: group the lone cards into sets, which are then fixed. Then
// move every set whose combo has moveTo (e.g. to the Night sets).
function setsSettle(project, st) {
  const S = setsCfg(project);
  const moving = new Map((S.combos || []).filter((c) => c.moveTo).map((c, i) => [c.id || `combo${i + 1}`, c.moveTo]));
  for (let round = 0; round < 20; round++) {
    let changed = false;
    for (const zid of Object.keys(st.zones)) {
      if (!canStack(project, st, zid)) continue;
      if (locking(project, st, zid)) {
        const lone = zoneTricks(project, st, zid).lone;
        const defOf = (u) => st.cards[u].defId;
        for (const t of assignCards(bestTricks(setsC(project, st, zid), lone.map(defOf), 'cover'), lone, defOf).tricks) addStack(st, zid, t.cards);
      }
      if (!moving.size) continue;
      const owner = st.zones[zid].owner;
      for (const t of zoneTricks(project, st, zid).tricks) {
        const dest = moving.get(t.id) && `${owner}.${moving.get(t.id)}`;
        if (!dest || !st.zones[dest] || dest === zid) continue;
        for (const u of t.cards) placeCard(project, st, u, dest);
        if (st.stacks?.[zid]) st.stacks[zid] = st.stacks[zid].filter((g) => !g.some((u) => t.cards.includes(u)));
        log(st, 'system', 'nightfall', logMsg("{who}'s {set} ({cards}) goes to sleep: it moves to their {zone}.", { who: player(st, owner).name, set: t.label, cards: t.cards.map((u) => cardName(project, st, u)), zone: zoneDef(project, st.zones[dest].defId)?.name || dest }),
          { data: { owner, combo: t.label, cards: t.cards.slice(), from: zid, to: dest } });
        changed = true;
        break; // the zone has changed: look again
      }
    }
    if (!changed) return;
  }
}

function swapCards(project, st, a, b) {
  const ca = st.cards[a];
  const cb = st.cards[b];
  const za = st.zones[ca.zone];
  const zb = st.zones[cb.zone];
  const ia = za.cards.indexOf(a);
  const ib = zb.cards.indexOf(b);
  za.cards[ia] = b;
  zb.cards[ib] = a;
  [ca.zone, cb.zone] = [cb.zone, ca.zone];
  ca.faceUp = zoneDef(project, zb.defId)?.faceUp ?? true;
  cb.faceUp = zoneDef(project, za.defId)?.faceUp ?? true;
}

function startSets(project, st) {
  const H = st.hand;
  H.actionsUsed = 0;
  H.zonePlays = {};
  H.retiring = null;
  H.discarding = false;
  H.lastSeat = null;
  H.placing = null;
  st.turn.active = nextSeat(project, st, st.dealer);
  st.turn.phase = 0;
  H.firstSeat = st.turn.active;
  powerStartCards(project, st);
  if (setsCfg(project).marketRamp && st.zones[setsCfg(project).marketZone]) {
    H.marketFull = st.zones[setsCfg(project).marketZone].cards.length;
    for (const u of st.zones[setsCfg(project).marketZone].cards) st.cards[u].faceUp = false;
    rampMarket(project, st);
  }
  setsRescore(project, st);
  log(st, 'system', 'turn', logMsg('Turn {n}: {who}.', { n: 1, who: activePlayer(st).name }));
}

function setsApply(project, st, a, actor) {
  const S = setsCfg(project);
  const H = st.hand;
  const who = player(st, actor).name;
  if (a.type === 'ward') return wardResolve(project, st, a, actor);
  if (H.ward) throw new Error(`Waiting for ${player(st, H.ward.victim).name} to decide.`);
  if (activePlayer(st).id !== actor) throw new Error(`It is ${activePlayer(st).name}'s turn.`);
  const handZ = `${actor}.hand`;
  const limit = Number(S.handLimit) || 0;
  const handCount = () => st.zones[handZ].cards.length;
  const discardZ = resolveZone(st, S.discardZone, actor);
  if (H.placing || a.type === 'placeUnder') return placeUnder(project, st, a, actor);
  if (a.type === 'endTurn') {
    if (limit && handCount() > limit) {
      H.discarding = true;
      log(st, actor, 'turn', logMsgN(handCount(), '{who} has {n} card and must discard down to {limit}.', '{who} has {n} cards and must discard down to {limit}.', { who, limit }));
      return;
    }
    if (H.retiring) throw new Error(`Move one of your sets to your ${zoneDef(project, S.captureZone)?.name || 'Night'} first.`);
    log(st, actor, 'endTurn', H.actionsUsed < actionsOf(project, st, actor) ? logMsgN(H.actionsUsed, '{who} ended their turn after {n} action.', '{who} ended their turn after {n} actions.', { who }) : logMsg('{who} ended their turn.', { who }));
    setsTurnEnd(project, st, actor);
    return;
  }
  if (a.type === 'retire') {
    const why = retireProblem(project, st, actor, a.cards);
    if (why) throw new Error(why);
    const zid = H.retiring;
    const dest = `${actor}.${S.captureZone}`;
    const t = zoneTricks(project, st, zid).tricks.find((x) => sameCards(x.cards, a.cards));
    for (const u of a.cards) placeCard(project, st, u, dest);
    if (st.stacks?.[zid]) st.stacks[zid] = st.stacks[zid].filter((g) => !g.some((u) => a.cards.includes(u)));
    log(st, actor, 'retire', logMsgN(Number(setsCfg(project).setLimits[st.zones[zid].defId]), '{who} has more than {n} set in their {zone}, so their {set} ({cards}) moves to their {to}.', '{who} has more than {n} sets in their {zone}, so their {set} ({cards}) moves to their {to}.', { who, zone: zoneDef(project, st.zones[zid].defId)?.name, set: t.label, cards: a.cards.map((u) => cardName(project, st, u)), to: zoneDef(project, S.captureZone)?.name }),
      { data: { cards: a.cards.slice(), from: zid, to: dest, combo: t.label } });
    H.retiring = null;
    setsRescore(project, st);
    setsTurnEnd(project, st, actor);
    return;
  }
  if (H.retiring) throw new Error(`Move one of your sets to your ${zoneDef(project, S.captureZone)?.name || 'Night'} first.`);
  if (a.type === 'arrange') {
    // Free, like stacking: regroup your own stacked sets (stack them yourself).
    const zid = resolveZone(st, a.zone, actor);
    const why = arrangeProblem(project, st, actor, zid, a.groups);
    if (why) throw new Error(why);
    const before = zoneTricks(project, st, zid).stacks.map((g) => g.label);
    st.stacks ||= {};
    st.stacks[zid] = a.groups.map((g) => g.slice());
    const after = zoneTricks(project, st, zid).stacks.map((g) => g.label);
    const zname = zoneDef(project, st.zones[zid].defId)?.name || zid;
    const was = before.join() !== after.join();
    log(st, actor, 'arrange', after.length
      ? (was ? (before.length ? logMsg('{who} rearranged their {zone}: {sets} (was {was}).', { who, zone: zname, sets: after, was: before }) : logMsg('{who} rearranged their {zone}: {sets} (was none).', { who, zone: zname, sets: after })) : logMsg('{who} rearranged their {zone}: {sets}.', { who, zone: zname, sets: after }))
      : (was ? logMsg('{who} rearranged their {zone}: no stacked sets (was {was}).', { who, zone: zname, was: before }) : logMsg('{who} rearranged their {zone}: no stacked sets.', { who, zone: zname })),
      { data: { zone: zid, groups: a.groups.map((g) => g.slice()) } });
    setsRescore(project, st);
    return;
  }
  if (a.type === 'stack') {
    // Free: does not use an action, allowed at any point of your own turn.
    const why = stackProblem(project, st, actor, a.cards);
    if (why) throw new Error(why);
    const zid = st.cards[a.cards[0]].zone;
    const m = matchGroup(setsC(project, st, zid), a.cards.map((u) => st.cards[u].defId));
    addStack(st, zid, a.cards);
    const zname = zoneDef(project, st.zones[zid].defId)?.name || zid;
    log(st, actor, 'stack', logMsg('{who} stacked their {set}: it is safe now.', { who, set: m.label }),
      { data: { cards: a.cards.slice(), zone: zid, combo: m.label } });
    setsRescore(project, st);
    return;
  }
  const to = a.type === 'move' ? resolveZone(st, a.to, actor) : null;
  const discardTarget = (z) => z && (z === discardZ || (marketDiscards(project, st) && z === S.marketZone));
  if (H.discarding && !(a.type === 'move' && discardTarget(to))) throw new Error(`Discard down to ${limit} cards first.`);
  if (!H.discarding && H.actionsUsed >= actionsOf(project, st, actor)) throw new Error('You have no actions left this turn.');
  if (a.type === 'draw') {
    if (S.draw === false) throw new Error(`Take one of the face-up cards instead: there is no drawing from the ${st.zones[S.drawZone]?.name || 'draw pile'}.`);
    const deck = st.zones[S.drawZone];
    const top = deck?.cards[deck.cards.length - 1];
    if (!top) throw new Error(`The ${deck?.name || 'draw pile'} is empty.`);
    placeCard(project, st, top, handZ);
    log(st, actor, 'draw', logMsg('{who} drew {card} from the {deck}.', { who, card: cardName(project, st, top), deck: deck.name }),
      { publicMsg: logMsg('{who} drew a card from the {deck}.', { who, deck: deck.name }), data: { from: deck.id, to: handZ, count: 1 } });
    setsUsed(project, st, actor);
    return;
  }
  if (a.type === 'swap') {
    if (S.swap === false) throw new Error('There is no swapping in this game.');
    const mine = st.cards[a.card];
    const theirs = st.cards[a.with];
    const market = st.zones[S.marketZone];
    if (!mine || mine.zone !== handZ) throw new Error('Swap a card from your own hand.');
    if (!theirs || theirs.zone !== S.marketZone || theirs.faceUp === false) throw new Error(`Swap it for one of the face-up cards in the ${market?.name || 'market'}.`);
    const mineName = cardName(project, st, a.card);
    const dest = a.to ? resolveZone(st, a.to, actor) : null;
    if (dest && !(st.zones[dest]?.owner === actor && (S.swapTo || []).includes(st.zones[dest].defId))) throw new Error(`A swapped card goes to your hand${(S.swapTo || []).length ? ` or your ${S.swapTo.map((z) => zoneDef(project, z)?.name).join(' or ')}` : ''}.`);
    swapCards(project, st, a.card, a.with);
    movePile(st, a.with, a.card);
    if (dest) placeCard(project, st, a.with, dest);
    const swapped = { who, card: mineName, with: cardName(project, st, a.with), market: market.name, zone: dest ? zoneDef(project, st.zones[dest].defId)?.name : null };
    log(st, actor, 'swap', dest ? logMsg('{who} swapped {card} from their hand for {with} from the {market}, straight into their {zone}.', swapped) : logMsg('{who} swapped {card} from their hand for {with} from the {market}.', swapped), { data: { card: a.card, with: a.with, to: dest } });
    setsUsed(project, st, actor);
    return;
  }
  if (a.type === 'take') {
    // A face-up card straight into one of your zones, no swap; the gap is refilled from the draw pile.
    const theirs = st.cards[a.with];
    const market = st.zones[S.marketZone];
    const dest = resolveZone(st, a.to, actor);
    const reserve = !!theirs && a.with === reserveTake(project, st, actor); // the top of the deck (a power)
    if (!theirs || (theirs.zone !== S.marketZone && !reserve)) throw new Error(`Take one of the face-up cards in the ${market?.name || 'market'}.`);
    if (!dest || st.zones[dest]?.owner !== actor || !(S.takeTo || []).includes(st.zones[dest].defId)) throw new Error(`A card taken without a swap goes to your ${(S.takeTo || []).map((z) => zoneDef(project, z)?.name).join(' or ') || '(not allowed)'}.`);
    const name = cardName(project, st, a.with);
    const blind = !reserve && theirs.faceUp === false; // a face-down card (first round)
    if (reserve) placeCard(project, st, a.with, dest);
    const deck = st.zones[S.drawZone];
    const zname = zoneDef(project, st.zones[dest].defId)?.name;
    const faceUp = isPublicZone(project, st, dest);
    const toHand = st.zones[dest].defId === 'hand';
    const p = { who, card: name, zone: zname, deck: deck.name };
    if (reserve) {
      // Nothing to refill: the next card of the deck is the new top.
      const rp = { ...p, spirit: playerPower(project, st, actor).name };
      const full = toHand ? logMsg('{who} took the top card of the {deck} ({spirit}): {card}.', rp) : logMsg('{who} took the top card of the {deck} ({spirit}) into their {zone}: {card}.', rp);
      log(st, actor, 'take', full, { publicMsg: faceUp ? full : toHand ? logMsg('{who} took the top card of the {deck} ({spirit}).', { ...rp, card: undefined }) : logMsg('{who} took the top card of the {deck} ({spirit}) into their {zone}.', { ...rp, card: undefined }), data: { with: a.with, to: dest, reserve: true } });
      if (st.hand) st.hand.reserveTurn = st.turn.number;
      setsUsed(project, st, actor);
      return;
    }
    const under = st.hand.piles?.[a.with] || [];
    if (under.length) delete st.hand.piles[a.with];
    if (under.length && S.marketDiscard === 'reveal') {
      // The card under it is face up again in its place; no refill.
      const shown = under.pop();
      swapCards(project, st, a.with, shown);
      placeCard(project, st, a.with, dest);
      if (under.length) st.hand.piles[shown] = under;
      const up = { ...p, shown: cardName(project, st, shown) };
      log(st, actor, 'take', toHand ? logMsg('{who} took {card|a}, uncovering {shown|a}.', up) : logMsg('{who} took {card|a} into their {zone}, uncovering {shown|a}.', up), { data: { with: a.with, to: dest, revealed: shown } });
      setsUsed(project, st, actor);
      return;
    }
    if (under.length && a.under === 'later' && S.marketDiscard === 'all') {
      // The cards under it are placed one by one (placeUnder), still as part
      // of this action; the gap is refilled once they are all placed.
      const index = st.zones[S.marketZone].cards.indexOf(a.with);
      placeCard(project, st, a.with, dest);
      H.placing = { pid: actor, cards: under.slice().reverse(), at: a.with, index };
      const up = { ...p, cards: under.slice().reverse().map((u) => cardName(project, st, u)) };
      log(st, actor, 'take', toHand ? logMsgN(under.length, '{who} took {card|a} and the card under it: {cards}.', '{who} took {card|a} and the cards under it: {cards}.', up) : logMsgN(under.length, '{who} took {card|a} into their {zone} and the card under it: {cards}.', '{who} took {card|a} into their {zone} and the cards under it: {cards}.', up), { data: { with: a.with, to: dest, under: under.slice(), later: true } });
      setsRescore(project, st);
      return;
    }
    const underTo = under.map((u) => {
      const z = a.under?.[u] ? resolveZone(st, a.under[u], actor) : dest;
      if (!z || st.zones[z]?.owner !== actor || !(S.takeTo || []).includes(st.zones[z].defId)) throw new Error(`The cards under it go to your ${(S.takeTo || []).map((x) => zoneDef(project, x)?.name).join(' or ')}.`);
      return z;
    });
    // The new card goes into the gap, so the other face-up cards stay where they are.
    const at = market.cards.indexOf(a.with);
    placeCard(project, st, a.with, dest);
    under.forEach((u, i) => placeCard(project, st, u, underTo[i]));
    const top = deck?.cards[deck.cards.length - 1];
    if (top) placeCard(project, st, top, S.marketZone, { faceUp: !!S.refillFaceUp || !blind, position: at });
    const where = (z) => (st.zones[z].defId === 'hand' ? 'hand' : zoneDef(project, st.zones[z].defId)?.name);
    if (blind) {
      log(st, actor, 'take', toHand ? logMsg('{who} took a face-down card ({card|a}).', p) : logMsg('{who} took a face-down card ({card|a}) into their {zone}.', p), { publicMsg: toHand ? logMsg('{who} took a face-down card.', { who }) : logMsg('{who} took a face-down card into their {zone}.', { who, zone: zname }), data: { with: a.with, to: dest, refill: top || null, blind: true } });
      setsUsed(project, st, actor);
      return;
    }
    // (Where each card from under it went: "Seer (hand)"; the zone names are messages too.)
    const up = { ...p, cards: under.map((u, i) => [cardName(project, st, u), where(underTo[i])]), n: under.length };
    const took = !under.length ? (toHand ? logMsg('{who} took {card|a}.', p) : logMsg('{who} took {card|a} into their {zone}.', p))
      : toHand ? logMsgN(under.length, '{who} took {card|a} with the card under it: {cards}.', '{who} took {card|a} with the cards under it: {cards}.', up)
        : logMsgN(under.length, '{who} took {card|a} into their {zone} with the card under it: {cards}.', '{who} took {card|a} into their {zone} with the cards under it: {cards}.', up);
    log(st, actor, 'take', took, { data: { with: a.with, to: dest, refill: top || null, under: under.length ? under.slice() : undefined, underTo: under.length ? underTo : undefined } });
    setsUsed(project, st, actor);
    return;
  }
  if (a.type === 'steal') {
    // Put one or more cards into another player's zone to complete a trick
    // with their lone cards, and take the whole trick. One action per card.
    const plan = stealPlan(project, st, actor, a.cards, resolveZone(st, a.to, actor));
    if (plan.error) throw new Error(plan.error);
    const { to: zid, best, taken } = plan;
    const victim = player(st, st.zones[zid].owner).name;
    const zname = zoneDef(project, st.zones[zid].defId)?.name || zid;
    for (const u of a.cards) placeCard(project, st, u, zid, { faceUp: true });
    const dest = st.zones[`${actor}.${S.captureZone}`] ? `${actor}.${S.captureZone}` : handZ;
    const capZ = scoreZoneOf(project, st, dest);
    const before = capZ ? zoneTricks(project, st, dest).total : 0;
    for (const u of taken) placeCard(project, st, u, dest);
    const gain = capZ ? (zoneTricks(project, st, dest).total - before) * mult(capZ) : 0;
    const sp = { who, victim, set: best.label, cards: { and: a.cards.map((u) => cardName(project, st, u)) }, gain };
    log(st, actor, 'steal', gain > 0 ? logMsg("{who} completed {victim}'s {set} with {cards|a} and took it: +{gain}!", sp) : logMsg("{who} completed {victim}'s {set} with {cards|a} and took it!", sp),
      { data: { cards: a.cards.slice(), to: zid, victim: st.zones[zid].owner, taken, combo: best.label, gain } });
    H.actionsUsed += a.cards.length - 1; // setsUsed counts the last one
    setsUsed(project, st, actor);
    return;
  }
  const c = st.cards[a.card];
  if (!c) throw new Error(`no card "${a.card}"`);
  const ownGive = S.giveZone ? `${actor}.${S.giveZone}` : null;
  const fromOwnGive = !!ownGive && c.zone === ownGive;
  if (c.zone !== handZ && !fromOwnGive) throw new Error('Play cards from your own hand.');
  if (!to) throw new Error(`no zone "${a.to}"`);
  const name = cardName(project, st, a.card);
  const zone = st.zones[to];
  const zname = zoneDef(project, zone.defId)?.name || zone.name;
  if (fromOwnGive) {
    if (!(zone.owner && zone.owner !== actor && zone.defId === S.giveZone) || !(S.giveFrom || ['hand']).includes(S.giveZone)) throw new Error(`A card from your ${zoneDef(project, st.zones[ownGive].defId)?.name || 'zone'} can only go into another player's ${zoneDef(project, S.giveZone)?.name || 'zone'}.`);
    if (!zoneTricks(project, st, ownGive).lone.includes(a.card)) throw new Error(`${name} is in one of your sets: only lone cards can be moved.`);
  }
  if (to === S.marketZone && marketDiscards(project, st)) {
    if (!H.discarding) throw new Error(`You only discard when you have more than ${limit} cards at the end of your turn.`);
    const onto = st.cards[a.onto];
    if (!onto || onto.zone !== S.marketZone || onto.faceUp === false) throw new Error(`Put it on top of one of the face-up cards.`);
    const below = cardName(project, st, a.onto);
    swapCards(project, st, a.card, a.onto);
    placeCard(project, st, a.onto, discardZ, { faceUp: true });
    H.piles ||= {};
    H.piles[a.card] = [...(H.piles[a.onto] || []), a.onto];
    delete H.piles[a.onto];
    log(st, actor, 'discard', logMsg('{who} discarded {card|a} on top of {below|a}.', { who, card: name, below }), { data: { card: a.card, to, onto: a.onto } });
    if (handCount() <= limit) {
      H.discarding = false;
      setsTurnEnd(project, st, actor);
    }
    return;
  }
  if (to === discardZ) {
    if (!H.discarding) throw new Error(`You only discard when you have more than ${limit} cards at the end of your turn.`);
    if (marketDiscards(project, st)) throw new Error('Put it on top of one of the face-up cards.');
    placeCard(project, st, a.card, to, { faceUp: true });
    log(st, actor, 'discard', logMsg('{who} discarded {card|a}.', { who, card: name }), { data: { card: a.card, to } });
    if (handCount() <= limit) {
      H.discarding = false;
      setsTurnEnd(project, st, actor);
    }
    return;
  }
  const sz = scoreZoneOf(project, st, to);
  if (zone.owner === actor && sz) {
    const cap = zoneLimit(project, st, to);
    if (cap && zonePlays(st, to) >= cap) throw new Error(`You can play only ${cap} card${cap === 1 ? '' : 's'} a turn to your ${zname}.`);
    H.zonePlays ||= {};
    H.zonePlays[to] = zonePlays(st, to) + 1;
    const before = zoneTricks(project, st, to);
    // "stack": true also stacks the trick this card completes.
    const stackAs = a.stack && canStack(project, st, to) && !autoArranged(project, st, to) ? bestTrickWith(setsC(project, st, to), before.lone.map((u) => st.cards[u].defId), c.defId) : null;
    placeCard(project, st, a.card, to);
    if (a.groups) {
      // Played straight into a chosen arrangement of the zone's stacked sets.
      const why = arrangeProblem(project, st, actor, to, a.groups);
      if (why) { placeCard(project, st, a.card, handZ); throw new Error(why); }
      st.stacks ||= {};
      st.stacks[to] = a.groups.map((g) => g.slice());
    }
    if (!a.groups && autoArranged(project, st, to) && pinsInTheWay(project, st, to)) st.stacks[to] = [];
    let stacked = null;
    if (stackAs && !a.groups) {
      const pool = before.lone.slice();
      stacked = [a.card];
      const need = stackAs.defIds.slice();
      need.splice(need.indexOf(c.defId), 1);
      for (const d of need) stacked.push(pool.splice(pool.findIndex((u) => st.cards[u].defId === d), 1)[0]);
      addStack(st, to, stacked);
    }
    const after = zoneTricks(project, st, to);
    const gain = (after.total - before.total) * mult(sz);
    const made = after.tricks.find((t) => t.cards.includes(a.card));
    const pp = { who, card: name, zone: zname, gain, set: gain > 0 ? made?.label : stacked ? stackAs.label : null };
    const played = gain > 0
      ? (made ? (stacked ? logMsg('{who} played {card|a} to their {zone}, making {set|a} (stacked): +{gain}.', pp) : logMsg('{who} played {card|a} to their {zone}, making {set|a}: +{gain}.', pp))
        : (stacked ? logMsg('{who} played {card|a} to their {zone}, improving their sets (stacked): +{gain}.', pp) : logMsg('{who} played {card|a} to their {zone}, improving their sets: +{gain}.', pp)))
      : stacked ? logMsg('{who} played {card|a} to their {zone}, stacking {set|a}.', pp) : logMsg('{who} played {card|a} to their {zone}.', pp);
    const faceUp = isPublicZone(project, st, to);
    log(st, actor, 'play', played, { publicMsg: faceUp ? played : logMsg('{who} played a card to their {zone}.', { who, zone: zname }), data: { card: a.card, to, gain, combo: gain > 0 ? made?.label : undefined, stacked: !!stacked } });
    setsUsed(project, st, actor);
    return;
  }
  if (zone.owner && zone.owner !== actor && raidOf(project, st, a.card)?.zones?.includes(zone.defId) && !fromOwnGive) return raidApply(project, st, a, actor);
  if (zone.owner && zone.owner !== actor && zone.defId === S.giveZone) {
    const C = thiefC(project, st, actor);
    if (hasWalls(project, st, zone.owner)) throw new Error(`${player(st, zone.owner).name}'s ${zname} are protected by the Shield Spirit: no one can put cards into them or take sets from them.`);
    const loose = zoneTricks(project, st, to).lone; // stacked cards are safe
    const best = bestTrickWith(C, loose.map((u) => st.cards[u].defId), c.defId);
    const victim = player(st, zone.owner).name;
    if (!best && S.giveNeedsTrick !== false) throw new Error(`${name} does not complete a set with the unstacked cards in ${victim}'s ${zname} (stacked sets are safe).`);
    placeCard(project, st, a.card, to, { faceUp: true });
    if (!best) {
      const gp = { who, card: name, victim, zone: zname };
      log(st, actor, 'give', fromOwnGive ? logMsg("{who} put {card|a} in {victim}'s {zone} from their own.", gp) : logMsg("{who} put {card|a} in {victim}'s {zone}.", gp), { data: { card: a.card, to, from: fromOwnGive ? ownGive : `${actor}.hand` } });
    } else {
      const pool = loose.slice();
      const taken = [a.card];
      const need = best.defIds.slice();
      need.splice(need.indexOf(c.defId), 1);
      for (const d of need) taken.push(pool.splice(pool.findIndex((u) => st.cards[u].defId === d), 1)[0]);
      const dest = st.zones[`${actor}.${S.captureZone}`] ? `${actor}.${S.captureZone}` : handZ;
      const capZ = scoreZoneOf(project, st, dest);
      const before = capZ ? zoneTricks(project, st, dest).total : 0;
      for (const u of taken) placeCard(project, st, u, dest);
      const gain = capZ ? (zoneTricks(project, st, dest).total - before) * mult(capZ) : 0;
      const sp = { who, victim, set: best.label, cards: { and: [name] }, gain };
      log(st, actor, 'steal', gain > 0 ? logMsg("{who} completed {victim}'s {set} with {cards|a} and took it: +{gain}!", sp) : logMsg("{who} completed {victim}'s {set} with {cards|a} and took it!", sp),
        { data: { card: a.card, to, victim: zone.owner, cards: taken, combo: best.label, gain } });
    }
    setsUsed(project, st, actor);
    return;
  }
  const mine = scoreZones(project).map((z) => zoneDef(project, z.zone).name).join(' or ');
  throw new Error(`A card from your hand goes to your ${mine}${S.giveZone ? `, or into another player's ${zoneDef(project, S.giveZone)?.name} to complete a set` : ''}.`);
}

// Discards go on top of the face-up cards (marketDiscard), while there are any.
function marketDiscards(project, st) {
  const S = setsCfg(project);
  return !!S.marketDiscard && S.marketDiscard !== 'off' && !!st.zones[S.marketZone]?.cards.length;
}

// The cards under a face-up card follow it when it is swapped for another.
function movePile(st, from, to) {
  const P = st.hand?.piles;
  if (!P?.[from]) return;
  P[to] = P[from];
  delete P[from];
}

// After taking a covered card with under: 'later', its owner places the cards
// that were under it one at a time ({ type: 'placeUnder', card, to }), each
// into their hand or another zone they may take into. Nothing else can be
// done until they are all placed; then the gap is refilled and the take counts.
function placeUnder(project, st, a, actor) {
  const S = setsCfg(project);
  const H = st.hand;
  const why = placeProblem(project, st, a, actor);
  if (why) throw new Error(why);
  const P = H.placing;
  const dest = resolveZone(st, a.to, actor);
  placeCard(project, st, a.card, dest);
  P.cards = P.cards.filter((u) => u !== a.card);
  const pu = { who: player(st, actor).name, card: cardName(project, st, a.card), zone: zoneDef(project, st.zones[dest].defId)?.name };
  log(st, actor, 'placeUnder', st.zones[dest].defId === 'hand' ? logMsg('{who} put {card|a} into their hand.', pu) : logMsg('{who} put {card|a} into their {zone}.', pu), { data: { card: a.card, to: dest, with: P.at } });
  if (P.cards.length) { setsRescore(project, st); return; }
  H.placing = null;
  const deck = st.zones[S.drawZone];
  const top = deck?.cards[deck.cards.length - 1];
  if (top) placeCard(project, st, top, S.marketZone, { faceUp: true, position: P.index });
  setsUsed(project, st, actor);
}

function placeProblem(project, st, a, actor) {
  const S = setsCfg(project);
  const P = st.hand?.placing;
  if (!P) return a.type === 'placeUnder' ? 'There are no cards from under a face-up card to place.' : null;
  const rest = (P.cards || []).map((u) => cardName(project, st, u)).join(', ');
  if (a.type !== 'placeUnder') return `First put the card${P.cards.length === 1 ? '' : 's'} you took from under ${cardName(project, st, P.at)} (${rest}) into your ${(S.takeTo || []).map((z) => zoneDef(project, z)?.name).join(' or ')}.`;
  if (actor !== P.pid) return `It is ${player(st, P.pid).name}'s turn.`;
  if (!P.cards.includes(a.card)) return `Place one of the cards from under ${cardName(project, st, P.at)}: ${rest}.`;
  const dest = resolveZone(st, a.to, actor);
  if (!dest || st.zones[dest]?.owner !== actor || !(S.takeTo || []).includes(st.zones[dest].defId)) return `It goes into your ${(S.takeTo || []).map((z) => zoneDef(project, z)?.name).join(' or ')}.`;
  return null;
}

function setsUsed(project, st, actor) {
  const S = setsCfg(project);
  const H = st.hand;
  H.actionsUsed++;
  setsRescore(project, st);
  noteEmptyPile(project, st);
  if (H.actionsUsed < actionsOf(project, st, actor)) return;
  const limit = Number(S.handLimit) || 0;
  const n = st.zones[`${actor}.hand`].cards.length;
  if (limit && n > limit) {
    H.discarding = true;
    log(st, actor, 'turn', logMsgN(n, '{who} has {n} card and must discard {extra}.', '{who} has {n} cards and must discard {extra}.', { who: player(st, actor).name, extra: n - limit }));
    return;
  }
  setsTurnEnd(project, st, actor);
}

// The end of a turn, after any discards: move sets over a zone's set limit, then pass.
function setsTurnEnd(project, st, actor) {
  const H = st.hand;
  const zid = overSetLimit(project, st, actor);
  if (zid) {
    H.retiring = zid;
    const S = setsCfg(project);
    log(st, actor, 'turn', logMsgN(Number(S.setLimits[st.zones[zid].defId]), '{who} has more than {n} set in their {zone} and must move one to their {to}.', '{who} has more than {n} sets in their {zone} and must move one to their {to}.', { who: player(st, actor).name, zone: zoneDef(project, st.zones[zid].defId)?.name, to: zoneDef(project, S.captureZone)?.name }));
    return;
  }
  H.retiring = null;
  setsAdvance(project, st);
}

const sameCards = (a, b) => a.length === b.length && a.every((u) => b.includes(u));

function retireProblem(project, st, pid, cards) {
  const H = st.hand;
  if (!H.retiring) return 'You only move a set when you have too many at the end of your turn.';
  if (st.zones[H.retiring].owner !== pid) return 'Move one of your own sets.';
  if (!Array.isArray(cards) || !zoneTricks(project, st, H.retiring).tricks.some((t) => sameCards(t.cards, cards))) return `Choose one whole set from your ${zoneDef(project, st.zones[H.retiring].defId)?.name}.`;
  return null;
}

function noteEmptyPile(project, st) {
  const S = setsCfg(project);
  const H = st.hand;
  const deck = st.zones[S.drawZone];
  if (!deck || deck.cards.length || H.lastSeat != null || S.endWhenEmpty === 'off') return;
  if (S.endWhenEmpty === 'now') {
    H.lastSeat = st.turn.active;
    log(st, 'system', 'final', logMsg('The {deck} is empty: the game ends after this turn.', { deck: deck.name }));
    return;
  }
  if (S.endWhenEmpty === 'lastTurn') {
    // This turn finishes; then every player has one last full turn, ending
    // with the one who took the last card.
    H.lastSeat = st.turn.active;
    H.lastLap = true;
    H.emptyTurn = st.turn.number;
    const next = st.players[nextSeat(project, st, st.turn.active)];
    log(st, 'system', 'final', logMsg('The {deck} is empty! Everyone gets one last turn, starting with {first} and ending with {last}.', { deck: deck.name, first: next.name, last: activePlayer(st).name }));
    return;
  }
  H.lastSeat = nextSeat(project, st, H.firstSeat, -1);
  const last = st.players[H.lastSeat];
  log(st, 'system', 'final', last.id === activePlayer(st).id ? logMsg('The {deck} is empty! This is the last turn, so everyone has the same number of turns.', { deck: deck.name }) : logMsg('The {deck} is empty! Play goes on until {last} has had a turn, so everyone has the same number of turns.', { deck: deck.name, last: last.name }));
}

// marketRamp: the face-up row is dealt in full but face down; in the first
// round only as many are face up as the turn number (1 for the first player,
// then 2, 3...) until all are. A face-down card can still be taken (blind);
// a card taken is replaced the same way up, face up or face down.
function rampMarket(project, st) {
  const S = setsCfg(project);
  const H = st.hand;
  const market = st.zones[S.marketZone];
  const deck = st.zones[S.drawZone];
  if (!H.marketFull || !market) return;
  while (market.cards.length < H.marketFull && deck?.cards.length) placeCard(project, st, deck.cards.at(-1), S.marketZone, { faceUp: false });
  const target = Math.min(H.marketFull, st.turn.number);
  const up = () => market.cards.filter((u) => st.cards[u].faceUp).length;
  const turned = [];
  for (const u of market.cards) {
    if (up() >= target) break;
    if (!st.cards[u].faceUp) { st.cards[u].faceUp = true; turned.push(u); }
  }
  if (turned.length) log(st, 'system', 'refill', logMsgN(turned.length, 'A card is turned face up: {cards} ({up} of {of} face up).', '{n} cards are turned face up: {cards} ({up} of {of} face up).', { cards: turned.map((u) => cardName(project, st, u)), up: up(), of: market.cards.length }), { data: { turned } });
  if (target >= H.marketFull) {
    for (const u of market.cards) st.cards[u].faceUp = true; // full: the ramp is over
    H.marketFull = 0;
  }
}

function setsAdvance(project, st) {
  const H = st.hand;
  snapshotTimeline(st);
  if (H.lastSeat != null && st.turn.active === H.lastSeat) {
    if (H.lastLap) H.lastLap = false; // the deck ran out this turn: everyone gets one more
    else {
      setsFinish(project, st, `the ${st.zones[setsCfg(project).drawZone]?.name || 'draw pile'} ran out`, logMsg('The {deck} ran out', { deck: st.zones[setsCfg(project).drawZone]?.name || 'draw pile' }));
      return;
    }
  }
  for (const r of automation(project).endWhen || []) {
    if (r.at !== 'turnEnd' || !r.expr) continue;
    const hit = st.players.some((p) => { try { return runExpr(r.expr, formulaScope(project, st, p.id)); } catch { return false; } });
    if (hit) { setsFinish(project, st, r.label || r.expr); return; }
  }
  H.actionsUsed = 0;
  H.zonePlays = {};
  H.discarding = false;
  st.turn.active = nextSeat(project, st, st.turn.active);
  if (st.turn.active === H.firstSeat) villageVote(project, st);
  st.turn.number++;
  log(st, 'system', 'turn', lastTurnFor(project, st) ? logMsg('Turn {n}: {who} - their last turn.', { n: st.turn.number, who: activePlayer(st).name }) : logMsg('Turn {n}: {who}.', { n: st.turn.number, who: activePlayer(st).name }));
  if (H.marketFull) rampMarket(project, st);
}

// Is this the active player's last turn (the draw pile has run out)?
export function lastTurnFor(project, st) {
  const H = st.hand;
  if (!isSets(project) || !H || H.lastSeat == null || st.status !== 'playing') return false;
  if (setsCfg(project).endWhenEmpty === 'lastTurn') return st.turn.number > H.emptyTurn;
  return true;
}

// Could the draw pile run out before this player's next turn, so that this
// turn is their last? Each card taken from the face-up cards draws one from
// the pile to refill the gap, so the most it can lose is one card per action
// left: this player's actions left this turn, then every action of each
// player still to play before the game would end (a Panic Spirit has 3).
// 'possible' when that many takes would empty it; 'likely' when even the
// usual rate would (about 3 takes in 4 actions in bot games). null when it
// can't run out in time, or is already empty (lastTurnFor says so then).
export function lastTurnRisk(project, st, pid) {
  const H = st.hand;
  const S = setsCfg(project);
  if (!isSets(project) || !H || st.status !== 'playing' || H.lastSeat != null) return null;
  if (!['round', 'now'].includes(S.endWhenEmpty)) return null;
  const left = st.zones[S.drawZone]?.cards.length || 0;
  const seat = st.players.findIndex((x) => x.id === pid);
  if (!left || seat < 0 || st.turn.active !== seat) return null; // asked on your own turn
  // The other turns in which the pile running out still ends the game before
  // this player plays again: the rest of the round, or (the game ends at
  // once) every other player's next turn.
  const others = [];
  if (S.endWhenEmpty === 'round') {
    const lastSeat = nextSeat(project, st, H.firstSeat, -1);
    for (let x = seat; x !== lastSeat; ) { x = nextSeat(project, st, x); others.push(x); }
  } else {
    for (let x = nextSeat(project, st, seat); x !== seat; x = nextSeat(project, st, x)) others.push(x);
  }
  const mine = Math.max(0, actionsOf(project, st, pid) - (H.actionsUsed || 0));
  const theirs = others.map((x) => actionsOf(project, st, st.players[x].id));
  const most = mine + theirs.reduce((a, b) => a + b, 0);
  if (left > most) return null;
  const usual = 0.75 * most;
  return { level: left <= usual ? 'likely' : 'possible', left, turns: others.length + 1, most };
}

// The end of a round: the Day leader's best Day set is moved to their Night.
function villageVote(project, st) {
  const S = setsCfg(project);
  if (S.vote !== 'night' || !S.giveZone || !S.captureZone) return;
  const day = st.players.map((p) => ({ p, zid: `${p.id}.${S.giveZone}` })).filter((x) => st.zones[x.zid]).map((x) => ({ ...x, t: zoneTricks(project, st, x.zid) }));
  const top = Math.max(0, ...day.map((x) => x.t.total));
  const leaders = day.filter((x) => x.t.total === top);
  if (!top || leaders.length !== 1) return; // a tie: the village cannot agree
  const { p, zid, t } = leaders[0];
  const set = t.tricks.slice().sort((a, b) => b.points - a.points)[0];
  const dest = `${p.id}.${S.captureZone}`;
  if (!set || !st.zones[dest]) return;
  for (const u of set.cards) placeCard(project, st, u, dest);
  if (st.stacks?.[zid]) st.stacks[zid] = st.stacks[zid].filter((g) => !g.some((u) => set.cards.includes(u)));
  log(st, 'system', 'nightfall', logMsg('The village vote: {who} leads the Day, so their {set} ({cards}) is driven into the {zone}.', { who: p.name, set: set.label, cards: set.cards.map((u) => cardName(project, st, u)), zone: zoneDef(project, st.zones[dest].defId)?.name || 'night' }),
    { data: { owner: p.id, combo: set.label, cards: set.cards.slice(), from: zid, to: dest, vote: true } });
  setsRescore(project, st);
}

// reasonMsg: the reason as a message (st.result.reasonMsg), for the player view.
function setsFinish(project, st, reason, reasonMsg = null) {
  const S = setsCfg(project);
  const secret = scoreZones(project).filter((z) => z.secret).map((z) => z.zone);
  st.revealed = secret;
  for (const c of Object.values(st.cards)) if (secret.includes(st.zones[c.zone].defId)) c.faceUp = true;
  const before = Object.fromEntries(st.players.map((p) => [p.id, { ...p.counters }]));
  setsRescore(project, st, true);
  if (secret.length) log(st, 'system', 'hand', logMsg('Dawn breaks: the face-down {zones} are revealed.', { zones: { and: secret.map((z) => zoneDef(project, z).name) } }));
  const scoreLines = st.players.map((p) => {
    const b = setsBreakdown(project, st, p.id);
    const parts = b.zones.map((z) => `${z.name} ${z.raw}${z.multiplier !== 1 ? ` ×${z.multiplier} = ${z.points}` : ''}${z.tricks.length ? ` (${z.tricks.map((t) => t.label).join(', ')})` : ''}`);
    const line = `${p.name}: ${parts.join('; ')} → ${b.total} points.`;
    log(st, 'system', 'score', line);
    return line;
  });
  const c = S.counter;
  const best = Math.max(...st.players.map((p) => p.counters[c] ?? 0));
  const winners = st.players.filter((p) => (p.counters[c] ?? 0) === best).map((p) => p.id);
  st.lastHand = {
    number: 1,
    summary: `Game over - ${reason}.`,
    winner: null,
    scoreLines,
    tricks: null,
    changes: st.players.map((p) => ({ id: p.id, name: p.name, deltas: Object.fromEntries(Object.keys(p.counters).map((k) => [k, p.counters[k] - (before[p.id][k] ?? 0)])), totals: { ...p.counters } })),
  };
  snapshotTimeline(st);
  finishGame(st, winners, reason.charAt(0).toUpperCase() + reason.slice(1), 'system');
  if (reasonMsg) st.result.reasonMsg = reasonMsg;
}

// An option (or a reason, or the summary) as a logMsg: its English label, and
// the message for the player view.
const labelled = (o, m) => ({ ...o, label: english(m), msg: m });

function setsLegal(project, st, pid, out) {
  const S = setsCfg(project);
  // (out.cardsMsg[u] / out.summaryMsg: the reasons and summary as messages.)
  out.cardsMsg = {};
  const why = (u, m) => { out.cards[u] = english(m); out.cardsMsg[u] = m; };
  const sum = (m) => { out.summary = english(m); out.summaryMsg = m; };
  const zoneOr = (zs) => ({ or: zs.map((z) => (z === 'hand' ? 'hand' : zoneDef(project, z)?.name)) });
  const H = st.hand;
  const C = thiefC(project, st, pid); // completing other players' sets uses your own rules
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  const limit = Number(S.handLimit) || 0;
  const nm = (u) => cardName(project, st, u);
  const discardZ = resolveZone(st, S.discardZone, pid);
  out.options = [];
  out.lastTurn = lastTurnFor(project, st);
  out.lastTurnRisk = out.lastTurn ? null : lastTurnRisk(project, st, pid);
  out.actionsLeft = Math.max(0, actionsOf(project, st, pid) - H.actionsUsed);
  out.actionsPerTurn = actionsOf(project, st, pid);
  out.discarding = !!H.discarding;
  out.handLimit = limit;
  out.target = null;
  // Stacking is free and allowed at any point of your turn.
  for (const s of scoreZones(project)) {
    const zid = `${pid}.${s.zone}`;
    if (!st.zones[zid] || !canStack(project, st, zid)) continue;
    const zname = zoneDef(project, s.zone).name;
    for (const t of zoneTricks(project, st, zid).tricks.filter((x) => !x.stacked)) {
      out.options.push(labelled({ kind: 'stack', zone: zid, cards: t.cards, gain: 0, action: { type: 'stack', cards: t.cards } }, logMsg('Stack the {set} in your {zone} ({cards}) so it cannot be taken', { set: t.label, zone: zname, cards: t.cards.map(nm) })));
    }
  }
  out.canStack = out.options.some((o) => o.kind === 'stack');
  if (H.placing?.pid === pid) {
    out.options = [];
    out.canStack = false;
    out.placing = H.placing.cards.slice();
    for (const u of hand) why(u, logMsgN(H.placing.cards.length, 'First put the card from under {under} into your {zones}.', 'First put the cards from under {under} into your {zones}.', { under: nm(H.placing.at), zones: zoneOr(S.takeTo || []) }));
    for (const u of H.placing.cards) {
      for (const z of S.takeTo || []) {
        const zid = `${pid}.${z}`;
        if (!st.zones[zid]) continue;
        out.options.push(labelled({ kind: 'place', card: u, to: zid, gain: 0, action: { type: 'placeUnder', card: u, to: zid } }, z === 'hand' ? logMsg('Put {card} into your hand', { card: nm(u) }) : logMsg('Put {card} into your {zone}', { card: nm(u), zone: zoneDef(project, z)?.name })));
      }
    }
    sum(logMsgN(H.placing.cards.length, 'Now put the card from under {under} ({cards}) into your {zones}, one at a time.', 'Now put the cards from under {under} ({cards}) into your {zones}, one at a time.', { under: nm(H.placing.at), cards: H.placing.cards.map(nm), zones: zoneOr(S.takeTo || []) }));
    return out;
  }
  if (H.retiring && !H.discarding) {
    const zname = zoneDef(project, st.zones[H.retiring].defId)?.name;
    const dest = zoneDef(project, S.captureZone)?.name;
    out.retiring = H.retiring;
    for (const t of zoneTricks(project, st, H.retiring).tricks) {
      out.options.push(labelled({ kind: 'retire', cards: t.cards, combo: t.label, points: t.points, action: { type: 'retire', cards: t.cards } }, logMsg('Move your {set} ({cards}) to your {zone}', { set: t.label, cards: t.cards.map(nm), zone: dest })));
    }
    sum(logMsgN(Number(S.setLimits[st.zones[H.retiring].defId]), 'You may keep only {n} set in your {zone}: move one to your {to}.', 'You may keep only {n} sets in your {zone}: move one to your {to}.', { zone: zname, to: dest }));
    return out;
  }
  if (H.discarding) {
    const onto = marketDiscards(project, st) ? st.zones[S.marketZone].cards.filter((m) => st.cards[m].faceUp !== false) : null;
    for (const u of hand) {
      out.cards[u] = '';
      out.legal.push(u);
      if (onto) for (const m of onto) out.options.push(labelled({ kind: 'discard', card: u, to: S.marketZone, onto: m, action: { type: 'move', card: u, to: S.marketZone, onto: m } }, logMsg('Discard {card} on top of {onto}', { card: nm(u), onto: nm(m) })));
      else out.options.push(labelled({ kind: 'discard', card: u, to: discardZ, action: { type: 'move', card: u, to: discardZ } }, logMsg('Discard {card}', { card: nm(u) })));
    }
    sum(logMsgN(hand.length, 'You have {n} card: discard {extra} to get down to {limit}.', 'You have {n} cards: discard {extra} to get down to {limit}.', { extra: hand.length - limit, limit }));
    return out;
  }
  out.canPass = true;
  if (!out.actionsLeft) {
    for (const u of hand) why(u, logMsg('No actions left this turn.'));
    out.options.push(labelled({ kind: 'end', action: { type: 'endTurn' } }, logMsg('End your turn')));
    sum(logMsg('No actions left: end your turn.'));
    return out;
  }
  const deck = st.zones[S.drawZone];
  out.canDraw = S.draw !== false && !!deck?.cards.length;
  if (out.canDraw) out.options.push(labelled({ kind: 'draw', action: { type: 'draw' }, gain: 0 }, logMsg('Draw a card from the {deck}', { deck: deck.name })));
  const market = st.zones[S.marketZone]?.cards || [];
  const shown = market.filter((m) => st.cards[m].faceUp !== false); // face-down ones can only be taken
  const marketName = st.zones[S.marketZone]?.name || 'market';
  const own = scoreZones(project).map((s) => ({ s, zid: `${pid}.${s.zone}` })).filter((x) => st.zones[x.zid]);
  const ownBase = own.map((x) => zoneTricks(project, st, x.zid).total);
  const ownLone = own.map((x) => zoneTricks(project, st, x.zid).lone.map((u) => st.cards[u].defId));
  const giveName = zoneDef(project, S.giveZone)?.name || '';
  const capZ = scoreZones(project).find((z) => z.zone === S.captureZone);
  const opps = S.giveZone ? st.players.filter((o) => o.id !== pid && !hasWalls(project, st, o.id)).map((o) => ({ o, zid: `${o.id}.${S.giveZone}` })).filter((x) => st.zones[x.zid]) : [];
  const oppLone = opps.map((x) => zoneTricks(project, st, x.zid).lone); // stacked cards are safe (opps has no walled zones)
  const oppLoose = oppLone.map((l) => l.map((u) => st.cards[u].defId));
  // Card u into each other player's give zone: the set it completes there (the
  // most valuable) and the cards that would be taken, or just a gift.
  const giveOptions = (u, what) => {
    const d = st.cards[u].defId;
    if (!what && raidOf(project, st, u)?.zones?.includes(S.giveZone)) return; // a raider into a Day is a raid (raidOptions)
    opps.forEach((x, i) => {
      const best = bestTrickWith(C, oppLoose[i], d);
      if (!best && S.giveNeedsTrick !== false) return;
      let taking = null;
      let gain = 0;
      if (best) {
        const pool = oppLone[i].slice();
        const need = best.defIds.slice();
        need.splice(need.indexOf(d), 1);
        taking = need.map((n) => pool.splice(pool.findIndex((v) => st.cards[v].defId === n), 1)[0]);
        const base = S.cardsScore ? best.defIds.reduce((a, n) => a + (C.wild.has(n) ? 0 : C.values[n] || 0), 0) : 0;
        gain = (best.points + base) * mult(capZ);
      }
      const gp = { who: x.o.name, set: best?.label, zone: giveName, gain, card: what ? nm(u) : null, from: giveName };
      out.options.push(labelled({
        kind: 'give', card: u, cards: [u], combo: best?.label, to: x.zid, victim: x.o.id, gain, taking,
        action: { type: 'move', card: u, to: x.zid },
      }, best ? (what ? logMsg("Put your {card} from your {from} into {who}'s {zone} to complete {set|a} and take it (+{gain})", gp) : logMsg("Complete {who}'s {set} and take it (+{gain})", gp))
        : what ? logMsg("Put your {card} from your {from} into {who}'s {zone} (no set yet - it stays there as their lone card)", gp) : logMsg("Put it into {who}'s {zone} (no set yet - it stays there as their lone card)", gp)));
    });
  };
  // A raider (the Piper, the Robber) into another player's zone: in one
  // everyone can see, one option per set it could take; in a hidden one, one
  // option (what it takes is picked at random).
  const raidOptions = (u) => {
    const R = raidOf(project, st, u);
    if (!R) return;
    for (const o of st.players) {
      if (o.id === pid) continue;
      for (const z of R.zones || []) {
        const zid = `${o.id}.${z}`;
        if (!st.zones[zid] || raidProblem(project, st, pid, u, zid)) continue;
        const rp = { card: nm(u), who: o.name, zone: zoneDef(project, z)?.name };
        if (!isPublicZone(project, st, zid)) {
          out.options.push(labelled({ kind: 'raid', card: u, to: zid, victim: o.id, hidden: true, gain: 0, action: { type: 'move', card: u, to: zid } },
            R.take === 'set' ? logMsg("Play {card|a} into {who}'s {zone}: lead away one of their sets of {n} or more cards, if they have one", { ...rp, n: Number(R.min) || 1 }) : logMsg("Play {card|a} into {who}'s {zone}: take one of their lone cards, if they have one", rp)));
          continue;
        }
        for (const tg of raidTargets(project, st, R, zid)) {
          const gain = (matchGroup(C, tg.cards.map((v) => st.cards[v].defId))?.points || 0) * mult(capZ);
          out.options.push(labelled({ kind: 'raid', card: u, to: zid, victim: o.id, taking: tg.cards, combo: tg.label, gain, action: { type: 'move', card: u, to: zid, target: tg.cards } },
            R.ward ? logMsg("Play {card|a} into {who}'s {zone} and lead away their {set} (+{gain}, unless they give up {ward|a} instead)", { ...rp, set: tg.label, gain, ward: project.cards.find((c) => c.id === R.ward)?.name || R.ward })
              : logMsg("Play {card|a} into {who}'s {zone} and lead away their {set} (+{gain})", { ...rp, set: tg.label, gain })));
        }
      }
    }
  };
  for (const u of hand) {
    out.cards[u] = '';
    out.legal.push(u);
    const d = st.cards[u].defId;
    own.forEach((x, i) => {
      const zname = zoneDef(project, x.s.zone).name;
      const cap = zoneLimit(project, st, x.zid);
      if (cap && zonePlays(st, x.zid) >= cap) return; // already played the most allowed there this turn
      const up = isPublicZone(project, st, x.zid);
      const gain = (zonePointsIf(project, st, x.zid, d) - ownBase[i]) * mult(x.s);
      const stackAs = canStack(project, st, x.zid) && !locking(project, st, x.zid) ? bestTrickWith(setsC(project, st, x.zid), ownLone[i], d) : null;
      if (stackAs) {
        const g = (zonePointsIf(project, st, x.zid, d, stackAs) - ownBase[i]) * mult(x.s);
        const sp = { zone: zname, set: stackAs.label, gain: g };
        out.options.push(labelled({ kind: 'play', card: u, to: x.zid, gain: g, stack: true, action: { type: 'move', card: u, to: x.zid, stack: true } }, g > 0 ? logMsg('Play to your {zone} and stack the {set} (safe): +{gain}', sp) : logMsg('Play to your {zone} and stack the {set} (safe)', sp)));
      }
      const pp = { zone: zname, gain };
      const pm = up
        ? (stackAs ? (gain > 0 ? logMsg('Play to your {zone} without stacking - completes a set: +{gain}', pp) : logMsg('Play to your {zone} without stacking', pp)) : (gain > 0 ? logMsg('Play to your {zone} - completes a set: +{gain}', pp) : logMsg('Play to your {zone}', pp)))
        : (gain > 0 ? logMsg('Play to your {zone} (face down) - completes a set: +{gain}', pp) : logMsg('Play to your {zone} (face down)', pp));
      out.options.push(labelled({ kind: 'play', card: u, to: x.zid, gain, action: { type: 'move', card: u, to: x.zid } }, pm));
    });
    if ((S.giveFrom || ['hand']).includes('hand')) giveOptions(u);
    raidOptions(u);
    if (S.swap !== false) for (const m of shown) out.options.push(labelled({ kind: 'swap', card: u, with: m, gain: 0, action: { type: 'swap', card: u, with: m } }, logMsg('Swap for {card} ({market})', { card: nm(m), market: marketName })));
    if (S.swap !== false) for (const z of S.swapTo || []) {
      const zid = `${pid}.${z}`;
      if (!st.zones[zid]) continue;
      for (const m of shown) out.options.push(labelled({ kind: 'swap', card: u, with: m, to: zid, gain: 0, action: { type: 'swap', card: u, with: m, to: zid } }, logMsg('Swap for {card} ({market}) and put it straight into your {zone}', { card: nm(m), market: marketName, zone: zoneDef(project, z)?.name })));
    }
  }
  for (const z of S.takeTo || []) {
    const zid = `${pid}.${z}`;
    if (!st.zones[zid]) continue;
    const toHand = z === 'hand';
    const tp = (card) => ({ card, market: marketName, zone: zoneDef(project, z)?.name, deck: st.zones[S.drawZone]?.name });
    for (const m of market) {
      const blind = st.cards[m].faceUp === false;
      const tm = blind ? (toHand ? logMsg('Take a face-down card from the {market} into your hand', tp()) : logMsg('Take a face-down card from the {market} straight into your {zone}', tp()))
        : toHand ? logMsg('Take {card} from the {market} into your hand', tp(nm(m))) : logMsg('Take {card} from the {market} straight into your {zone}', tp(nm(m)));
      out.options.push(labelled({ kind: 'take', with: m, to: zid, gain: 0, blind: blind || undefined, action: { type: 'take', with: m, to: zid } }, tm));
    }
    const top = reserveTake(project, st, pid);
    if (top) out.options.push(labelled({ kind: 'take', with: top, to: zid, gain: 0, reserve: true, action: { type: 'take', with: top, to: zid } }, toHand ? logMsg('Take {card} from the top of the {deck} into your hand', tp(nm(top))) : logMsg('Take {card} from the top of the {deck} straight into your {zone}', tp(nm(top)))));
  }
  // Discards on the face-up cards ('all'): the cards under one are taken with
  // it, each into your hand or another zone you may take into (up to 3 under
  // it are split every way; deeper piles go all one way).
  const dests = (S.takeTo || []).map((z) => `${pid}.${z}`).filter((zid) => st.zones[zid]);
  const where = (zid) => (st.zones[zid].defId === 'hand' ? 'hand' : zoneDef(project, st.zones[zid].defId)?.name);
  if (S.marketDiscard === 'all' && dests.length > 1) {
    for (const m of market) {
      const under = H.piles?.[m] || [];
      if (!under.length || under.length > 3) continue;
      for (const zid of dests) {
        let splits = [[]];
        for (let i = 0; i < under.length; i++) splits = splits.flatMap((sp) => dests.map((d) => [...sp, d]));
        for (const sp of splits) {
          if (sp.every((d) => d === zid)) continue; // the plain take above
          const map = Object.fromEntries(under.map((u, i) => [u, sp[i]]));
          out.options.push(labelled({ kind: 'take', with: m, to: zid, under: map, gain: 0, action: { type: 'take', with: m, to: zid, under: map } }, logMsg('Take {card} ({zone}) with {cards}', { card: nm(m), zone: where(zid), cards: under.map((u, i) => [nm(u), where(sp[i])]) })));
        }
      }
    }
  }
  // Say what comes with a covered card.
  for (const o of out.options) {
    const under = o.kind === 'take' && !o.under && H.piles?.[o.with];
    if (!under?.length) continue;
    const m = S.marketDiscard === 'reveal' ? logMsg('{take}, uncovering {card}', { take: o.msg, card: nm(under.at(-1)) })
      : o.to.endsWith('.hand') ? logMsg('{take} with {cards} (all into your hand)', { take: o.msg, cards: under.map(nm) }) : logMsg('{take} with {cards} (all to your {zone})', { take: o.msg, cards: under.map(nm), zone: where(o.to) });
    Object.assign(o, { label: english(m), msg: m });
  }
  // Your own lone cards in the give zone can be put into another player's too.
  const ownGiveZ = S.giveZone ? `${pid}.${S.giveZone}` : null;
  if (ownGiveZ && st.zones[ownGiveZ] && (S.giveFrom || ['hand']).includes(S.giveZone)) {
    for (const u of zoneTricks(project, st, ownGiveZ).lone) giveOptions(u, true);
  }
  // Steals that need more than one card (one action per card). Single-card
  // steals are the 'give' options above.
  for (const ch of stealChoices(project, st, pid, out.actionsLeft).filter((x) => x.cards.length > 1)) {
    const vname = player(st, ch.victim).name;
    out.options.push(labelled({
      kind: 'steal', cards: ch.cards, combo: ch.best.label, to: ch.to, victim: ch.victim, gain: ch.gain,
      action: { type: 'steal', cards: ch.cards, to: ch.to },
    }, logMsgN(ch.cards.length, "Put {cards} into {who}'s {zone} to complete their {set} and take it (+{gain}, {n} action)", "Put {cards} into {who}'s {zone} to complete their {set} and take it (+{gain}, {n} actions)", { cards: { plus: ch.cards.map(nm) }, who: vname, zone: giveName, set: ch.best.label, gain: ch.gain })));
  }
  out.options.push(labelled({ kind: 'end', action: { type: 'endTurn' } }, logMsg('End your turn now')));
  const takes = out.options.filter((o) => o.kind === 'take');
  const takeZones = [...new Set(takes.filter((o) => st.zones[o.to]?.defId !== 'hand').map((o) => zoneDef(project, st.zones[o.to].defId)?.name))];
  const can = [out.canDraw ? logMsg('draw a card') : null,
    takes.length ? (takeZones.length ? logMsg('take one of the {market} (into your hand, or straight to your {zones})', { market: marketName, zones: { or: takeZones } }) : logMsg('take one of the {market}', { market: marketName })) : null,
    market.length && out.options.some((o) => o.kind === 'swap') ? logMsg('swap a card with one of the {market}', { market: marketName }) : null, hand.length ? logMsg('play a card to your sets') : null,
    out.options.some((o) => o.kind === 'give' || o.kind === 'steal') ? logMsg("complete a set in another player's zone and take it") : null,
    out.options.some((o) => o.kind === 'raid') ? logMsg('play {cards} into another player\'s sets to take from them', { cards: { or: [...new Set(out.options.filter((o) => o.kind === 'raid').map((o) => nm(o.card)))] } }) : null].filter(Boolean);
  sum(logMsgN(out.actionsLeft, '{n} action left: {can}.', '{n} actions left: {can}.', { can }));
  return out;
}

function checkSets(project, st, action, actor) {
  const S = setsCfg(project);
  const active = activePlayer(st);
  const W = st.hand?.ward;
  if (action.type === 'ward') {
    if (!W) return 'There is nothing to decide.';
    if (actor !== W.victim) return `It is for ${player(st, W.victim).name} to decide.`;
    return action.give && !W.wards.includes(action.give) ? 'Choose one of the cards you could give up, or none.' : null;
  }
  if (W && ['move', 'draw', 'swap', 'take', 'placeUnder', 'endTurn', 'stack', 'arrange', 'steal', 'retire'].includes(action.type)) return `Waiting for ${player(st, W.victim).name} to decide.`;
  if (['move', 'draw', 'swap', 'take', 'placeUnder', 'endTurn', 'stack', 'arrange', 'steal', 'retire'].includes(action.type) && actor !== active.id) return `It is ${active.name}'s turn, not ${player(st, actor).name}'s.`;
  if (action.type === 'stack') return stackProblem(project, st, actor, action.cards);
  if (action.type === 'arrange') return arrangeProblem(project, st, actor, resolveZone(st, action.zone, actor), action.groups);
  if (action.type === 'steal') return stealPlan(project, st, actor, action.cards, resolveZone(st, action.to, actor)).error || null;
  if (action.type === 'retire') return retireProblem(project, st, actor, action.cards);
  if (st.hand?.placing || action.type === 'placeUnder') return placeProblem(project, st, action, actor);
  if (st.hand?.retiring && action.type !== 'counter') return `Move one of your sets to your ${zoneDef(project, setsCfg(project).captureZone)?.name || 'Night'} first.`;
  const lm = legalMoves(project, st, actor);
  switch (action.type) {
    case 'draw':
      return lm.discarding ? `Discard down to ${lm.handLimit} cards first.` : !lm.actionsLeft ? 'You have no actions left - end your turn.' : S.draw === false ? 'Take one of the face-up cards instead: there is no drawing from the pile in this game.' : !lm.canDraw ? 'The draw pile is empty.' : null;
    case 'swap':
    case 'move': {
      const to = action.type === 'move' ? resolveZone(st, action.to, actor) : null;
      const swapTo = action.type === 'swap' && action.to ? resolveZone(st, action.to, actor) : undefined;
      const ok = lm.options.some((o) => o.action.type === action.type && o.action.card === action.card && (action.type === 'swap' ? o.action.with === action.with && o.action.to === swapTo : o.action.to === to && o.action.onto === action.onto));
      if (ok) return null;
      if (lm.discarding) return marketDiscards(project, st) ? `Discard down to ${lm.handLimit} cards first: put a card from your hand on top of one of the face-up cards.` : `Discard down to ${lm.handLimit} cards first: move a card from your hand to the ${st.zones[S.discardZone]?.name || 'discard pile'}.`;
      if (!lm.actionsLeft) return 'You have no actions left - end your turn.';
      const c = st.cards[action.card];
      if (!c || c.zone !== `${actor}.hand`) return 'Use a card from your own hand.';
      if (action.type === 'swap') return `Swap it for one of the face-up cards in the ${st.zones[S.marketZone]?.name || 'market'}.`;
      const z = to && st.zones[to];
      if (z?.owner && z.owner !== actor && z.defId === S.giveZone && hasWalls(project, st, z.owner)) return `${player(st, z.owner).name}'s ${zoneDef(project, z.defId).name} are protected by the Shield Spirit: no one can put cards into them, so no set can be taken from them.`;
      if (z?.owner && z.owner !== actor && z.defId === S.giveZone) return `${cardName(project, st, action.card)} does not complete a set with the unstacked cards in ${player(st, z.owner).name}'s ${zoneDef(project, z.defId).name} (stacked sets are safe).`;
      if (to === resolveZone(st, S.discardZone, actor)) return `You only discard when you have more than ${lm.handLimit} cards at the end of your turn.`;
      const cap = z?.owner === actor ? zoneLimit(project, st, to) : 0;
      if (cap && zonePlays(st, to) >= cap) return `You can play only ${cap} card${cap === 1 ? '' : 's'} a turn to your ${zoneDef(project, z.defId)?.name || 'zone'}.`;
      return `Play it to your own ${scoreZones(project).map((x) => zoneDef(project, x.zone).name).join(' or ')}, swap it, or use it to complete a set in another player's ${zoneDef(project, S.giveZone)?.name || 'zone'}.`;
    }
    case 'take': {
      const to = resolveZone(st, action.to, actor);
      if (lm.options.some((o) => o.kind === 'take' && o.action.with === action.with && o.action.to === to)) return null;
      return lm.discarding ? 'Discard first.' : !lm.actionsLeft ? 'You have no actions left - end your turn.' : `You can take a face-up card without a swap only into your ${(S.takeTo || []).map((z) => zoneDef(project, z)?.name).join(' or ') || '(not allowed in this game)'}.`;
    }
    case 'endTurn': return null;
    case 'flip': case 'shuffle': case 'phase': return `"${action.type}" is not part of this game.`;
    case 'counter': return automation(project).autoScore ? 'Scoring is automatic in this game.' : null;
    default: return null;
  }
}

// The quick bot for set-collection games: it looks up to two actions ahead
// and scores each position by its points, the sets its cards could still make
// and the risk of leaving lone cards where other players can take them.
// Returns the actions for the rest of the turn, stopping after a blind draw
// (the drawn card is not known until it is drawn).
// style: 'standard' (the quick bot) or 'spoiler' (the same, plus the
// spoiling tactics in spoilerValue). Both bank valuable cards in the safe
// zone to finish their sets later (bankValue); '+nobank' turns that off.
// 'bold' is the spoiler bot taking more risks in the Day: lone Day cards it
// holds a spare of in hand (so it can still finish the set if one is taken,
// e.g. two Villagers down and more in hand for a Bloodlust) count as half the
// risk. Rewarding slow Day sets as well (0.8 a turn, not 0.55) cost it about
// 7 points a game in a first test, so it does not.
export function setsBotTurn(project, st, pid, style = 'standard') {
  const W = st.hand?.ward;
  if (W) return W.victim === pid ? [{ type: 'ward', give: wardChoice(project, st, W.raider, pid, W.card, { cards: W.pick }, raidOf(project, st, W.card)) }] : [];
  const sim = clone({ ...st, log: [], timeline: [] });
  sim.noAsk = true; // (the plan guesses the answer; the turn goes on after the real one)
  const out = [];
  const ctx = botContext(project, st, pid, style);
  for (let k = 0; k < 12; k++) {
    if (sim.status !== 'playing' || activePlayer(sim).id !== pid) break;
    // A turn with no action at all, while the deck still has cards, is not
    // allowed to a bot: two bots at the hand limit could otherwise pass for ever.
    const S = setsCfg(project);
    ctx.mustAct = !sim.hand?.actionsUsed && !sim.hand?.discarding && (sim.zones[S.drawZone]?.cards.length || 0) > 0;
    const a = setsBotChoice(project, sim, pid, ctx);
    if (!a) break;
    out.push(a);
    try { apply(project, sim, { ...a, actor: pid }); } catch { break; }
    // (A face-down card picked up is chosen on its average worth; once taken it
    // is known, as it would be at the table, and the next action is planned
    // with it.)
    if (a.type === 'draw' || a.type === 'endTurn') break;
  }
  return out;
}

function botContext(project, st, pid, style = 'standard') {
  const total = project.cards.reduce((a, c) => a + (Number(c.count) || 0), 0) || 1;
  // Chance that at least one of the other players holds a card of each type.
  const odds = Object.fromEntries(project.cards.map((c) => [c.id, 1 - (1 - (Number(c.count) || 0) / total) ** 13]));
  // The rules other players would use to take pid's lone cards (each different set once).
  const thieves = [...new Set((st?.players || []).filter((o) => o.id !== pid).map((o) => thiefC(project, st, o.id)))];
  // The most plentiful card types: what a banked card can expect to be joined by.
  const common = project.cards.slice().sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0)).slice(0, 2).map((c) => c.id);
  // Cards pid might still pick up: up to 5 of each plentiful kind, and 1-2 of
  // the others, as many as are not in sight (face up, in a set or discarded).
  const seen = {};
  for (const c of Object.values(st?.cards || {})) if (c.faceUp || String(c.zone).startsWith(`${pid}.`)) seen[c.defId] = (seen[c.defId] || 0) + 1;
  const virtual = project.cards.flatMap((c) => {
    const left = (Number(c.count) || 0) - (seen[c.id] || 0);
    const n = common.includes(c.id) ? Math.min(5, left) : left >= 4 ? 2 : left >= 1 ? 1 : 0;
    return Array(Math.max(0, n)).fill(c.id);
  });
  return {
    C: setsC(project), thieves: thieves.length ? thieves : [setsC(project)], types: project.cards.map((c) => c.id), odds, style, total, common, virtual, holdCache: new Map(),
    // Banking won seat 1 37% of games against 29% without it (400 games): on unless '+nobank'.
    spoil: /spoiler|bold/.test(style), bank: !/nobank/.test(style), bold: /bold/.test(style),
    // A player whose pair sets score nothing (the Power Spirit) plans ahead: what
    // held cards and pairs could still become (holdValue, stepValue).
    plan: Object.values(playerPower(project, st, pid)?.combos || {}).some((c) => c.scoreless),
  };
}

// Cards free to build with: those in no set, and those in sets that score
// nothing (a Power player's pairs): a Dinner is a step towards Magic or a Wolfpack.
function freeCards(project, st, zid, which = 'loose') {
  const r = zoneTricks(project, st, zid);
  const C = setsC(project, st, zid);
  const zero = new Set(C.combos.filter((c) => c.scoreless).map((c) => c.id));
  return [...r[which], ...r.tricks.filter((t) => zero.has(t.id)).flatMap((t) => t.cards)].map((u) => st.cards[u].defId);
}

// Banking: lone cards in the safe zone (Night) are worth part of the sets
// they could still make with the plentiful cards, less for every card still
// missing and less as the deck runs down. So a valuable card goes to Night
// rather than being discarded, and spare actions take matching face-up cards
// straight there.
function bankValue(project, st, pid, ctx) {
  const S = setsCfg(project);
  const zid = `${pid}.${S.captureZone}`;
  if (!st.zones[zid]) return 0;
  const lone = freeCards(project, st, zid);
  const deck = st.zones[S.drawZone]?.cards.length || 0;
  const time = Math.min(1, deck / Math.max(1, ctx.total * 0.5));
  if (!lone.length || time <= 0) return 0;
  const virtual = ctx.common.flatMap((d) => Array(5).fill(d));
  let v = 0;
  for (const t of bestTricks(setsC(project, st, zid), [...lone, ...virtual]).tricks) {
    const pool = lone.slice();
    const missing = t.defIds.filter((d) => { const i = pool.indexOf(d); if (i >= 0) { pool.splice(i, 1); return false; } return true; }).length;
    // Only sets built round a banked card that is not one of the plentiful kinds.
    if (missing === t.defIds.length || !t.defIds.some((d) => !ctx.common.includes(d) && lone.includes(d))) continue;
    v += t.points * 0.7 ** missing;
  }
  return 0.5 * v * time;
}

// What the cards pid holds (hand, and lone cards in the safe zone) could
// still become: each is worth the best set it could anchor with pid's other
// cards and the cards still to be picked up (ctx.virtual), less for every card
// still missing (a little for a plentiful kind, more for a rare one), shared
// between pid's cards in it. Plentiful cards count for less (easily replaced).
// A hand over the limit loses its least useful cards. So a Cannibal or an
// Alpha Wolf is kept (or banked in Night) and a spare Villager discarded; a
// Defender is worth a lot next to a Cupid (Lovers) or a Seer (Vision).
function holdParts(project, st, pid, ctx, C, own) {
  const key = own.slice().sort().join(',');
  let per = ctx.holdCache.get(C);
  if (!per) ctx.holdCache.set(C, (per = new Map()));
  if (per.has(key)) return own.map((d) => per.get(key).get(d));
  // Cached by card type: the same cards in another order (hand and Night) reuse it.
  const byType = new Map();
  for (const [i, d] of own.entries()) {
    if (byType.has(d)) continue;
    const mine = own.slice(0, i).concat(own.slice(i + 1));
    const split = (ids) => {
      const pool = own.slice();
      let missing = 1;
      let shared = 0;
      for (const x of ids) {
        const j = pool.indexOf(x);
        if (j >= 0) { pool.splice(j, 1); shared++; } else missing *= ctx.common.includes(x) ? 0.85 : 0.6;
      }
      return { missing, shared: Math.max(1, shared) };
    };
    const t = bestTrickWith(C, [...mine, ...ctx.virtual], d, (ids, pts) => pts * split(ids).missing);
    const worth = t ? (t.points * split(t.defIds).missing) / split(t.defIds).shared : 0;
    byType.set(d, (ctx.common.includes(d) ? 0.4 : 1) * worth + 0.15 * C.worth(d));
  }
  per.set(key, byType);
  return own.map((d) => byType.get(d));
}

// What other players' lone cards in the give zone are worth (the mean bot
// likes taking them away, and does not like giving them more).
function rivalsLone(project, st, pid) {
  const S = setsCfg(project);
  if (!S.giveZone) return 0;
  const C = setsC(project);
  let v = 0;
  // A penalty card (the Tanner) left with a rival is good for pid in the last
  // rounds, best on the rival who looks strongest (Day points on show plus 2
  // a Night card), so it goes to the leader, not by seat.
  const looks = (o) => (setsBreakdown(project, st, o.id).public || 0) + 2 * (st.zones[`${o.id}.${S.captureZone}`]?.cards.length || 0);
  let top = null;
  for (const o of st.players) {
    if (o.id === pid || !st.zones[`${o.id}.${S.giveZone}`] || hasWalls(project, st, o.id)) continue;
    for (const u of zoneTricks(project, st, `${o.id}.${S.giveZone}`).lone) {
      const d = st.cards[u].defId;
      const pen = penaltyOf(project, d);
      if (pen) {
        top ??= Math.max(1, ...st.players.filter((x) => x.id !== pid).map(looks));
        v -= pen * (1 + 0.5 * looks(o) / top) * tannerUrgency(project, st);
      } else v += C.wild.has(d) ? 3 : C.values[d] || 0;
    }
  }
  return v;
}

// Penalty cards (the Tanner) only matter to the bots in the last three rounds:
// 1 then (or once the game's end is set), 0 before. A round uses about 3 cards
// for every 4 actions (the usual rate of taking face-up cards).
function tannerUrgency(project, st) {
  const S = setsCfg(project);
  if (!S.penalty) return 1;
  if (st.hand?.lastSeat != null) return 1;
  const left = st.zones[S.drawZone]?.cards.length || 0;
  const perRound = 0.75 * st.players.reduce((a, o) => a + actionsOf(project, st, o.id), 0);
  return left <= 3 * perRound ? 1 : 0;
}

function holdValue(project, st, pid, ctx) {
  const S = setsCfg(project);
  const zid = `${pid}.${S.captureZone}`;
  if (!st.zones[zid] || !st.zones[`${pid}.hand`]) return 0;
  const deck = st.zones[S.drawZone]?.cards.length || 0;
  const time = Math.min(1, deck / Math.max(1, ctx.total * 0.5));
  if (time <= 0) return 0;
  const hand = st.zones[`${pid}.hand`].cards.map((u) => st.cards[u].defId);
  const night = freeCards(project, st, zid);
  const C = setsC(project, st, zid);
  const parts = holdParts(project, st, pid, ctx, C, [...hand, ...night]);
  const handParts = parts.slice(0, hand.length).sort((a, b) => b - a);
  const limit = Number(S.handLimit) || 99;
  // A card in hand still needs an action to be put down; one in Night is there.
  const kept = handParts.slice(0, limit).reduce((a, b) => a + b, 0) * 0.65;
  const banked = parts.slice(hand.length).reduce((a, b) => a + b, 0);
  return 0.5 * time * (kept + banked);
}

// The best pid could add to its own sets next turn by playing up to a turn's
// actions of hand cards into one of its scoring zones (finished sets only in
// the zone others can take from). A Cupid parked in a Day set is worth what
// two valuable cards played next to it next turn would make as Lovers.
function nextTurnGain(project, st, pid) {
  const S = setsCfg(project);
  const hand = st.zones[`${pid}.hand`]?.cards.map((u) => st.cards[u].defId) || [];
  if (!hand.length) return 0;
  const n = Math.min(3, actionsOf(project, st, pid) || 2, hand.length);
  const subsets = new Set();
  const walk = (from, pick) => {
    if (pick.length) subsets.add(pick.slice().sort().join(','));
    if (pick.length === n) return;
    for (let i = from; i < hand.length; i++) walk(i + 1, [...pick, hand[i]]);
  };
  walk(0, []);
  let best = 0;
  for (const z of scoreZones(project)) {
    const zid = `${pid}.${z.zone}`;
    if (!st.zones[zid]) continue;
    const C = setsC(project, st, zid);
    const cur = st.zones[zid].cards.map((u) => st.cards[u].defId);
    const now = bestTricks(C, cur);
    const used = (r) => r.tricks.reduce((a, t) => a + t.defIds.length, 0);
    const exposed = z.zone === S.giveZone && !hasWalls(project, st, pid);
    for (const k of subsets) {
      const add = k.split(',');
      const r = bestTricks(C, [...cur, ...add]);
      if (exposed && cur.length + add.length - used(r) > cur.length - used(now)) continue; // leaves a new lone card
      best = Math.max(best, (r.total - now.total) * mult(z));
    }
  }
  return best;
}

// The spoiler bot's extra tactics (Weirdwolves cards; nothing for games without them):
// - a Cupid is kept in hand, to complete Lovers with another player's
//   valuable lone card and take it (so it is only spent for more than it is worth held);
// - with an Alpha Wolf and a Vampire in hand (or one in hand and the other
//   face up), build Dinners (Werewolf + Villager) in Day and hold both until
//   there are three: then the two together turn them into a Wolfpack and a Bloodlust,
//   every card safe;
// - early in the game, Sisters go straight to the Night sets, waiting for a pair.
function spoilerValue(project, st, pid, ctx) {
  const S = setsCfg(project);
  const ids = (zid) => (st.zones[zid]?.cards || []).map((u) => st.cards[u].defId);
  const hand = ids(`${pid}.hand`);
  const has = (d) => hand.includes(d);
  let v = 0;
  // The last couple of rounds: plans that have not paid off are given up.
  const deckLeft = st.zones[S.drawZone]?.cards.length || 0;
  const endgame = st.hand?.lastSeat != null || deckLeft <= st.players.length * 4;
  // A Cupid parked in one's own Day set (ready for Lovers with two cards played
  // next to it) counts as held too.
  const parked = S.giveZone && zoneTricks(project, st, `${pid}.${S.giveZone}`).tricks.some((t) => t.cards.some((u) => st.cards[u].defId === 'cupid'));
  if ((has('cupid') || parked) && !endgame) {
    // Held while there is nothing worth taking; once another player has a lone
    // card worth more than 1 in their Day, holding it is worth little: use it.
    const C = setsC(project);
    const target = st.players.some((o) => o.id !== pid && zoneTricks(project, st, `${o.id}.${S.giveZone}`).lone.some((u) => (C.values[st.cards[u].defId] || 0) > 1));
    v += target ? 1 : 4;
  }
  if (endgame) {
    // No steal came: put the Cupid down safely in Day (onto a Dinner or a Revenge
    // it turns into Lovers), ready to take two valuable unmatched cards later.
    const day = zoneTricks(project, st, `${pid}.${S.giveZone}`).tricks;
    if (day.some((t) => t.cards.some((u) => st.cards[u].defId === 'cupid'))) v += 2;
  }
  const market = [...(st.zones[S.marketZone]?.cards || []).filter((u) => st.cards[u].faceUp !== false).map((u) => st.cards[u].defId), ...(reserveTake(project, st, pid) ? [st.cards[reserveTake(project, st, pid)].defId] : [])];
  const reach = (d) => has(d) || market.includes(d);
  if (!endgame && (has('alpha-wolf') || has('vampire')) && reach('alpha-wolf') && reach('vampire')) {
    const dinners = zoneTricks(project, st, `${pid}.${S.giveZone}`).tricks.filter((t) => t.id === 'hunt').length;
    // (The held cards themselves are valued by holdValue.)
    v += 2.5 * Math.min(3, dinners);
  }
  const deck = st.zones[S.drawZone]?.cards.length || 0;
  if (deck > ctx.total * 0.4) v += 2.5 * Math.min(2, ids(`${pid}.${S.captureZone}`).filter((d) => d === 'sister').length);
  return v;
}

const botSim = (project, st, pid, a) => {
  const s = clone({ ...st, log: [], timeline: [] });
  s.noAsk = true;
  // A raid depends on cards pid cannot see (the victim's hand and Night):
  // it is played out with a guess at them, not the real ones.
  const victim = a.type === 'move' && st.zones[a.to]?.owner;
  if (victim && victim !== pid && raidOf(project, st, a.card)) imagineHidden(project, s, pid, victim);
  apply(project, s, { ...a, actor: pid });
  return s;
};

// Deal the cards pid cannot see back out at random (from what pid knows is
// still unseen: other hands, Night sets, the deck and face-down cards) in
// place of `victim`'s hand and hidden zones. The same guess for the whole turn.
function imagineHidden(project, s, pid, victim) {
  const unseen = (u) => {
    const c = s.cards[u];
    const z = s.zones[c.zone];
    if (!z || z.owner === pid) return false;
    return c.faceUp === false || (z.owner && !isPublicZone(project, s, c.zone));
  };
  const all = Object.keys(s.cards).filter(unseen);
  const mine = all.filter((u) => s.zones[s.cards[u].zone].owner === victim);
  if (!mine.length) return;
  const pool = all.map((u) => s.cards[u].defId);
  let x = (s.turn.number * 7919 + victim.length * 131 + mine.length) >>> 0;
  const next = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  mine.forEach((u, i) => { s.cards[u].defId = pool[i]; });
}

// What other players could take from pid's lone cards in the give zone.
function botExposure(project, st, pid, ctx) {
  const S = setsCfg(project);
  const zid = `${pid}.${S.giveZone}`;
  if (!S.giveZone || !st.zones[zid]) return 0;
  const { types, odds } = ctx;
  const lone = openLone(project, st, zid, zoneTricks(project, st, zid).lone.map((u) => st.cards[u].defId));
  if (!lone.length) return 0;
  const common = types.slice().sort((a, b) => odds[b] - odds[a]).slice(0, 4);
  let worst = 0;
  for (const C of ctx.thieves) {
    const base = S.cardsScore ? (ids) => ids.reduce((a, d) => a + (C.wild.has(d) ? 0 : C.values[d] || 0), 0) : () => 0;
    for (const t of types) {
      const b = bestTrickUsing(C, lone, [t]);
      if (b) worst = Math.max(worst, (b.points + base(b.defIds)) * odds[t]);
    }
    if (S.actions > 1) {
      for (const t of ctx.spoil ? types : common) for (const u of common) {
        const b = bestTrickUsing(C, lone, [t, u]);
        if (b) worst = Math.max(worst, (b.points + base(b.defIds)) * odds[t] * odds[u] * 0.7);
      }
    }
  }
  if (!ctx.bold) return worst * 1.6; // the owner loses the cards, another player gains the set
  // The bold bot: a stolen card it has a spare of in hand is easily replaced.
  const hand = st.zones[`${pid}.hand`].cards.map((u) => st.cards[u].defId);
  const backed = lone.every((d) => hand.includes(d));
  return worst * (backed ? 0.8 : 1.6);
}

// The sets pid's free cards could still make: in the give zone (worth more
// when fewer cards are still needed, as an unfinished set there can be taken)
// or in the safe zone.
function botPotential(project, st, pid, ctx, safeZ) {
  const S = setsCfg(project);
  const hand = st.zones[`${pid}.hand`].cards.map((u) => st.cards[u].defId);
  const zones = scoreZones(project);
  const dayZ = `${pid}.${S.giveZone}`;
  const dayS = zones.find((z) => z.zone === S.giveZone);
  let dayPot = 0;
  if (dayS && st.zones[dayZ]) {
    const lone = freeCards(project, st, dayZ, 'lone');
    const limit = Number(S.zoneLimits?.[S.giveZone]) || 99;
    for (const t of bestTricks(setsC(project, st, dayZ), [...lone, ...hand]).tricks) {
      const pool = lone.slice();
      const k = t.defIds.filter((d) => { const i = pool.indexOf(d); if (i >= 0) { pool.splice(i, 1); return false; } return true; }).length;
      const turns = Math.ceil(k / Math.max(1, Math.min(limit, actionsOf(project, st, pid) || 2)));
      dayPot += t.points * mult(dayS) * 0.8 * 0.55 ** Math.max(0, turns - 1);
    }
  }
  let nightPot = 0;
  const safeS = safeZ && zones.find((z) => `${pid}.${z.zone}` === safeZ);
  if (safeS) nightPot = bestTricks(setsC(project, st, safeZ), [...freeCards(project, st, safeZ), ...hand]).total * mult(safeS) * 0.8;
  const C = setsC(project, st, pid);
  const handBase = S.cardsScore ? hand.reduce((a, d) => a + (C.wild.has(d) ? 0 : C.values[d] || 0), 0) : 0;
  return Math.max(dayPot, nightPot) + handBase;
}

// A Power player's pair sets in Day (safe, scoring nothing) are stepping
// stones: a Dinner there plus a Witch next turn is Magic, scored as a Day set.
// Each is worth the best set it could grow into with the hand and the cards
// still to come, less for every card still to be found.
function stepValue(project, st, pid, ctx) {
  const S = setsCfg(project);
  const dayZ = `${pid}.${S.giveZone}`;
  if (!S.giveZone || !st.zones[dayZ]) return 0;
  const deck = st.zones[S.drawZone]?.cards.length || 0;
  const time = Math.min(1, deck / Math.max(1, ctx.total * 0.4));
  if (time <= 0) return 0;
  const C = setsC(project, st, dayZ);
  const zero = new Set(C.combos.filter((c) => c.scoreless).map((c) => c.id));
  const hand = st.zones[`${pid}.hand`].cards.map((u) => st.cards[u].defId);
  const m = mult(scoreZones(project).find((z) => z.zone === S.giveZone));
  let v = 0;
  for (const t of zoneTricks(project, st, dayZ).tricks) {
    if (!zero.has(t.id)) continue;
    const ids = t.cards.map((u) => st.cards[u].defId);
    const b = bestTrickUsing(C, [...hand, ...ctx.virtual], ids);
    if (!b || b.points <= 0) continue;
    const pool = hand.slice();
    let disc = 1;
    const rest = b.defIds.slice();
    for (const d of ids) rest.splice(rest.indexOf(d), 1);
    for (const d of rest) { const j = pool.indexOf(d); if (j >= 0) pool.splice(j, 1); else disc *= ctx.common.includes(d) ? 0.85 : 0.6; }
    v += b.points * m * disc;
  }
  return 0.5 * v * time;
}

function botValue(project, st, pid, ctx, safeZ) {
  const b = setsBreakdown(project, st, pid);
  if (b.penalty && st.status === 'playing') b.total += b.penalty * (1 - tannerUrgency(project, st));
  // Cards over the hand limit will be discarded: they add nothing.
  const hand = Math.min(st.zones[`${pid}.hand`].cards.length, Number(setsCfg(project).handLimit) || 99);
  let v = b.total + 0.5 * botPotential(project, st, pid, ctx, safeZ) + 0.2 * hand;
  if (st.status === 'playing') v -= botExposure(project, st, pid, ctx);
  if (ctx.spoil && st.status === 'playing') v += spoilerValue(project, st, pid, ctx);
  if (ctx.plan && st.status === 'playing') v += stepValue(project, st, pid, ctx);
  if ((ctx.spoil || ctx.plan) && st.status === 'playing') v += holdValue(project, st, pid, ctx) - (ctx.spoil ? 0.3 * rivalsLone(project, st, pid) : 0);
  else if (ctx.bank && st.status === 'playing') v += bankValue(project, st, pid, ctx);
  return v;
}

// What taking a face-down card into the hand is worth to pid: the average of
// the position over every card pid cannot see (each weighted by how many there
// are), since it could be any of them.
function blindTakeValue(project, s, pid, o, value) {
  const hidden = {};
  for (const c of Object.values(s.cards)) if (c.faceUp === false && !String(c.zone).startsWith(`${pid}.`)) hidden[c.defId] = (hidden[c.defId] || 0) + 1;
  let s1;
  try { s1 = botSim(project, s, pid, o.action); } catch { return -Infinity; }
  const u = o.action.with;
  let tot = 0;
  let w = 0;
  for (const [t, n] of Object.entries(hidden)) { s1.cards[u].defId = t; tot += n * value(s1); w += n; }
  return w ? tot / w : -Infinity;
}
const blindOption = (l, pid) => l?.options.find((o) => o.kind === 'take' && o.blind && o.to === `${pid}.hand`);

function setsBotChoice(project, st, pid, ctx = botContext(project, st, pid)) {
  const lm = legalMoves(project, st, pid);
  if (!lm) return null;
  const zones = scoreZones(project);
  const safe = zones.find((z) => z.secret) || zones.slice().sort((a, b) => mult(a) - mult(b))[0];
  const safeZ = safe ? `${pid}.${safe.zone}` : null;
  const value = (s) => botValue(project, s, pid, ctx, safeZ);
  const pickBest = (opts) => {
    let best = null;
    for (const o of opts) {
      let v;
      try { v = value(botSim(project, st, pid, o.action)); } catch { continue; }
      if (!best || v > best.v) best = { v, a: o.action };
    }
    return best?.a || null;
  };
  // Stacking is free: protect every finished face-up set straight away.
  const stack = lm.options.find((o) => o.kind === 'stack');
  if (stack) return stack.action;
  if (lm.retiring) return pickBest(lm.options.filter((o) => o.kind === 'retire'));
  if (lm.placing) return pickBest(lm.options.filter((o) => o.kind === 'place'));
  if (lm.discarding) {
    // Keep the cards that can still make the best sets (the mean bot counts this
    // anyway). A Villager or a Werewolf turns up again any time; a Cannibal or an
    // Alpha Wolf may not, so throwing a rare card away costs half its value too.
    const keep = (s) => (ctx.spoil ? 0 : holdValue(project, s, pid, ctx));
    const C = setsC(project, st, pid);
    // A spirit's bonus counts too (C.worth): Power's Night characters, Wolf's Werewolves.
    const loss = (d) => (ctx.common.includes(d) || C.wild.has(d) ? 0 : 0.5 * C.worth(d));
    let best = null;
    const seen = new Set();
    for (const o of lm.options.filter((x) => x.kind === 'discard')) {
      if (seen.has(o.card)) continue; // which face-up card it covers does not change our own cards
      seen.add(o.card);
      let v;
      try { const s = botSim(project, st, pid, o.action); v = value(s) + keep(s) - loss(st.cards[o.action.card].defId); } catch { continue; }
      if (!best || v > best.v) best = { v, a: o.action };
    }
    if (!best?.a.onto) return best?.a || null;
    // On top of which face-up card? Judged by what the next player could get.
    const S = setsCfg(project);
    const next = st.players[nextSeat(project, st, st.turn.active)].id;
    const NC = setsC(project, st, next);
    const worth = (u) => (NC.wild.has(st.cards[u].defId) ? 2 : NC.worth(st.cards[u].defId)) + 1;
    const pile = (m) => [m, ...(st.hand.piles?.[m] || [])].reduce((a, u) => a + worth(u), 0);
    const slots = lm.options.filter((x) => x.kind === 'discard' && x.card === best.a.card);
    // 'reveal': hide the card they would want most (it comes back later);
    // 'all': add to the pile that is worth least, as they would take it all.
    const score = (m) => (S.marketDiscard === 'all' ? -pile(m) : worth(m));
    return slots.reduce((b, o) => (score(o.onto) > score(b.onto) ? o : b)).action;
  }
  if (!lm.actionsLeft) return { type: 'endTurn' };
  if (ctx.spoil) return deepChoice(project, st, pid, ctx, lm, value);
  const limit = lm.handLimit || 99;
  const DRAW = 1.6;
  const drawValue = (s, used) => {
    const l = legalMoves(project, s, pid);
    if (!l?.canDraw) return -Infinity;
    return (s.zones[`${pid}.hand`].cards.length < limit ? DRAW : DRAW - 1.5) * used * 0.9;
  };
  // Distinct deterministic options (the same card type to the same place once).
  const kinds = ['play', 'give', 'steal', 'swap', 'take', 'raid'];
  const options = (l, s) => {
    const seen = new Set();
    const d = (u) => s.cards[u]?.defId;
    // Playing a card can also stack the set it completes (manual stacking): weigh both.
    return l.options.filter((o) => kinds.includes(o.kind) && !o.blind).filter((o) => {
      const a = o.action;
      const key = `${a.type}:${d(a.card)}:${d(a.with)}:${(a.cards || []).map(d).sort()}:${a.to || ''}:${a.stack ? 1 : 0}:${(a.target || []).join()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const base = value(st);
  let best = { v: lm.canDraw ? base + drawValue(st, lm.actionsLeft) : ctx.mustAct ? -Infinity : base, a: lm.canDraw ? { type: 'draw' } : { type: 'endTurn' } };
  // The basic bot looks two actions ahead; with three a turn (the Panic
  // Spirit) a third, from its best few second actions.
  const third = lm.actionsLeft >= 3;
  const lookThird = (s2, v2) => {
    let v = v2;
    const l3 = legalMoves(project, s2, pid);
    if (!l3?.actionsLeft) return v;
    v = Math.max(v, v2 + drawValue(s2, 1));
    for (const o3 of options(l3, s2)) {
      if (gift(o3) || (o3.kind === 'steal' && o3.cards.length > l3.actionsLeft)) continue;
      try { v = Math.max(v, value(botSim(project, s2, pid, o3.action))); } catch { /* not legal after all */ }
    }
    return v;
  };
  // A card put into another player's zone that takes no set is a gift to them:
  // only worth it as the first half of a set the next action takes from them.
  // (Not a penalty card, the Tanner: passing that on is the point.)
  const gift = (o) => o.kind === 'give' && !o.combo && !penaltyOf(project, st.cards[o.action.card]?.defId);
  for (const o of options(lm, st)) {
    let s1;
    try { s1 = botSim(project, st, pid, o.action); } catch { continue; }
    let v = gift(o) ? -Infinity : value(s1);
    const used = o.kind === 'steal' ? o.cards.length : 1;
    if (s1.status === 'playing' && activePlayer(s1).id === pid && !s1.hand.discarding && !s1.hand.retiring && lm.actionsLeft - used > 0) {
      const l2 = legalMoves(project, s1, pid);
      if (!gift(o)) v = Math.max(v, v + drawValue(s1, 1));
      const seconds = [];
      for (const o2 of options(l2, s1)) {
        if (o2.kind === 'steal' && o2.cards.length > l2.actionsLeft) continue;
        if (gift(o2)) continue;
        if (gift(o) && !(o2.kind === 'give' && o2.combo && o2.to === o.to)) continue;
        try {
          const s2 = botSim(project, s1, pid, o2.action);
          const v2 = value(s2);
          v = Math.max(v, v2);
          const left = lm.actionsLeft - used - (o2.kind === 'steal' ? o2.cards.length : 1);
          if (third && left > 0 && s2.status === 'playing' && activePlayer(s2).id === pid && !s2.hand.discarding && !s2.hand.retiring) seconds.push({ s2, v2 });
        } catch { /* not legal after all */ }
      }
      seconds.sort((x, y) => y.v2 - x.v2);
      for (const x of seconds.slice(0, 4)) v = Math.max(v, lookThird(x.s2, x.v2));
      // Then a face-down card into the hand.
      const b2 = !gift(o) && blindOption(l2, pid);
      if (b2) v = Math.max(v, blindTakeValue(project, s1, pid, b2, value));
    }
    if (v > best.v + 1e-9) best = { v, a: o.action };
  }
  // A face-down card into the hand (the next action is planned once it is seen).
  const b1 = blindOption(lm, pid);
  if (b1) {
    const v = blindTakeValue(project, st, pid, b1, value);
    if (v > best.v + 1e-9) best = { v, a: b1.action };
  }
  return best.a;
}

// The mean bot's plan: every way to use the actions left this turn (up to
// three ahead: all first and second actions, then a third from the best
// second ones), each scored by the position it leaves; the best few plans
// also count what they set up for next turn (nextTurnGain). Returns the plan's
// first action.
const safeOf = (project, pid) => {
  const zones = scoreZones(project);
  const safe = zones.find((z) => z.secret) || zones.slice().sort((a, b) => mult(a) - mult(b))[0];
  return safe ? `${pid}.${safe.zone}` : null;
};

function deepChoice(project, st, pid, ctx, lm, value) {
  const S = setsCfg(project);
  const kinds = ['play', 'give', 'steal', 'swap', 'take', 'raid'];
  const options = (l, s) => {
    const seen = new Set();
    const d = (u) => s.cards[u]?.defId;
    return (l?.options || []).filter((o) => kinds.includes(o.kind) && !o.blind).filter((o) => {
      const a = o.action;
      const key = `${a.type}:${d(a.card)}:${d(a.with)}:${(a.cards || []).map(d).sort()}:${a.to || ''}:${a.stack ? 1 : 0}:${(a.target || []).join()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const gift = (o) => o.kind === 'give' && !o.combo && !penaltyOf(project, st.cards[o.action.card]?.defId);
  const mine = (s) => s.status === 'playing' && activePlayer(s).id === pid && !s.hand.discarding && !s.hand.retiring;
  const depth = Math.min(3, lm.actionsLeft);
  const leaves = [{ first: { type: 'endTurn' }, v: ctx.mustAct ? -Infinity : value(st), s: st }];
  let level = [{ first: null, s: st, l: lm, left: lm.actionsLeft, gift: null }];
  for (let k = 0; k < depth && level.length; k++) {
    const next = [];
    for (const node of level) {
      for (const o of options(node.l, node.s)) {
        const used = o.kind === 'steal' ? o.cards.length : 1;
        if (used > node.left) continue;
        if (node.gift && !(o.kind === 'give' && o.combo && o.to === node.gift)) continue;
        if (gift(o) && node.left - used <= 0) continue; // a gift only as the first half of a steal
        let s1;
        try { s1 = botSim(project, node.s, pid, o.action); } catch { continue; }
        const first = node.first || o.action;
        const v = gift(o) ? -Infinity : value(s1);
        if (!gift(o)) leaves.push({ first, v, s: s1 });
        if (node.left - used > 0 && mine(s1)) next.push({ first, s: s1, left: node.left - used, gift: gift(o) ? o.to : null, v });
      }
      // A face-down card into the hand: worth the average over the cards pid
      // cannot see; the plan stops there (the card is not known yet).
      const bo = !node.gift && blindOption(node.l, pid);
      if (bo) {
        const v = blindTakeValue(project, node.s, pid, bo, value);
        if (v > -Infinity) leaves.push({ first: node.first || bo.action, v, s: node.s, blind: true });
      }
    }
    // The third action is only looked at from the best second ones.
    next.sort((a, b) => b.v - a.v);
    level = (k >= 1 ? next.filter((x) => x.gift || x.v > -Infinity).slice(0, 8) : next).map((x) => ({ ...x, l: legalMoves(project, x.s, pid) }));
  }
  // The best plans also count what they newly leave ready for next turn
  // (what could already be done now is no reason to wait), beyond the rough
  // estimate of the hand's sets already in their value (botPotential).
  leaves.sort((a, b) => b.v - a.v);
  const ready = S.giveZone ? nextTurnGain(project, st, pid) : 0;
  const safeZ = safeOf(project, pid);
  // Plans close enough to the best for next turn to matter (one per end
  // position), at most 60 of them.
  const top = leaves[0].v;
  const seenEnd = new Set();
  let best = null;
  for (const x of leaves) {
    if (x.v < top - 16 || seenEnd.size >= 60) break;
    const end = JSON.stringify([x.first, !!x.blind, ...['hand', S.giveZone, S.captureZone].map((z) => (x.s.zones[`${pid}.${z}`]?.cards || []).map((u) => x.s.cards[u].defId).sort())]);
    if (seenEnd.has(end)) continue;
    seenEnd.add(end);
    const v = x.v + (!x.blind && S.giveZone && x.s.status === 'playing' ? Math.max(0, 0.5 * (nextTurnGain(project, x.s, pid) - ready) - 0.5 * botPotential(project, x.s, pid, ctx, safeZ)) : 0);
    if (!best || v > best.v + 1e-9) best = { v, a: x.first };
  }
  return best?.a || { type: 'endTurn' };
}

// ------------------------------------------------------------------ announcements
// Things a player must say around playing a card ("Last card!"). Each rule:
//   { id, label, check: 'afterPlay' | 'beforePlay', when: formula,
//     ifMissed: 'catch' | 'auto' | 'none', penaltyDraw, penaltyCounter,
//     penaltyAmount: formula, aiCatch: % chance an AI opponent catches, remind }
// 'when' is evaluated for the player who plays, before or after the card
// leaves their hand. Free-form games check 'afterPlay' rules at end of turn.

export const announcementRules = (project) => (automation(project).announcements || []).filter((r) => r.id && r.label);

function annStat(st, pid, id) {
  st.annStats ||= {};
  st.annStats[pid] ||= {};
  return (st.annStats[pid][id] ||= { made: 0, missed: 0, caught: 0, catches: 0, unnecessary: 0 });
}

function announcedIds(st, pid, extra) {
  const ids = st.announce?.pid === pid ? [...st.announce.ids] : [];
  for (const id of [].concat(extra || [])) if (!ids.includes(id)) ids.push(id);
  return ids;
}

function requiredAnnouncements(project, st, pid, check) {
  const out = {};
  for (const r of announcementRules(project)) {
    if ((r.check || 'afterPlay') !== check || !r.when) continue;
    try {
      out[r.id] = !!runExpr(r.when, formulaScope(project, st, pid));
    } catch (e) {
      log(st, 'system', 'note', `⚠ Announcement "${r.label}" condition failed: ${e.message}`);
    }
  }
  return out;
}

// Which announcements playing `uid` now would require of pid (for bots and reminders).
export function announcementsDue(project, st, pid, uid) {
  const rules = announcementRules(project);
  if (!rules.length || !st.hand) return [];
  const before = requiredAnnouncements(project, st, pid, 'beforePlay');
  const sim = clone(st);
  sim.log = [];
  const target = isShedding(project) ? shedCfg(project).discardZone : resolveZone(sim, automation(project).tricks.zone, pid);
  if (!target || !sim.cards[uid]) return [];
  placeCard(project, sim, uid, target, { faceUp: true });
  const after = requiredAnnouncements(project, sim, pid, 'afterPlay');
  return rules.filter((r) => before[r.id] || after[r.id]).map((r) => r.id);
}

function settleAnnouncements(project, st, pid, required, said) {
  const name = player(st, pid).name;
  for (const r of announcementRules(project)) {
    const need = !!required[r.id];
    const made = said.includes(r.id);
    const s = annStat(st, pid, r.id);
    if (need && made) {
      s.made++;
      log(st, 'system', 'announce', `${name} said "${r.label}" in time.`);
      fireScoring(project, st, 'announcement', { actor: pid });
    } else if (need && !made) {
      s.missed++;
      if (r.ifMissed === 'auto') {
        applyPenalty(project, st, pid, r, null);
      } else if (r.ifMissed === 'none') {
        log(st, 'system', 'announce', `${name} did not say "${r.label}" (no penalty in this game).`);
      } else {
        st.catchable = { pid, id: r.id, label: r.label };
        log(st, 'system', 'announce', `${name} did not say "${r.label}"! Any other player can catch them until the next player acts.`);
      }
    } else if (made) {
      s.unnecessary++;
      log(st, 'system', 'announce', `${name} said "${r.label}" but did not need to.`);
    }
  }
}

function applyPenalty(project, st, pid, rule, catcher, viaCatch = false) {
  const name = player(st, pid).name;
  const parts = [];
  const n = parseInt(rule?.penaltyDraw, 10) || 0;
  if (n > 0 && isShedding(project) && st.hand) {
    const got = drawCards(project, st, pid, n);
    parts.push(`draws ${got.length} card(s)`);
  }
  if (rule?.penaltyCounter && rule.penaltyAmount) {
    try {
      const amount = Number(runExpr(rule.penaltyAmount, formulaScope(project, st, pid))) || 0;
      const p = player(st, pid);
      if (rule.penaltyCounter in p.counters && amount) {
        p.counters[rule.penaltyCounter] += amount;
        parts.push(`${amount > 0 ? '+' : ''}${amount} ${project.counters.find((c) => c.id === rule.penaltyCounter)?.name || rule.penaltyCounter}`);
      }
    } catch (e) {
      log(st, 'system', 'note', `⚠ Penalty for "${rule.label}" failed: ${e.message}`);
    }
  }
  if (viaCatch) annStat(st, pid, rule.id).caught++;
  if (catcher) annStat(st, catcher, rule.id).catches++;
  const how = catcher ? `was caught by ${player(st, catcher).name}` : viaCatch ? 'was caught by the referee' : 'forgot';
  log(st, 'system', 'penalty', `${name} ${how}: "${rule?.label}" was not said - ${parts.join(', ') || 'no penalty'}.`,
    { data: { player: pid, catcher, id: rule?.id } });
  fireScoring(project, st, 'penalty', { actor: pid, winner: catcher || undefined });
}

// ------------------------------------------------------------------ legal moves
// For automated games: which cards in pid's hand may be played now (and why
// not), plus whether drawing or passing is allowed. Returns null when the
// project has no move restrictions (free-form).
export function legalMoves(project, st, pid) {
  if (!isAutomated(project) || st.status !== 'playing' || !st.hand) return null;
  const T = automation(project).tricks;
  const active = activePlayer(st);
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  const out = { pid, target: resolveZone(st, T.zone, pid), cards: {}, legal: [], summary: '', canDraw: false, canPass: false };
  if (st.pending) {
    for (const u of hand) out.cards[u] = 'Paused - press Next to continue.';
    out.summary = st.pending.type === 'trick' ? 'Trick complete - press Next trick.' : 'Hand over - press Deal next hand.';
    out.paused = true;
    return out;
  }
  if (isSets(project) && st.hand.ward) return wardLegal(project, st, pid, out);
  if (pid !== active.id) {
    for (const u of hand) out.cards[u] = `Wait - it is ${active.name}'s turn.`;
    out.summary = `Waiting for ${active.name}.`;
    return out;
  }
  if (isShedding(project)) return shedLegal(project, st, pid, out);
  if (isSets(project)) return setsLegal(project, st, pid, out);
  const led = st.hand.led;
  const suit = (u) => statOf(project, st, u, T.suitStat);
  const canFollow = T.followSuit && led != null && hand.some((u) => suit(u) === led);
  for (const u of hand) {
    const ok = !canFollow || suit(u) === led;
    out.cards[u] = ok ? '' : `You must follow suit: play a ${led} card.`;
    if (ok) out.legal.push(u);
  }
  const trumpNote = st.hand.trump ? ` (a ${st.hand.trump} card would trump it)` : '';
  out.summary = led == null
    ? 'Lead any card to start the trick.'
    : canFollow ? `Follow suit: play a ${led} card.` : `You have no ${led}: play any card${trumpNote}.`;
  return out;
}

// Why an action breaks the automated rules, or null if it is fine.
// Only actions by players are checked; 'designer' and 'system' never are.
export function checkAction(project, st, action) {
  const A = automation(project);
  if (A.enforce === 'off' || st.status !== 'playing') return null;
  const actor = action.actor || activePlayer(st).id;
  if (!player(st, actor)) return null;
  if (isDuel(project)) return checkDuel(project, st, action, actor);
  if (!isAutomated(project)) return null;
  if (st.pending && action.type !== 'note') return 'The game is paused - press Next to continue first.';
  if (action.type === 'announce') {
    if (!announcementRules(project).some((r) => r.id === action.id)) return `There is no announcement "${action.id}" in this game.`;
    return actor !== activePlayer(st).id ? 'You can only make an announcement on your own turn.' : null;
  }
  if (action.type === 'catch') {
    if (!st.catchable) return 'There is nobody to catch.';
    return st.catchable.pid === actor ? 'You cannot catch yourself.' : null;
  }
  if (isShedding(project)) return checkShed(project, st, action, actor);
  if (isSets(project)) return checkSets(project, st, action, actor);
  const T = A.tricks;
  const trickName = zoneDef(project, T.zone)?.name || 'trick';
  switch (action.type) {
    case 'move': {
      const c = st.cards[action.card];
      if (!c) return null;
      const from = st.zones[c.zone];
      const to = resolveZone(st, action.to, actor);
      if (!(from.defId === 'hand' && to && st.zones[to].defId === T.zone)) {
        return `In this game you only play cards from your hand to the ${trickName}; everything else is automatic.`;
      }
      if (from.owner !== actor) return `That card is in ${player(st, from.owner)?.name}'s hand, not ${player(st, actor).name}'s.`;
      return legalMoves(project, st, actor).cards[action.card] || null;
    }
    case 'endTurn': return 'No need: the turn passes automatically when a card is played.';
    case 'draw': case 'flip': case 'shuffle': case 'phase':
      return `"${action.type}" is not part of this game - play a card to the ${trickName}.`;
    case 'counter': return A.autoScore ? 'Scoring is automatic in this game.' : null;
    default: return null;
  }
}

function checkShed(project, st, action, actor) {
  const A = automation(project);
  const S = shedCfg(project);
  const active = activePlayer(st);
  const pileName = st.zones[S.discardZone]?.name || 'discard pile';
  const turnMsg = actor !== active.id ? `It is ${active.name}'s turn, not ${player(st, actor).name}'s.` : null;
  switch (action.type) {
    case 'move': {
      const c = st.cards[action.card];
      if (!c) return null;
      const from = st.zones[c.zone];
      const to = resolveZone(st, action.to, actor);
      if (!(from.defId === 'hand' && to === S.discardZone)) return `In this game you play cards from your hand onto the ${pileName}, or draw a card; everything else is automatic.`;
      if (from.owner !== actor) return `That card is in ${player(st, from.owner)?.name}'s hand.`;
      return turnMsg || legalMoves(project, st, actor).cards[action.card] || null;
    }
    case 'draw': return turnMsg || (st.hand.drew ? 'You have already drawn this turn - play the drawn card or pass.' : null);
    case 'endTurn': return turnMsg || (st.hand.pendingDraw ? `Stack a draw card or take the ${st.hand.pendingDraw} waiting card(s).` : st.hand.drew ? null : 'You must play a card or draw before you can pass.');
    case 'flip': case 'shuffle': case 'phase': return `"${action.type}" is not part of this game - play a card or draw.`;
    case 'counter': return A.autoScore ? 'Scoring is automatic in this game.' : null;
    default: return null;
  }
}

// ------------------------------------------------------------------ plain-English summary
export function describeAutomation(project) {
  const A = automation(project);
  const T = A.tricks || {};
  const zname = (id) => zoneDef(project, id)?.name || id;
  const cname = (id) => project.counters.find((c) => c.id === id)?.name || id;
  const lines = [];
  if (A.style === 'duel') {
    const D = duelCfg(project);
    lines.push(`Each player builds a hero from their hand: one character, ${D.size} powers and a name. In each of ${D.battles} battles ${D.size} situations are turned up. Everyone sees them and every hero, and secretly decides which power meets which situation.`);
    lines.push(`Each situation needs one thing. A power scores its number for that (0 if it does not have it), +${BONUS} if the situation is on the power's or the character's helps list, -${BONUS} if it is on a hinders list, and +${CHARACTER} if the character suits it.`);
    lines.push(`Situations are revealed one at a time: the best score wins ${signed(D.best)}. After the ${D.size} situations, whoever won the most gets ${signed(D.bonus)} more (everyone who is level gets it). If players tie for best they argue and the others vote. With nobody to vote, the tied heroes face a secret situation with all their powers together. Once per game a player may swap a power in their hero before planning.`);
  }
  if (A.style === 'tricks') {
    lines.push(`Trick-taking: on your turn, play one card from your hand to the ${zname(T.zone)}. When everyone has played, the trick is won by the highest card${T.wonZone ? ` and goes face down to the winner's "${zname(T.wonZone)}"` : ''}. The winner leads the next trick.`);
    lines.push(T.followSuit
      ? `Follow suit: you must play the suit that was led if you can (suit = card stat "${T.suitStat}"; higher "${T.rankStat}" wins).`
      : `Any card may be played (suit = card stat "${T.suitStat}"; higher "${T.rankStat}" wins).`);
    lines.push({
      none: 'No trumps.',
      fixed: `${T.trumpSuit || '(no suit set)'} are trumps: a trump beats any card of another suit.`,
      lastDealt: 'Trumps: the last card dealt (to the dealer) is turned up; its suit is trumps for that hand. A trump beats any card of another suit.',
    }[T.trump] || 'No trumps.');
    lines.push(T.firstLead === 'dealer' ? 'The dealer leads the first trick of each hand.' : "The player to the dealer's left leads the first trick of each hand.");
    lines.push(T.redeal ? 'When the hands are empty the hand is scored, the deal passes to the left and the cards are re-dealt.' : 'When the hands are empty the game ends.');
  } else if (A.style === 'shedding') {
    const S = shedCfg(project);
    lines.push(`Shedding: on your turn, play one card from your hand onto the ${zname(S.discardZone)} if it matches the current colour (card stat "${S.colourStat}") or value (stat "${S.valueStat}") of the top card, or is a wild card.`);
    lines.push(`If you cannot or do not want to play, draw one card from the ${zname(S.drawZone)}. ${S.playDrawn ? 'If the drawn card can be played you may play it straight away, or pass and keep it; if not, the turn passes.' : 'Your turn then ends.'}`);
    lines.push(`Card effects (card stat "${S.effectStat}"): skip - the next player misses a turn; reverse - the direction of play changes (with 2 players it acts as skip); draw:N - the next player draws N cards and misses their turn; wild - play it on anything and choose the colour to follow${S.wildColour ? ` (cards whose colour is "${S.wildColour}" are wild)` : ''}.`);
    if (S.stackDraws === 'same' || S.stackDraws === 'any') {
      lines.push(`Stacking: when a draw card is played on you, you may play ${S.stackDraws === 'same' ? 'another draw card of the same size (+2 on +2, +4 on +4)' : 'any draw card'} to pass the total on to the next player; otherwise you take all the waiting cards and miss your turn.`);
    }
    lines.push('The starting card is never an action or wild card. When the draw pile runs out, the discard pile (except its top card) is shuffled to form a new one.');
    lines.push((A.endWhen || []).length ? 'The first player to empty their hand wins the round; rounds are scored and a new round is dealt until the game ends.' : 'The first player to empty their hand wins the game.');
  } else if (A.style === 'sets') {
    const S = setsCfg(project);
    const zn = (id) => zoneDef(project, id)?.name || id;
    const zs = scoreZones(project);
    lines.push(`Set collection: on your turn take up to ${S.actions} action${S.actions === 1 ? '' : 's'} (the same one more than once is fine): draw a card from the ${zn(S.drawZone)}; ${zoneDef(project, S.marketZone) ? `swap a card from your hand for a face-up card in the ${zn(S.marketZone)} (it takes that card's place); ` : ''}play a card from your hand to your ${zs.map((z) => `${zn(z.zone)}${zoneDef(project, z.zone)?.faceUp === false ? ' (face down)' : ' (face up)'}`).join(' or ')}${zoneDef(project, S.giveZone) ? `; or put a card into another player's ${zn(S.giveZone)}${S.giveNeedsTrick !== false ? ' when it completes a set there' : ''} - you then take the whole set to your ${zn(S.captureZone)}` : ''}.`);
    lines.push(`Scoring: each zone scores the best way of splitting its cards into the sets below - each card counts in at most one set, and cards in no set score nothing. A set is worth the sum of its cards' "${S.valueStat}" stat unless noted, times the zone's multiplier: ${zs.map((z) => `${zn(z.zone)} ×${mult(z)}${z.secret ? ' (kept secret until the end of the game)' : ''}`).join(', ')}.`);
    const Cw = compileSets(project, S);
    const cn = (id) => project.cards.find((c) => c.id === id)?.name || id;
    for (const w of Cw.wild) {
      lines.push(`Wild card: a ${cn(w)} in a set is worth as much as the most valuable other card in that set.`);
    }
    const stackable = stackZones(project).filter((z) => zoneDef(project, z));
    if (stackable.length && S.arrange === 'auto') {
      lines.push(`Your ${stackable.map(zn).join(' and ')} cards are grouped into sets automatically, leaving as few cards alone as possible (and, if there is a choice, the least valuable ones). Grouped sets are safe: other players can only use your lone cards - adding as many of their own cards as they need, one action per card - to complete a set and take it.`);
    } else if (stackable.length) {
      lines.push(`Stacking (free, any time on your own turn, does not use an action): stack cards in your ${stackable.map(zn).join(' or ')} that form a set. A stack always scores as that set - a wild card is worth what it is stacked with - and is safe: other players can only use your unstacked cards to complete a set and take it. Unstacked cards still score in their best arrangement.`);
    } else if (zoneDef(project, S.giveZone)) {
      lines.push(`Only a player's cards that are in no set can be used to complete a set in their ${zn(S.giveZone)}.`);
    }
    if (Number(S.handLimit)) lines.push(`Hand limit: at the end of your turn you must discard down to ${S.handLimit} cards${S.marketDiscard && S.marketDiscard !== 'off' ? `, putting each one on top of a face-up card in the ${zn(S.marketZone)}. Taking a covered card ${S.marketDiscard === 'reveal' ? 'uncovers the card under it (no refill)' : 'takes the cards under it too, each into your hand or another zone you may take into'}` : ''}.`);
    lines.push('Sets:');
    const C = setsC(project);
    for (const cb of C.combos) lines.push(`  • ${cb.label}: ${cb.slots.map((s) => s.text).join(' + ')}${cb.points && cb.points !== 'sum' ? ` - scores ${cb.points} (sum = the cards' values)` : ''}`);
    for (const e of C.errors) lines.push(`  ⚠ ${e}`);
    lines.push({
      lastTurn: `When the ${zn(S.drawZone)} runs out, every player gets one last full turn, ending with the player who took the last card; then the game ends${zs.some((z) => z.secret) ? ', secret zones are revealed and scored,' : ''} and the highest score wins.`,
      round: `When the ${zn(S.drawZone)} runs out, play continues until everyone has had the same number of turns; then the game ends${zs.some((z) => z.secret) ? ', secret zones are revealed and scored,' : ''} and the highest score wins.`,
      now: `When the ${zn(S.drawZone)} runs out the game ends after that turn${zs.some((z) => z.secret) ? '; secret zones are revealed and scored' : ''}, and the highest score wins.`,
      off: 'The game ends only by the end conditions below.',
    }[S.endWhenEmpty] || '');
  } else {
    lines.push('Free-form: players (or AI seats) move cards and apply the rules themselves.');
  }
  for (const r of announcementRules(project)) {
    const missed = {
      catch: 'any other player may catch them until the next player acts',
      auto: 'the penalty is applied automatically',
      none: 'nothing happens (it is only recorded)',
    }[r.ifMissed || 'catch'];
    const pen = [parseInt(r.penaltyDraw, 10) > 0 && isShedding(project) ? `draw ${r.penaltyDraw} card(s)` : '',
      r.penaltyCounter && r.penaltyAmount ? `${r.penaltyAmount} to ${cname(r.penaltyCounter)}` : ''].filter(Boolean).join(' and ');
    lines.push(`Announcement "${r.label}" (id ${r.id}): must be said ${r.check === 'beforePlay' ? 'before' : 'when'} playing a card if ${r.when} ${r.check === 'beforePlay' ? 'before' : 'after'} the play. If a player forgets, ${missed}${pen && r.ifMissed !== 'none' ? `; penalty: ${pen}` : ''}.`);
  }
  if (A.teams === 'partners') lines.push('Partnerships: players sitting opposite each other are a team (with 4 players, seats 1 & 3 against seats 2 & 4).');
  lines.push(`Legal-move checking: ${ENFORCE[A.enforce] || A.enforce}${A.style === 'free' ? ' (free-form games have no move restrictions)' : ''}.`);
  if (A.scoring?.length) {
    lines.push(A.autoScore ? 'Scoring is automatic:' : 'Scoring rules (NOT automated - update counters by hand):');
    for (const r of A.scoring) {
      lines.push(`  • When ${SCORE_EVENTS[r.event] || r.event}, ${SCORE_WHO[r.who] || r.who} adds ${r.expr} to ${cname(r.counter)}${r.when ? ` if ${r.when}` : ''}${r.label ? ` - "${r.label}"` : ''}.`);
    }
  }
  for (const r of A.endWhen || []) {
    lines.push(`Game end: checked after ${END_AT[r.at] || r.at}; ends when ${r.expr} is true for any player. ${r.winner ? `The highest ${cname(r.winner)} wins.` : 'Those players win.'}${r.label ? ` ("${r.label}")` : ''}`);
  }
  return lines;
}
