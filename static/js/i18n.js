// Localisation for the player (play.html): every piece of text a player
// reads goes through t() here, and each language's words live in one
// dictionary, static/js/locales/<code>.js.
//
// Messages are keyed by their English text (as gettext does): the code stays
// readable, English needs no dictionary, and a message with no translation
// yet simply shows in English. tools/i18n_check.mjs lists the messages in the
// code and what each language is missing (tests/js/i18n.test.js runs it).
//
//   t('Your turn')                              plain text
//   t('{name} took {card}', { name, card })     with values put in
//   tn(n, '{n} card', '{n} cards')              a count: each language has its
//                                               own plural forms (Welsh has six:
//                                               zero, one, two, few, many, other)
//   tx('zone', 'Day')                           the same English with another
//                                               meaning (a context)
//
// A dictionary can also give ordinal(n) ("1af") and list(items, type) for
// its own grammar, and art: translated card pictures.
//
// In a dictionary, a message is "English": "Translation", a plural is
// "English other form": { one: '…', two: '…', few: '…', many: '…', other: '…' },
// and one with a context is "context\u0004English".
//
// The game's own words (card names, rules, sets, spirits, zones, options) are
// translated the same way, by localizeProject, as a game is loaded; card art
// with words on it can be swapped for a translated copy (a dictionary's art).
//
// A test language, en-XA, makes every message longer and accented (and
// marks it), so layouts can be checked for longer words without a real
// translation: add #lang=en-XA to the page address.

import { named } from './names.js';
import cy from './locales/cy.js';

const CATALOGS = { cy };
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'cy', name: 'Cymraeg' },
];
export const PSEUDO = 'en-XA';
const KEY = 'cgtb.lang';
const CTX = '\u0004';

let current = 'en';
let catalog = null;
let plurals = new Intl.PluralRules('en');
const missingSeen = new Set();

// Marks a message to be translated later, where it is used (a list made
// before the language is known): the extractor finds it, t() translates it.
export const N_ = (s) => s;

export const locale = () => current;
export const isPseudo = () => current === PSEUDO;

