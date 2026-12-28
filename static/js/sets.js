// Set collection ("tricks" laid in front of a player): pattern parsing and
// best-combination scoring. Pure functions, used by the engine and the editor.
//
// A combo (trick type) is written as card slots joined by "+":
//   "5 villager"                  five Villagers
//   "werewolf + villager"         a Werewolf and exactly one Villager
//   "seer + 3 any distinct"       a Seer and three cards of different types
//   "defender + villager/seer"    a Defender and one Villager or Seer
//   "cupid + 2 any"               a Cupid and any two cards
//   "cannibal + 1 or more villagers"   a Cannibal and at least one Villager
//   "alpha wolf + 0-1 villager"   at most one Villager (a range: 0-1, 2-3, ...)
// A slot names a card (by name or id, plural allowed), several alternatives
// separated by "/", "tag:<tag>", or "any". "distinct" (or "different") means
// the cards in that slot must all be different card types.
// A combo scores the sum of its cards' value stat, or a formula using
// `sum` and `count` (e.g. "sum * 2"). A combo may give some cards another
// value inside it (values: { villager: 2 }).
//
// Player powers (e.g. Weirdwolves spirits) change the combos for one player:
// see compileSets. A card whose value is "same" (or
// "wild" / "copy") is wild: in a trick it is worth as much as the most
// valuable other card in that trick, so its worth depends on what it is
// combined (stacked) with.
//
// The cards in a zone are scored as the best way of splitting them into
// combos: each card belongs to at most one combo, cards in no combo score
// nothing.

import { run as runExpr } from './expr.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function matchCards(token, cards) {
  const byTag = (t) => cards.filter((c) => (c.tags || []).some((x) => norm(x) === t)).map((c) => c.id);
  if (/^tag:/i.test(token)) return byTag(norm(token.slice(4)));
  const n = norm(token);
  const tries = [n, n.replace(/ves$/, 'f'), n.replace(/es$/, ''), n.replace(/s$/, '')];
  for (const t of tries) {
    const found = cards.filter((c) => norm(c.id) === t || norm(c.name) === t);
    if (found.length) return found.map((c) => c.id);
  }
  for (const t of tries) {
    const found = byTag(t);
    if (found.length) return found;
  }
  return [];
}

// "3 any distinct" -> { count: 3, ids: null, distinct: true }
export function parsePattern(pattern, cards) {
  const parts = String(pattern || '').split('+').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { slots: [], error: 'The pattern is empty.' };
  const slots = [];
  for (const part of parts) {
    let rest = part;
    let min = 1;
    let max = 1;
    const m = rest.match(/^(\d+)\s*(?:-\s*(\d+)|(or more))?\s*(?:x\s+|×\s*)?(.*)$/i);
    if (m) {
      min = Number(m[1]);
      max = m[2] ? Number(m[2]) : m[3] ? 20 : min;
      rest = m[4].trim();
    }
    const count = max;
    let distinct = false;
    rest = rest.replace(/\b(distinct|different)\b/gi, () => { distinct = true; return ''; }).replace(/\s+/g, ' ').trim();
    if (!rest || /^(any|cards?|other|others)$/i.test(rest)) rest = 'any';
    if (max < 1 || max > 20 || min > max) return { slots: [], error: `"${part}": the number of cards must be 1-20 (or a range such as 0-1 or "1 or more").` };
    let ids = null;
    if (rest !== 'any') {
      ids = new Set();
      for (const alt of rest.split('/').map((s) => s.trim()).filter(Boolean)) {
        const found = matchCards(alt, cards);
        if (!found.length) return { slots: [], error: `No card is called "${alt}" (use a card name, "tag:..." or "any").` };
        found.forEach((id) => ids.add(id));
      }
    }
    slots.push({ count, min, max, ids, distinct, text: part });
  }
  return { slots, error: '' };
}

