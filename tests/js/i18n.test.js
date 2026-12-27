// Localisation: the dictionaries cover every message and keep its values,
// plurals and lists follow each language, the game's own words are
// translated, and the engine's moves can be told in any language without a
// player's hidden cards leaking to the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const i18n = await import('../../static/js/i18n.js');
const { allMessages, checkCatalog, codeMessages, loadCatalog } = await import('../../tools/i18n_check.mjs');
const { normalizeProject, werewolfProject } = await import('../../static/js/model.js');
const { activePlayer, apply, createGame, legalMoves, setsBotTurn } = await import('../../static/js/engine.js');
const { withoutCards } = await import('../../static/js/progress.js');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const after = (fn) => { try { return fn(); } finally { i18n.setLocale('en'); } };

test('every language has every message, with the same {values}', async () => {
  const all = await allMessages();
  assert.ok(all.size > 500, `found ${all.size} messages`);
  for (const { code } of i18n.LANGUAGES.filter((l) => l.code !== 'en')) {
    const r = checkCatalog(all, await loadCatalog(code), code);
    assert.deepEqual(r.bad, [], `${code}: messages whose values or plural forms are wrong`);
    assert.deepEqual(r.missing, [], `${code}: messages with no translation (node tools/i18n_check.mjs ${code})`);
    assert.deepEqual(r.extra, [], `${code}: messages no longer in the code`);
  }
});

test('the extractor reads plain strings, plurals and contexts from the code', () => {
  const m = codeMessages(['static/js/tour.js', 'static/js/engine.js']);
  assert.ok(m.has('How to Play'));
  assert.equal(m.get('Hand limit: {n} cards').one, 'Hand limit: {n} card');
  assert.ok(m.get('Hand limit: {n} cards').plural);
  assert.ok(m.has('{who} took {card|a}.'), 'the engine\'s move templates');
});