// The language: the page address (#lang=cy), then the player's choice on this
// device, then the browser's languages; English otherwise.
export function detectLocale() {
  const fromHash = globalThis.location?.hash?.match(/(?:^|[#&])lang=([A-Za-z-]+)/)?.[1];
  if (fromHash && (fromHash === PSEUDO || known(fromHash))) return fromHash;
  try {
    const saved = globalThis.localStorage?.getItem(KEY);
    if (saved && known(saved)) return saved;
  } catch { /* private window */ }
  for (const l of globalThis.navigator?.languages || []) {
    const code = String(l).toLowerCase().split('-')[0];
    if (known(code)) return code;
  }
  return 'en';
}
const known = (code) => LANGUAGES.some((l) => l.code === code);

export function setLocale(code, { remember = false } = {}) {
  current = code === PSEUDO || known(code) ? code : 'en';
  catalog = CATALOGS[current]?.messages || null;
  plurals = new Intl.PluralRules(current === PSEUDO ? 'en' : current);
  if (globalThis.document?.documentElement) {
    document.documentElement.lang = current === PSEUDO ? 'en' : current;
    document.documentElement.dataset.locale = current;
  }
  if (remember) {
    try { globalThis.localStorage?.setItem(KEY, current); } catch { /* private window */ }
  }
  return current;
}

const fill = (s, params) => (params ? String(s).replace(/\{(\w+)\}/g, (m, k, at, all) => (k in params && params[k] != null ? named(params[k], all.slice(0, at)) : m)) : String(s));

function lookup(key, msg) {
  if (!catalog) return undefined;
  const hit = catalog[key];
  if (hit === undefined && !missingSeen.has(key)) {
    missingSeen.add(key);
    if (globalThis.location && /(?:^|[#&])debug=1/.test(globalThis.location.hash || '')) console.warn(`[i18n] no ${current} for:`, msg);
  }
  return hit;
}

export function t(msg, params) {
  if (msg == null || msg === '') return msg;
  if (current === PSEUDO) return pseudo(fill(msg, params));
  const hit = lookup(msg, msg);
  return fill(typeof hit === 'string' ? hit : msg, params);
}

// fallback: what to show with no translation (the message itself otherwise).
export function tx(ctx, msg, params, fallback = msg) {
  if (current === PSEUDO) return pseudo(fill(fallback, params));
  const hit = lookup(`${ctx}${CTX}${msg}`, msg);
  return fill(typeof hit === 'string' ? hit : fallback, params);
}

// A message with a count: one and other are the English forms; {n} is the count.
export function tn(n, one, other, params) {
  const p = { n, ...params };
  if (current === PSEUDO) return pseudo(fill(n === 1 ? one : other, p));
  const hit = lookup(other, other);
  if (hit && typeof hit === 'object') return fill(hit[plurals.select(n)] ?? hit.other ?? other, p);
  if (typeof hit === 'string') return fill(hit, p);
  return fill(n === 1 ? one : other, p);
}

// A message the engine logged as a template and its values ({ id, one?,
// params }: see logMsg in engine.js), in the current language. The values
// (card, set, zone and player names) are translated too where the dictionary
// has them. context: a variant of the message to try first, e.g. 'you' for
// the player's own moves told to them ("You took…").
export function renderMessage(m, { context = null } = {}) {
  if (!m?.id) return '';
  const n = m.params?.n;
  let hit;
  if (catalog && context) hit = catalog[`${context}${CTX}${m.id}`];
  if (hit === undefined) hit = lookup(m.id, m.id);
  let tpl = m.one && n === 1 ? m.one : m.id;
  if (current === PSEUDO) tpl = pseudo(tpl);
  else if (hit && typeof hit === 'object') tpl = hit[plurals.select(n)] ?? hit.other ?? tpl;
  else if (typeof hit === 'string') tpl = hit;
  const word = (x) => (typeof x === 'number' || current === PSEUDO || !catalog ? String(x) : (typeof catalog[x] === 'string' ? catalog[x] : String(x)));
  const article = (x) => (current === 'en' ? (/^The \p{Lu}/u.test(x) ? x : `${/^[aeiou]/i.test(x) ? 'an' : 'a'} ${x}`) : x);
  return tpl.replace(/\{(\w+)(\|a)?\}/g, (all, k, a, at) => named(fill1(all, k, a), tpl.slice(0, at)));
  function fill1(all, k, a) {
    const v = m.params?.[k];
    if (v == null) return all;
    const one = (x) => (Array.isArray(x) ? `${word(x[0])} (${word(x[1])})` : x && typeof x === 'object' ? renderMessage(x) : a ? article(word(x)) : word(x));
    if (Array.isArray(v)) return v.map(one).join(', ');
    if (typeof v === 'object') return v.id ? renderMessage(v) : v.or ? list(v.or.map(one), 'disjunction') : v.plus ? v.plus.map(one).join(' + ') : list((v.and || []).map(one));
    return one(v);
  }
}

// "1st", "2nd" in the current language (a dictionary can give its own
// ordinal(n); CLDR has the plural kinds of ordinals but not their endings).
export function ordinal(n) {
  const own = CATALOGS[current]?.ordinal;
  if (own) return own(n);
  if (current === PSEUDO) return pseudo(englishOrdinal(n));
  return englishOrdinal(n);
}
const englishOrdinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// "A, B and C" in the current language.
export function list(items, type = 'conjunction') {
  const xs = items.filter((x) => x != null && x !== '').map((x, i) => (i ? named(x, ' ') : String(x)));
  // (A dictionary can join its own way, e.g. Welsh "a"/"ac" with its mutation.)
  const own = CATALOGS[current]?.list;
  if (own) return own(xs, type);
  // (British English: no comma before the last 'and'.)
  try { return new Intl.ListFormat(current === PSEUDO || current === 'en' ? 'en-GB' : current, { type }).format(xs); } catch { return xs.join(', '); }
}

// The messages asked for that this language has no words for (this session).
export const missing = () => [...missingSeen];

// ---------------------------------------------------------------- the test language
const ACCENT = { a: 'à', e: 'é', i: 'î', o: 'ö', u: 'ü', y: 'ý', A: 'Å', E: 'É', I: 'Î', O: 'Ö', U: 'Ü', c: 'ç', n: 'ñ', s: 'š', z: 'ž' };
export function pseudo(s) {
  // Accented letters (not in {values}), about 40% longer, marked at each end.
  let out = '';
  let depth = 0;
  for (const ch of String(s)) {
    if (ch === '{') depth++;
    out += depth ? ch : (ACCENT[ch] || ch);
    if (ch === '}') depth = Math.max(0, depth - 1);
  }
  const words = out.split(' ');
  const longer = words.map((w, i) => (w.length > 3 && i % 2 === 0 ? `${w}${w.slice(1, Math.ceil(w.length * 0.8))}` : w)).join(' ');
  return `⟦${longer}⟧`;
}

// ---------------------------------------------------------------- the game's own words
// A card picture in the current language (its translated copy, if there is one).
export { named };
export const localArt = (path) => CATALOGS[current]?.art?.[path] || path;

// A copy of a project with its names and texts in the current language
// (whatever has a translation), and translated card art where there is some.
// The project itself is never changed (nor saved translated).
export function localizeProject(project) {
  if (!project || current === 'en') return project;
  const p = JSON.parse(JSON.stringify(project));
  const tr = (o, k) => { if (o && typeof o[k] === 'string' && o[k]) o[k] = t(o[k]); };
  const art = CATALOGS[current]?.art || {};
  const img = (o, k) => { if (o && art[o[k]]) o[k] = art[o[k]]; };
  tr(p, 'name'); tr(p, 'description');
  for (const k of Object.keys(p.rules || {})) tr(p.rules, k);
  for (const c of p.cards || []) {
    // "Value 3" (and the wild cards' line): one message for all of them, and
    // marked so the card's page does not repeat what it already says.
    const value = String(c.description || '').match(/^Value (\d+)$/);
    if (value || /^(wild|worth)\b/i.test(c.description || '')) c.valueOnly = true;
    if (value) c.description = t('Value {n}', { n: value[1] }); else tr(c, 'description');
    tr(c, 'name'); tr(c, 'rules'); ['image', 'thumb', 'thumbSmall'].forEach((k) => img(c, k)); }
  // A zone's short name ("Day" for "Day sets") too.
  for (const z of p.zones || []) { if (z.name) z.shortName = tx('short name', z.name, null, z.name.replace(/ sets$/i, '')); tr(z, 'name'); tr(z, 'description'); }
  for (const c of p.counters || []) tr(c, 'name');
  const S = p.automation?.sets;
  for (const c of S?.combos || []) { tr(c, 'label'); tr(c, 'description'); }
  // A spirit's short name ("Moon" for "Moon Spirit"), as its own message.
  for (const s of S?.powers?.list || []) { s.shortName = tx('short name', s.name, null, s.name.replace(/ Spirit$/, '')); tr(s, 'name'); tr(s, 'text'); ['image', 'thumb', 'thumbSmall'].forEach((k) => img(s, k)); }
  for (const v of p.variants || []) {
    tr(v, 'label'); tr(v, 'description');
    for (const c of v.choices || []) {
      tr(c, 'label'); tr(c, 'text'); tr(c, 'description');
      for (const k of Object.keys(c.set || {})) if (setText(k)) tr(c.set, k);
    }
  }
  // Puzzles: tile and level names.
  for (const x of p.puzzle?.tiles || []) tr(x, 'name');
  for (const l of p.puzzle?.levels || []) tr(l, 'name');
  for (const x of p.puzzle?.specials || []) tr(x, 'label');
  return p;
}

// An option's settings that are words to read (rules, labels), not values.
const setText = (k) => /^rules\.|\.label$|^cards\.\d+\.rules$/.test(k);

// Every text localizeProject would translate (for tools/i18n_check.mjs).
export function projectStrings(project) {
  const out = new Set();
  const add = (o, k) => { if (o && typeof o[k] === 'string' && o[k].trim()) out.add(o[k]); };
  add(project, 'name'); add(project, 'description');
  for (const k of Object.keys(project.rules || {})) add(project.rules, k);
  for (const c of project.cards || []) { add(c, 'name'); add(c, 'rules'); add(c, 'description'); }
  for (const z of project.zones || []) { add(z, 'name'); add(z, 'description'); }
  for (const c of project.counters || []) add(c, 'name');
  const S = project.automation?.sets;
  for (const c of S?.combos || []) { add(c, 'label'); add(c, 'description'); }
  for (const s of S?.powers?.list || []) { add(s, 'name'); add(s, 'text'); }
  for (const v of project.variants || []) {
    add(v, 'label'); add(v, 'description');
    for (const c of v.choices || []) {
      add(c, 'label'); add(c, 'text'); add(c, 'description');
      for (const k of Object.keys(c.set || {})) if (setText(k)) add(c.set, k);
    }
  }
  for (const x of project.puzzle?.tiles || []) add(x, 'name');
  for (const l of project.puzzle?.levels || []) add(l, 'name');
  for (const x of project.puzzle?.specials || []) add(x, 'label');
  return [...out];
}

setLocale('en');