// Compiled combos for a project, cached by their definition.
//
// `power` (optional) is one player's power, which changes the combos for that
// player only:
//   { values: { cupid: 4 },                       card values for this player
//     combos: { feast: { pattern, points, values }, ... },  changed combos (by id; a new id adds one;
//                                                             { off: true }: this player cannot make it;
//                                                             { scoreless: true }: it is still a set, which
//                                                             keeps its cards safe, but scores nothing)
//     bonus: [{ card: 'villager', points: 1, afterMultiplier: true }],
//     voidWith: ['seer', ...] }                    a set with any of these cards in it is still
//                                                  a set but scores nothing
// A bonus adds points to every set with that card in it (perCard: for each
// copy of that card in the set); afterMultiplier: the
// points are added after the zone's multiplier (pass the zone's `multiplier`).
const compiled = new Map();
export function compileSets(project, cfg, { power = null, multiplier = 1 } = {}) {
  const valueStat = cfg.valueStat || 'value';
  const pw = power ? { values: power.values || {}, combos: power.combos || {}, bonus: power.bonus || [], voidWith: power.voidWith || [] } : null;
  const m = Number(multiplier) || 1;
  const sig = JSON.stringify([valueStat, cfg.combos, project.cards.map((c) => [c.id, c.name, c.tags, c.stats?.[valueStat]]), pw, pw?.bonus.some((b) => b.afterMultiplier) ? m : 1]);
  if (compiled.has(sig)) return compiled.get(sig);
  const raw = Object.fromEntries(project.cards.map((c) => [c.id, c.stats?.[valueStat]]));
  if (pw) Object.assign(raw, pw.values);
  const values = Object.fromEntries(Object.entries(raw).map(([id, v]) => [id, Number(v) || 0]));
  const wild = new Set(Object.entries(raw).filter(([, v]) => isWildValue(v)).map(([id]) => id));
  const combos = [];
  const errors = [];
  const defs = (cfg.combos || []).map((cb, i) => ({ ...cb, id: cb.id || `combo${i + 1}` }));
  if (pw) {
    for (const [id, ch] of Object.entries(pw.combos)) {
      const i = defs.findIndex((d) => d.id === id);
      if (i >= 0) defs[i] = { ...defs[i], ...ch };
      else defs.push({ id, ...ch });
    }
  }
  for (const [i, cb] of defs.entries()) {
    if (cb.off) continue;
    const { slots, error } = parsePattern(cb.pattern, project.cards);
    if (error) { errors.push(`${cb.label || `Trick ${i + 1}`}: ${error}`); continue; }
    combos.push({ id: cb.id, label: cb.label || cb.pattern, points: String(cb.points || '').trim(), values: cb.values || null, slots, scoreless: !!cb.scoreless, made: !!cb.made });
  }
  const bonus = (pw?.bonus || []).map((b) => ({ card: b.card, points: Number(b.points) || 0, after: !!b.afterMultiplier, perCard: !!b.perCard }));
  const bonusOf = (b, defIds) => b.points * (b.perCard ? defIds.filter((d) => d === b.card).length : defIds.includes(b.card) ? 1 : 0);
  const voidWith = new Set(pw?.voidWith || []);
  const C = { combos, errors, values, wild, bonus, multiplier: m, cache: new Map(), ptsCache: new Map(), sub: { points: new Map(), cover: new Map() } };
  // A set that keeps its cards safe but scores nothing: a scoreless combo, or
  // (voidWith) one holding a card this player's sets cannot score with.
  C.dead = (cb, defIds) => cb.scoreless || (voidWith.size > 0 && defIds.some((d) => voidWith.has(d)));
  // What one card is worth to this player in a set: its value (a spirit's own
  // values included) plus the spirit's bonus for each such card (the Wolf
  // Spirit's Werewolves +2, ...). Wild cards are worth nothing on their own.
  C.worth = (d) => (wild.has(d) ? 0 : values[d] || 0) + bonus.filter((b) => b.perCard && b.card === d).reduce((a, b) => a + (b.after ? b.points / m : b.points), 0);
  // A wild card's worth in a set: the best other card in it.
  C.wildWorth = (w, defIds, val = (d) => values[d] || 0, isWild = (d) => wild.has(d)) =>
    Math.max(0, ...defIds.filter((d) => !isWild(d)).map(val));
  // Points of a set before the zone's multiplier. A bonus added after the
  // multiplier counts here as points / multiplier (so the zone total comes out right);
  // flatOf says how much of the multiplied points came from such bonuses.
  C.flatOf = (defIds) => bonus.filter((b) => b.after).reduce((a, b) => a + bonusOf(b, defIds), 0);
  C.pointsOf = (cb, defIds) => {
    const key = cb.id + '|' + defIds.slice().sort().join(',');
    if (C.ptsCache.has(key)) return C.ptsCache.get(key);
    const own = cb.values || {};
    const isWild = (d) => (d in own ? isWildValue(own[d]) : wild.has(d));
    const val = (d) => (d in own ? Number(own[d]) || 0 : values[d] || 0);
    const sum = defIds.reduce((s, d) => s + (isWild(d) ? C.wildWorth(d, defIds, val, isWild) : val(d)), 0);
    if (C.dead(cb, defIds)) { C.ptsCache.set(key, 0); return 0; } // a set that locks its cards but scores nothing
    let pts = sum;
    if (cb.points && cb.points !== 'sum') {
      try { pts = Number(runExpr(cb.points, { sum, count: defIds.length })) || 0; } catch { pts = 0; }
    }
    if (pts > 0) for (const b of bonus) pts += b.after ? bonusOf(b, defIds) / m : bonusOf(b, defIds);
    C.ptsCache.set(key, pts);
    return pts;
  };
  if (compiled.size > 50) compiled.clear();
  compiled.set(sig, C);
  return C;
}