test('no player text is built from English pieces the dictionary cannot see', () => {
  // Strings put straight into the page in the player's files: anything with
  // two or more English words should go through t() (checked loosely).
  for (const f of ['static/js/tour.js', 'static/js/progress.js']) {
    const known = new Set([...codeMessages([f]).values()].flatMap((m) => [m.msg, m.one]));
    const src = readFileSync(join(ROOT, f), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    const bare = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'")).filter((x) => /^[A-Z][a-z]+ [a-z]+/.test(x))
      .filter((s) => !known.has(s) && !/^(Werewolves|Esc)\b/.test(s));
    assert.deepEqual(bare, [], `${f}: English text not marked for translation`);
  }
});

test('t, tn and tx: values, Welsh plural forms, contexts and the English fallback', () => after(() => {
  assert.equal(i18n.t('Turn {n}', { n: 3 }), 'Turn 3');
  assert.equal(i18n.tn(1, '{n} point', '{n} points'), '1 point');
  assert.equal(i18n.tn(2, '{n} point', '{n} points'), '2 points');
  i18n.setLocale('cy');
  assert.equal(i18n.locale(), 'cy');
  assert.equal(i18n.t('Turn {n}', { n: 3 }), 'Tro 3');
  assert.equal(i18n.t('No such message, so English'), 'No such message, so English');
  assert.equal(i18n.tn(1, '{n} person', '{n} people'), '1 person');
  assert.equal(i18n.tn(5, '{n} person', '{n} people'), '5 o bobl');
  assert.equal(i18n.tx('short name', 'Day sets'), 'Dydd');
  assert.equal(i18n.tx('short name', 'Not a zone', null, 'fallback'), 'fallback');
  i18n.setLocale('xx');
  assert.equal(i18n.locale(), 'en', 'an unknown language is English');
}));

test('lists and ordinals follow the language (Welsh "a"/"ac" and its mutation)', () => after(() => {
  assert.equal(i18n.list(['Seer', 'Witch', 'Cupid']), 'Seer, Witch and Cupid', 'British English: no comma before "and"');
  assert.equal(i18n.list(['Seer', 'Witch'], 'disjunction'), 'Seer or Witch');
  assert.equal(i18n.ordinal(2), '2nd');
  assert.equal(i18n.ordinal(13), '13th');
  i18n.setLocale('cy');
  assert.equal(i18n.list(['Gwrach', 'Ciwpid']), 'Gwrach a Chiwpid');
  assert.equal(i18n.list(['Gwrach', 'Amddiffynnwr']), 'Gwrach ac Amddiffynnwr');
  assert.equal(i18n.list(['Ava', 'Eli', 'Ben'], 'disjunction'), 'Ava, Eli neu Ben');
  assert.deepEqual([1, 2, 3, 5, 7, 11].map(i18n.ordinal), ['1af', '2il', '3ydd', '5ed', '7fed', '11eg']);
}));

test('the test language is longer, accented and marked, and keeps its {values}', () => after(() => {
  i18n.setLocale(i18n.PSEUDO);
  const s = i18n.t('Your turn: {n} actions', { n: 2 });
  assert.match(s, /^⟦.*⟧$/);
  assert.match(s, /2/);
  assert.ok(s.length > 'Your turn: 2 actions'.length * 1.2);
  assert.match(i18n.pseudo('{card} took'), /\{card\}/, 'values are not accented');
}));

test('localizeProject translates the game\'s words and never changes the project', () => after(() => {
  const p = werewolfProject();
  const before = JSON.stringify(p);
  assert.equal(i18n.localizeProject(p), p, 'English: the project itself');
  i18n.setLocale('cy');
  const w = i18n.localizeProject(p);
  assert.equal(JSON.stringify(p), before, 'the project is not changed');
  assert.notEqual(w.name, p.name);
  const seer = w.cards.find((c) => c.id === 'seer');
  assert.equal(seer.name, 'Dewin');
  assert.equal(seer.image, 'img/weirdwolves/seer.cy.webp', 'Welsh card art');
  assert.equal(seer.thumb, 'img/weirdwolves/thumbs/seer.webp', 'thumbs have no words: the same in every language');
  assert.match(seer.description, /^Gwerth \d+$/);
  assert.ok(seer.valueOnly);
  assert.equal(w.zones.find((z) => z.id === 'day' || z.name === 'Setiau Dydd')?.shortName ?? w.zones.find((z) => z.shortName === 'Dydd')?.shortName, 'Dydd');
  const sun = w.automation.sets.powers.list.find((s) => s.id === 'sun');
  assert.equal(sun.shortName, 'Haul');
  assert.equal(w.automation.sets.combos.find((c) => c.label === 'Swper')?.label, 'Swper');
}));

test('translated card art: every copy exists, and art for cards still to be earned is translated too', () => after(() => {
  for (const { code } of i18n.LANGUAGES.filter((l) => l.code !== 'en')) {
    i18n.setLocale(code);
    // (The Robber and the Sheriff have no art yet.)
    for (const path of new Set(werewolfProject().cards.map((c) => c.image).concat(werewolfProject().automation.sets.powers.list.map((s) => s.image)).filter(Boolean))) {
      const local = i18n.localArt(path);
      assert.ok(existsSync(join(ROOT, 'static', local)), `${code}: ${local}`);
    }
  }
  i18n.setLocale('cy');
  const p = i18n.localizeProject(normalizeProject(werewolfProject()));
  // Before the Sister, Hunter and Wolfhound are earned: the Defender and the
  // Wolf Spirit cards that do not name them, in Welsh.
  const early = withoutCards(p, ['sister', 'hunter', 'wolfhound']);
  assert.equal(early.cards.find((c) => c.id === 'defender').image, 'img/weirdwolves/defender-early.cy.webp');
  assert.equal(early.automation.sets.powers.list.find((s) => s.id === 'moon').image, 'img/weirdwolves/spirits/wolf-early.cy.webp');
  assert.equal(withoutCards(p, ['hunter']).cards.find((c) => c.id === 'defender').image, 'img/weirdwolves/defender-sister.cy.webp');
  assert.equal(withoutCards(p, ['tanner']).cards.find((c) => c.id === 'defender').image, 'img/weirdwolves/defender.cy.webp');
  // The Trust Spirit's card names the Sheriff: before the Sheriff, the one that does not.
  assert.equal(withoutCards(p, ['sheriff']).automation.sets.powers.list.find((s) => s.id === 'trust').image, 'img/weirdwolves/spirits/trust-early.cy.webp');
  assert.equal(p.automation.sets.powers.list.find((s) => s.id === 'trust').image, 'img/weirdwolves/spirits/trust.cy.webp');
  // The Shield Spirit's card names raiders: before the Piper, the one that does not.
  assert.equal(withoutCards(p, ['piper', 'robber', 'sheriff']).automation.sets.powers.list.find((s) => s.id === 'guardian').image, 'img/weirdwolves/spirits/guardian-early.cy.webp');
  assert.equal(p.automation.sets.powers.list.find((s) => s.id === 'guardian').image, 'img/weirdwolves/spirits/guardian.cy.webp');
  i18n.setLocale('en');
  const en = withoutCards(normalizeProject(werewolfProject()), ['wolfhound']);
  assert.equal(en.automation.sets.powers.list.find((s) => s.id === 'moon').image, 'img/weirdwolves/spirits/wolf-early.webp');
  for (const im of ['defender-early', 'defender-sister', 'spirits/wolf-early', 'spirits/trust-early', 'spirits/guardian-early']) {
    assert.ok(existsSync(join(ROOT, `static/img/weirdwolves/${im}.webp`)), im);
    assert.ok(existsSync(join(ROOT, `static/img/weirdwolves/${im}.cy.webp`)), `${im} (Welsh)`);
  }
}));

// A whole bot game: every move it logs, and the moves on offer each turn.
function botGame(seed, each) {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: ['Ann', 'Bob', 'Cy'].map((name) => ({ name, controller: 'ai-random' })), seed });
  let guard = 0;
  while (st.status === 'playing' && guard++ < 400) {
    const pid = activePlayer(st).id;
    each?.(p, st, pid);
    const turn = st.turn.number;
    for (const a of setsBotTurn(p, st, pid)) {
      apply(p, st, { ...a, actor: pid });
      if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
    }
    if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) break;
  }
  return { p, st };
}

