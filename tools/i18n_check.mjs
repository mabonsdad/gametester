#!/usr/bin/env node
// The player's messages and what each language is missing.
//
//   node tools/i18n_check.mjs            every language: counts, and problems
//   node tools/i18n_check.mjs cy         one language: lists what it lacks
//   node tools/i18n_check.mjs cy --json  the same as JSON (missing, extra, bad)
//   node tools/i18n_check.mjs --list     every message (for a new dictionary)
//
// Messages are found in the code (t, tn, tx, N_, M, MN and the engine's
// logMsg / logMsgN templates, written with a plain string), in the themes,
// and in the built-in Werewolves: Spirits game (its cards, sets, spirits,
// zones, rules and options: what localizeProject translates) and the Greed
// puzzle.
//
// A translation must keep the message's {values} (the same names, none
// added); a plural must give the forms its language needs. Exit code 1 when
// something is wrong (a missing message is reported, not an error, unless
// --strict).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CTX = '\u0004';

// The files the player reads text from (the editor stays in English).
export const SOURCES = ['static/js/player.js', 'static/js/tour.js', 'static/js/tips.js', 'static/js/progress.js', 'static/js/ui.js', 'static/js/engine.js',
  // The puzzle player and the game widgets it uses.
  'static/js/puzzle/player.js', 'static/js/widgets/duelpanel.js', 'static/js/widgets/hud.js', 'static/js/widgets/countdown.js', 'static/js/widgets/tally.js', 'static/js/widgets/scoretable.js'];

// ---------------------------------------------------------------- reading the code
// The arguments of a call starting just after its '(' -> [source text, ...],
// split at top-level commas (strings, templates and brackets skipped over).
function callArgs(src, at) {
  const args = [];
  let depth = 0;
  let start = at;
  let i = at;
  const skipString = (q) => {
    i++;
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') i++;
      else if (q === '`' && src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        let d = 1;
        while (i < src.length && d) {
          if (src[i] === '{') d++;
          else if (src[i] === '}') d--;
          else if (src[i] === "'" || src[i] === '"' || src[i] === '`') { skipString(src[i]); }
          if (d) i++;
        }
      }
      i++;
    }
  };
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') { skipString(c); continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) { args.push(src.slice(start, i)); return args; }
      depth--;
    } else if (c === ',' && depth === 0) { args.push(src.slice(start, i)); start = i + 1; }
  }
  return args;
}