export const isWildValue = (v) => /^(same|wild|copy|match)$/i.test(String(v ?? '').trim());

// Every way to fill the combo's slots from the counts `c` (indices into
// types) that uses at least one card of type `must`. While `cb` runs, `c`
// has the chosen cards taken out.
function forEachFill(slots, c, must, cb) {
  const chosen = [];
  const rec = (si) => {
    if (si === slots.length) {
      if (chosen.length && (must < 0 || chosen.includes(must))) cb(chosen);
      return;
    }
    const s = slots[si];
    // Each multiset of k cards (min <= k <= max) once: cards are picked in order.
    const pick = (k, from) => {
      if (k >= s.min) rec(si + 1);
      if (k >= s.max) return;
      for (let p = from; p < s.allowed.length; p++) {
        const i = s.allowed[p];
        if (c[i] <= 0) continue;
        c[i]--; chosen.push(i);
        pick(k + 1, s.distinct ? p + 1 : p);
        chosen.pop(); c[i]++;
      }
    };
    pick(0, 0);
  };
  rec(0);
}

// made: also the combos that are only ever made by a card's action (a
// Robbery set): they are never found among loose cards, only kept as made.
function prepare(C, defIds, made = false) {
  const types = [...new Set(defIds)].sort();
  const idx = new Map(types.map((t, i) => [t, i]));
  const counts = types.map(() => 0);
  for (const d of defIds) counts[idx.get(d)]++;
  const combos = C.combos.map((cb) => ({
    cb,
    slots: cb.slots.map((s) => ({ count: s.count, min: s.min ?? s.count, max: s.max ?? s.count, distinct: s.distinct, allowed: types.map((_, i) => i).filter((i) => !s.ids || s.ids.has(types[i])) })),
  })).filter((x) => (made || !x.cb.made) && x.slots.every((s) => s.allowed.length >= (s.distinct ? s.min : Math.min(1, s.min))));
  return { types, idx, counts, combos };
}