test('engine moves are templates: the same English, any language, and no hidden card in the public copy', async () => after(() => {
  const all = codeMessages(['static/js/engine.js']);
  let offers = 0;
  const { st } = botGame(4, (p, s, pid) => {
    const lm = legalMoves(p, s, pid);
    for (const o of lm?.options || []) {
      if (!o.msg) continue;
      offers++;
      assert.equal(i18n.renderMessage(o.msg), o.label, 'an option\'s label is the English of its template');
      assert.ok(all.has(o.msg.id), `in the dictionary: ${o.msg.id}`);
    }
    if (lm?.summaryMsg) assert.equal(i18n.renderMessage(lm.summaryMsg), lm.summary);
  });
  assert.ok(offers > 20);
  const logged = st.log.filter((e) => e.msg);
  assert.ok(logged.length > 20, 'the game\'s moves are templates');
  for (const e of logged) {
    assert.equal(i18n.renderMessage(e.msg), e.text, 'the logged text is the English of its template');
    assert.equal(i18n.renderMessage(e.publicMsg), e.publicText ?? e.text, 'and the public copy too');
    assert.ok(all.has(e.msg.id), `in the dictionary: ${e.msg.id}`);
  }
  i18n.setLocale('cy');
  for (const e of logged) {
    for (const [m, ctx] of [[e.msg, 'you'], [e.publicMsg, null]]) {
      const s = i18n.renderMessage(m, { context: ctx });
      assert.ok(s && !/\{\w+(\|a)?\}/.test(s), `every value filled in: ${s}`);
    }
  }
  if (st.result?.reasonMsg) assert.ok(!/\{\w+\}/.test(i18n.renderMessage(st.result.reasonMsg)));
}));

test('the rooms server sends other players the public message only', () => {
  const src = readFileSync(join(ROOT, 'backend/rooms/rooms.mjs'), 'utf8');
  assert.match(src, /msg: e\.publicMsg, publicMsg: undefined/);
});

test('a name with its own article ("The Piper"): no "the The", lower case mid-sentence', () => {
  i18n.setLocale('en');
  assert.equal(i18n.t('New card: the {card}', { card: 'The Piper' }), 'New card: the Piper');
  assert.equal(i18n.t('{card} + 8 different cards', { card: 'The Piper' }), 'The Piper + 8 different cards');
  assert.equal(i18n.t('{who} took {card}', { who: 'Ann', card: 'The Piper' }), 'Ann took the Piper');
  assert.equal(i18n.list(['Seer', 'The Piper'], 'disjunction'), 'Seer or the Piper');
  assert.equal(i18n.renderMessage({ id: '{who} played {card|a}.', params: { who: 'Ann', card: 'The Piper' } }), 'Ann played the Piper.');
  assert.equal(i18n.t('the {card}', { card: 'Tanner' }), 'the Tanner', 'other names as before');
});