// A plain string literal -> its value (null for anything else).
function literal(text) {
  const s = text.trim();
  if (!/^(['"`])[\s\S]*\1$/.test(s)) return null;
  if (s[0] === '`' && s.includes('${')) return null;
  // Only one literal (not 'a' + 'b', not 'a' ? ... ).
  const q = s[0];
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === q) return null;
  }
  try { return Function(`"use strict"; return (${s});`)(); } catch { return null; }
}

// Every message in the code: key -> { msg, one, plural, files }.
export function codeMessages(files = SOURCES) {
  const out = new Map();
  const add = (key, info, file) => {
    const old = out.get(key);
    if (old) { old.files.add(file); if (info.one && !old.one) old.one = info.one; if (info.plural) old.plural = true; return; }
    out.set(key, { ...info, files: new Set([file]) });
  };
  // name -> where its strings are: [index of the message, index of the
  // singular form (plurals), index of a context].
  const CALLS = {
    t: { msg: 0 }, N_: { msg: 0 }, M: { msg: 0 },
    tn: { msg: 2, one: 1 }, MN: { msg: 2, one: 1 },
    tx: { msg: 1, ctx: 0 },
    logMsg: { msg: 0 }, logMsgN: { msg: 2, one: 1 },
  };
  // (Not a method such as x.t(...), but after a spread: ...M(...).)
  const re = /(?<![\w$])(?<!(?:^|[^.])\.)(t|N_|M|tn|MN|tx|logMsg|logMsgN)\(/g;
  for (const file of files) {
    const src = readFileSync(join(ROOT, file), 'utf8');
    // (Not the definitions themselves.)
    for (const m of src.matchAll(re)) {
      if (/(?:function|const)\s+$/.test(src.slice(Math.max(0, m.index - 20), m.index))) continue;
      const how = CALLS[m[1]];
      const args = callArgs(src, m.index + m[0].length);
      const msg = literal(args[how.msg] ?? '');
      if (msg == null) continue;
      const one = how.one != null ? literal(args[how.one] ?? '') : null;
      const ctx = how.ctx != null ? literal(args[how.ctx] ?? '') : null;
      if (how.ctx != null && ctx == null) continue;
      add(ctx ? `${ctx}${CTX}${msg}` : msg, { msg, one, plural: how.one != null }, file);
    }
  }
  return out;
}

// The theme words the player shows (through t()).
export async function themeMessages() {
  const { THEMES } = await import(pathToFileURL(join(ROOT, 'static/js/themes.js')));
  const out = new Set();
  for (const th of Object.values(THEMES)) {
    for (const k of ['feedTitle', 'feedShort', 'start', 'tagline', 'premise', 'yourTurn']) if (th[k]) out.add(th[k]);
    for (const [name] of th.opponents || []) out.add(name);
  }
  return out;
}

// The built-in game's own words (cards, sets, spirits, rules...), with the
// short names localizeProject asks for as their own messages.
export async function gameMessages() {
  const { werewolfProject } = await import(pathToFileURL(join(ROOT, 'static/js/model.js')));
  const { greedProject } = await import(pathToFileURL(join(ROOT, 'static/js/puzzle/samples.js')));
  const { projectStrings } = await import(pathToFileURL(join(ROOT, 'static/js/i18n.js')));
  const p = werewolfProject();
  const out = new Set(projectStrings(p).filter((s) => !/^Value \d+$/.test(s)));
  // The sample puzzle (its rules, tile and level names).
  for (const s of projectStrings({ ...greedProject(), zones: [], counters: [] })) out.add(s);
  for (const z of p.zones || []) if (z.name) out.add(`short name${CTX}${z.name}`);
  for (const s of p.automation?.sets?.powers?.list || []) if (s.name) out.add(`short name${CTX}${s.name}`);
  return out;
}

// Every message: key -> { msg, one, plural, from }.
export async function allMessages() {
  const all = new Map();
  for (const [k, v] of codeMessages()) all.set(k, { msg: v.msg, one: v.one, plural: v.plural, from: [...v.files].join(', ') });
  for (const k of await themeMessages()) if (!all.has(k)) all.set(k, { msg: k, plural: false, from: 'themes' });
  for (const k of await gameMessages()) if (!all.has(k)) all.set(k, { msg: k.split(CTX).pop(), plural: false, from: 'game' });
  return all;
}

// ---------------------------------------------------------------- checking a language
const holes = (s) => new Set([...String(s).matchAll(/\{(\w+)(?:\|a)?\}/g)].map((m) => m[1]));
const sameHoles = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export async function loadCatalog(code) {
  return (await import(pathToFileURL(join(ROOT, `static/js/locales/${code}.js`)))).default;
}

// -> { missing: [keys], extra: [keys], bad: [{ key, why }] }
export function checkCatalog(all, catalog, code) {
  const messages = catalog.messages || {};
  const missing = [];
  const bad = [];
  const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
  for (const [key, info] of all) {
    const tr = messages[key];
    if (tr === undefined) { missing.push(key); continue; }
    // A plural's {n} may be left out of a form (as English "one card").
    const want = holes(info.msg);
    const ok = (s) => {
      const got = holes(s);
      if (info.plural) { got.add('n'); want.add('n'); }
      return sameHoles(got, want);
    };
    if (typeof tr === 'string') {
      if (!ok(tr)) bad.push({ key, why: `values differ: has {${[...holes(tr)].join('}, {')}}, wants {${[...holes(info.msg)].join('}, {')}}` });
    } else if (tr && typeof tr === 'object') {
      if (!info.plural) { bad.push({ key, why: 'plural forms for a message without a count' }); continue; }
      if (!tr.other) bad.push({ key, why: 'no "other" form' });
      for (const f of forms) if (tr[f] === undefined && !tr.other) bad.push({ key, why: `no "${f}" form` });
      for (const [f, s] of Object.entries(tr)) if (!ok(s)) bad.push({ key, why: `"${f}" form: values differ` });
    } else bad.push({ key, why: 'not text' });
  }
  // Messages the code no longer has ('you' variants of engine messages are kept
  // while the message itself is still there).
  const extra = Object.keys(messages).filter((k) => !all.has(k) && !(k.startsWith(`you${CTX}`) && all.has(k.slice(4))));
  for (const k of Object.keys(messages)) {
    if (!k.startsWith(`you${CTX}`) || !all.has(k.slice(4))) continue;
    const info = all.get(k.slice(4));
    const tr = messages[k];
    const want = holes(info.msg);
    const forms2 = typeof tr === 'string' ? [tr] : Object.values(tr || {});
    for (const s of forms2) { const got = holes(s); if (info.plural) { got.add('n'); want.add('n'); } if (![...got].every((x) => want.has(x))) bad.push({ key: k, why: 'values not in the message' }); }
  }
  return { missing, extra, bad };
}

// ---------------------------------------------------------------- command line
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const strict = args.includes('--strict');
  const all = await allMessages();
  if (args.includes('--list')) {
    for (const [k, v] of all) console.log(JSON.stringify(v.plural ? { key: k, one: v.one, from: v.from } : { key: k, from: v.from }));
    process.exit(0);
  }
  const { LANGUAGES } = await import(pathToFileURL(join(ROOT, 'static/js/i18n.js')));
  const codes = args.filter((a) => !a.startsWith('--'));
  const which = codes.length ? codes : LANGUAGES.map((l) => l.code).filter((c) => c !== 'en');
  let failed = false;
  for (const code of which) {
    const r = checkCatalog(all, await loadCatalog(code), code);
    if (json) { console.log(JSON.stringify({ code, total: all.size, ...r }, null, 2)); } else {
      console.log(`${code}: ${all.size - r.missing.length} of ${all.size} messages translated; ${r.bad.length} problems; ${r.extra.length} no longer used`);
      for (const b of r.bad) console.log(`  problem: ${JSON.stringify(b.key)}: ${b.why}`);
      if (codes.length) {
        for (const k of r.missing) console.log(`  missing: ${JSON.stringify(k)}  (${all.get(k).from})`);
        for (const k of r.extra) console.log(`  unused: ${JSON.stringify(k)}`);
      }
    }
    if (r.bad.length || (strict && r.missing.length)) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