// The best split of a multiset of card types into combos.
// -> { total, tricks: [{ id, label, defIds, points }], loose: [defIds] }
// mode 'points' (default): the split that scores the most.
// mode 'cover': the split that leaves the fewest cards in no trick; if there
// is a choice, the least valuable cards are left out (C.worth: with the
// player's spirit bonuses, so a Wolf Spirit keeps its Werewolves in sets
// before its Villagers); then the most points.
// The search is exact up to EXACT_MAX cards. Past that (a zone nobody builds
// in a real game, but simple test players and bots can) its cost explodes, so
// the cards are worked through in mixed chunks of CHUNK: each chunk's best
// split is kept and its loose cards carried into the next. Close to the best
// split, and quick.
const EXACT_MAX = 32;
const CHUNK = 24;
export function bestTricks(C, defIds, mode = 'points') {
  const key = mode + '|' + defIds.slice().sort().join(',');
  if (C.cache.has(key)) return C.cache.get(key);
  if (defIds.length > EXACT_MAX) {
    // Deal the cards out a type at a time, so each chunk has a mix of them.
    const byType = new Map();
    for (const d of defIds.slice().sort()) byType.set(d, (byType.get(d) || 0) + 1);
    const order = [];
    while (order.length < defIds.length) for (const [d, n] of byType) if (n) { order.push(d); byType.set(d, n - 1); }
    const tricks = [];
    const loose = [];
    let carry = [];
    for (let i = 0; i < order.length;) {
      // At most half a chunk is carried on: the rest stay loose.
      if (carry.length > CHUNK / 2) loose.push(...carry.splice(0, carry.length - CHUNK / 2));
      const take = CHUNK - carry.length;
      const part = bestTricks(C, [...carry, ...order.slice(i, i + take)], mode);
      i += take;
      tricks.push(...part.tricks);
      carry = part.loose;
    }
    loose.push(...carry);
    const out = { total: tricks.reduce((a, t) => a + t.points, 0), tricks, loose };
    C.cache.set(key, out);
    return out;
  }
  // 'cover' ranks splits by (cards used, value of the cards used, points) in one number.
  const weight = (ids, pts) => (mode === 'cover' ? ids.length * 1e8 + ids.reduce((s, d) => s + C.worth(d), 0) * 1e4 + pts : pts);
  const { types, idx, counts, combos } = prepare(C, defIds);
  // The best split of what is left depends only on which cards are left, so
  // the answers are kept (by card names, in C.sub) for later calls too: a
  // bot weighing its moves asks about zones that differ by a card or two,
  // and big zones would otherwise take seconds each time.
  const memo = C.sub[mode === 'cover' ? 'cover' : 'points'];
  if (memo.size > 400000) memo.clear();
  const keyOf = (c) => {
    let k = '';
    for (let i = 0; i < c.length; i++) if (c[i]) k += types[i] + '*' + c[i] + ',';
    return k;
  };
  const best = (c) => {
    const k = keyOf(c);
    const got = memo.get(k);
    if (got) return got;
    const t0 = c.findIndex((x) => x > 0);
    let res = { v: 0, pick: null, skip: null };
    if (t0 >= 0) {
      c[t0]--;
      res = { v: best(c).v, pick: null, skip: types[t0] };
      c[t0]++;
      for (const x of combos) {
        forEachFill(x.slots, c, t0, (chosen) => {
          const ids = chosen.map((i) => types[i]);
          const pts = C.pointsOf(x.cb, ids);
          const dead = C.dead(x.cb, ids);
          if (pts <= 0 && !dead) return;
          const v = weight(ids, pts) + (dead ? 1e-6 : 0) + best(c).v;
          if (v > res.v) res = { v, pick: { cb: x.cb, ids, pts }, skip: null };
        });
      }
    }
    memo.set(k, res);
    return res;
  };
  const c = counts.slice();
  best(c);
  const tricks = [];
  const loose = [];
  for (let guard = 0; guard < 500; guard++) {
    const r = memo.get(keyOf(c)) || best(c);
    if (!r.pick && r.skip == null) break;
    if (r.pick) {
      for (const d of r.pick.ids) c[idx.get(d)]--;
      tricks.push({ id: r.pick.cb.id, label: r.pick.cb.label, defIds: r.pick.ids.slice(), points: r.pick.pts });
    } else {
      c[idx.get(r.skip)]--;
      loose.push(r.skip);
    }
  }
  const out = { total: tricks.reduce((s, t) => s + t.points, 0), tricks, loose };
  if (C.cache.size > 5000) C.cache.clear();
  C.cache.set(key, out);
  return out;
}

// The most valuable single combo that uses `extra` together with some of
// `pool` (e.g. a card given to another player plus their loose cards).
// -> { id, label, defIds, points } or null
// rank(defIds, points) picks between sets (default: the most points).
export function bestTrickWith(C, pool, extra, rank = null) {
  const all = [...pool, extra];
  const { types, idx, counts, combos } = prepare(C, all);
  const must = idx.get(extra);
  let best = null;
  for (const x of combos) {
    forEachFill(x.slots, counts, must, (chosen) => {
      const defIds = chosen.map((i) => types[i]);
      const pts = C.pointsOf(x.cb, defIds);
      if (pts <= 0) return;
      const r = rank ? rank(defIds, pts) : pts;
      if (!best || r > best.rank) best = { id: x.cb.id, label: x.cb.label, defIds, points: pts, rank: r };
    });
  }
  return best;
}

// Give each trick real cards: `uids` are the zone's cards, defOf(uid) -> type.
export function assignCards(result, uids, defOf) {
  const left = uids.slice();
  const take = (d) => {
    const i = left.findIndex((u) => defOf(u) === d);
    return i < 0 ? null : left.splice(i, 1)[0];
  };
  const tricks = result.tricks.map((t) => ({ ...t, cards: t.defIds.map(take).filter(Boolean) }));
  return { total: result.total, tricks, loose: left };
}

// The best combo made of exactly these cards (all of them), e.g. a stack a
// player has put together. -> { id, label, defIds, points } or null
// made: a set a card's action made (a Robbery set), which may be a made-only combo.
export function matchGroup(C, defIds, made = false) {
  if (!defIds.length) return null;
  const { types, idx, counts, combos } = prepare(C, defIds, made);
  const must = idx.get(defIds[0]);
  let best = null;
  for (const x of combos) {
    forEachFill(x.slots, counts, must, (chosen) => {
      if (counts.some((n) => n > 0)) return; // some cards left over
      const ids = chosen.map((i) => types[i]);
      const pts = C.pointsOf(x.cb, ids);
      if ((pts > 0 || C.dead(x.cb, ids)) && (!best || pts > best.points)) best = { id: x.cb.id, label: x.cb.label, defIds: ids, points: pts };
    });
  }
  return best;
}

// Every combo (each mix of card types once) that uses ALL of `extras`
// together with some of `pool` - at least one. -> [{ id, label, defIds, points }]
export function tricksUsing(C, pool, extras, limit = 200) {
  if (!extras.length) return [];
  const { types, idx, counts, combos } = prepare(C, [...pool, ...extras]);
  const need = {};
  for (const d of extras) need[d] = (need[d] || 0) + 1;
  const must = idx.get(extras[0]);
  const out = new Map();
  for (const x of combos) {
    forEachFill(x.slots, counts, must, (chosen) => {
      if (out.size >= limit) return;
      const defIds = chosen.map((i) => types[i]);
      const have = {};
      for (const d of defIds) have[d] = (have[d] || 0) + 1;
      if (Object.entries(need).some(([d, n]) => (have[d] || 0) < n)) return;
      if (defIds.length <= extras.length) return;
      const pts = C.pointsOf(x.cb, defIds);
      const key = `${x.cb.id}:${defIds.slice().sort().join(',')}`;
      if ((pts > 0 || C.dead(x.cb, defIds)) && !out.has(key)) out.set(key, { id: x.cb.id, label: x.cb.label, defIds, points: pts });
    });
  }
  return [...out.values()];
}

// The most valuable single combo that uses ALL of `extras` together with some
// of `pool` - at least one - (cards put into another player's zone to complete
// a trick there).
// -> { id, label, defIds, points } or null
export function bestTrickUsing(C, pool, extras) {
  if (!extras.length) return null;
  const all = [...pool, ...extras];
  const { types, idx, counts, combos } = prepare(C, all);
  const need = {};
  for (const d of extras) need[d] = (need[d] || 0) + 1;
  const must = idx.get(extras[0]);
  let best = null;
  for (const x of combos) {
    forEachFill(x.slots, counts, must, (chosen) => {
      const defIds = chosen.map((i) => types[i]);
      const have = {};
      for (const d of defIds) have[d] = (have[d] || 0) + 1;
      if (Object.entries(need).some(([d, n]) => (have[d] || 0) < n)) return;
      if (defIds.length <= extras.length) return; // must use at least one card from the pool
      const pts = C.pointsOf(x.cb, defIds);
      if (pts > 0 && (!best || pts > best.points)) best = { id: x.cb.id, label: x.cb.label, defIds, points: pts };
    });
  }
  return best;
}
