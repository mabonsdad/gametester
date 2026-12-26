// Unlocks (static/js/progress.js): a smaller deck as a common spirit at first;
// wins add the Defender (2), the Cannibal (4), the Sister (6), the first
// spirits (8), the Hunter (10), the Wolfhound (12), Courage, Trust and Power
// (14), the Piper (18), and the Sun and Shield spirits with the Tanner once
// every other spirit has won a game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.location = { hash: '' };
const { openSpirits, recordResult, pendingNews, markNewsShown, lockNote, readProgress, heldBack, nextUnlock, withoutCards, totalWins, UNLOCKS } = await import('../../static/js/progress.js');
const { werewolfProject, normalizeProject } = await import('../../static/js/model.js');
const { createGame } = await import('../../static/js/engine.js');
const ww = normalizeProject(werewolfProject());
const win = (spirit, key) => recordResult('g', ww, { won: true, spirit, gameKey: key });
const ids = (steps) => steps.map((x) => x.id);

test('unlocks: the first deck has no Defender, Cannibal, Sister or Hunter, and no spirits', () => {
  store.clear();
  assert.equal(openSpirits('g', ww).size, 0);
  assert.deepEqual(heldBack('g', ww).sort(), ['cannibal', 'defender', 'hunter', 'piper', 'robber', 'sheriff', 'sister', 'tanner', 'wolfhound']);
  assert.equal(nextUnlock('g', ww), 'the Defender joins the deck after 2 wins');
  const deck = withoutCards(ww, heldBack('g', ww));
  assert.deepEqual(deck.leftOut.sort(), ['cannibal', 'defender', 'hunter', 'piper', 'robber', 'sheriff', 'sister', 'tanner', 'wolfhound']);
  assert.equal(ww.cards.find((c) => c.id === 'sister').count, 6, 'the project itself is unchanged');
  const st = createGame(deck, { players: [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }], seed: 3 });
  const all = Object.values(st.zones).flatMap((z) => z.cards || []).map((c) => c.defId || c.def || c.id);
  assert.ok(all.length > 50);
  assert.ok(!all.some((d) => ['defender', 'cannibal', 'sister', 'hunter', 'wolfhound', 'piper', 'tanner', 'robber', 'sheriff'].includes(d)), 'none of them dealt');
});

test('unlocks: wins add the cards and the first spirits, one step at a time', () => {
  store.clear();
  assert.deepEqual(win(undefined, 'a'), []);
  assert.deepEqual(win(undefined, 'a'), [], 'the same game counts once');
  recordResult('g', ww, { won: false, gameKey: 'b' });
  assert.equal(totalWins(readProgress('g')), 1, 'a loss does not count');
  assert.deepEqual(ids(win('none', 'c')), ['defender']);
  assert.deepEqual(heldBack('g', ww).sort(), ['cannibal', 'hunter', 'piper', 'robber', 'sheriff', 'sister', 'tanner', 'wolfhound']);
  markNewsShown('g', 'defender');
  assert.deepEqual(pendingNews('g', ww), []);
  win(undefined, 'd');
  assert.deepEqual(ids(win(undefined, 'e')), ['cannibal']);
  markNewsShown('g', 'cannibal');
  assert.match(lockNote('g', ww, 'moon'), /after 8 wins \(4 so far\)/);
  win(undefined, 'f');
  assert.deepEqual(ids(win(undefined, 'g')), ['sister']);
  markNewsShown('g', 'sister');
  win(undefined, 'h');
  assert.deepEqual(ids(win(undefined, 'i')), ['spirits1']);
  assert.deepEqual([...openSpirits('g', ww)].sort(), ['fortune', 'hunger', 'moon', 'panic']);
  markNewsShown('g', 'spirits1');
  win('moon', 'j');
  assert.deepEqual(ids(win('fortune', 'k')), ['hunter']);
  markNewsShown('g', 'hunter');
  assert.deepEqual(heldBack('g', ww).sort(), ['piper', 'robber', 'sheriff', 'tanner', 'wolfhound'], 'the expansion cards come later');
});

test('unlocks: the Wolfhound at 12 wins; Courage, Trust and Power at 14, however they were won', () => {
  win('moon', 'l');
  assert.deepEqual(ids(win('moon', 'm')), ['wolfhound']);
  markNewsShown('g', 'wolfhound');
  assert.match(lockNote('g', ww, 'power'), /after 14 wins \(12 so far\)/);
  win('moon', 'n');
  assert.deepEqual(ids(win('moon', 'o')), ['spirits2'], 'no win as Hunger or Panic needed');
  markNewsShown('g', 'spirits2');
  assert.equal(nextUnlock('g', ww), 'the Piper joins the deck after 18 wins');
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length - 2, 'all but the Sun and Shield');
  assert.equal(openSpirits('other game', ww).size, 0, 'kept per game');
});

test('unlocks: the Piper after 18 wins; Sun, Shield and the Tanner whenever every other spirit has won', () => {
  assert.match(lockNote('g', ww, 'sun'), /^Unlocks once you have won as each of .*Power\. Won as: Wolf, Foresight\.$/);
  win('hunger', 'p'); win('panic', 'q'); win('courage', 'r');
  assert.deepEqual(ids(win('trust', 's')), ['piper'], '18 wins, but not yet as Power');
  markNewsShown('g', 'piper');
  assert.deepEqual(heldBack('g', ww), ['robber', 'sheriff', 'tanner'], 'the Tanner comes with the last spirits');
  assert.equal(nextUnlock('g', ww), 'the Robber joins the deck after 22 wins');
  assert.deepEqual(ids(win('power', 't')), ['spirits3', 'tanner']);
  assert.deepEqual(heldBack('g', ww), ['robber', 'sheriff']);
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length);
  for (const s of ['tanner', 'spirits3']) markNewsShown('g', s);
});

test('unlocks: the Robber 4 wins after the Piper, the Sheriff 2 after that', () => {
  win('moon', 'u'); win('moon', 'v');
  assert.deepEqual(ids(win('moon', 'w')), ['robber'], '22 wins');
  markNewsShown('g', 'robber');
  assert.equal(nextUnlock('g', ww), 'the Sheriff joins the deck after 24 wins');
  win('moon', 'x');
  assert.deepEqual(ids(win('moon', 'y')), ['sheriff'], '24 wins');
  assert.deepEqual(heldBack('g', ww), []);
  assert.equal(nextUnlock('g', ww), '');
  // Each new character has its story, its power and a tip.
  for (const s of UNLOCKS.steps.filter((x) => x.cards)) assert.ok(s.story && s.power && s.tip, s.id);
});

test('unlocks: the last spirits can come before the Piper', () => {
  store.clear();
  for (let k = 0; k < 14; k++) win(['moon', 'fortune', 'hunger', 'panic'][k % 4], `y${k}`);
  for (const sp of ['courage', 'trust', 'power']) win(sp, `z${sp}`);
  assert.equal(totalWins(readProgress('g')), 17);
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length, 'every spirit at 17 wins');
  assert.deepEqual(heldBack('g', ww), ['piper', 'robber', 'sheriff'], 'the Piper still waits for 18');
});

test('unlocks: a project without the expansion cards and spirits skips those steps', () => {
  store.clear();
  const old = normalizeProject(werewolfProject());
  old.cards = old.cards.filter((c) => !['wolfhound', 'piper', 'tanner', 'robber', 'sheriff'].includes(c.id));
  old.automation.sets.powers.list = old.automation.sets.powers.list.filter((x) => !['sun', 'guardian'].includes(x.id));
  for (const k of 'abcdefghijklmnop') recordResult('g', old, { won: true, spirit: ['moon', 'fortune', 'hunger', 'panic'][k.charCodeAt(0) % 4], gameKey: k });
  assert.equal(openSpirits('g', old).size, old.automation.sets.powers.list.length);
  assert.deepEqual(heldBack('g', old), []);
  assert.equal(nextUnlock('g', old), '');
});

test('unlocks: #spirits=all opens everything; other games have everything open', () => {
  store.clear();
  location.hash = '#s=x&spirits=all';
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length);
  assert.deepEqual(heldBack('g', ww), []);
  location.hash = '';
  const other = { cards: [{ id: 'a' }], automation: { sets: { powers: { list: [{ id: 'x' }, { id: 'y' }] } } } };
  assert.equal(openSpirits('g', other).size, 2);
  assert.deepEqual(heldBack('g', other), []);
  assert.deepEqual(recordResult('g', other, { won: true, gameKey: 'x' }), []);
});

test('unlocks: the Defender card names only the partners in the deck', () => {
  const img = (ids) => withoutCards(ww, ids).cards.find((c) => c.id === 'defender').image;
  assert.equal(img(['cannibal', 'sister', 'hunter']), 'img/weirdwolves/defender-early.webp');
  assert.equal(img(['hunter']), 'img/weirdwolves/defender-sister.webp');
  assert.equal(img(['cannibal']), 'img/weirdwolves/defender.webp');
  assert.equal(withoutCards(ww, []).cards.find((c) => c.id === 'defender').image, 'img/weirdwolves/defender.webp');
  for (const f of ['defender-early', 'defender-sister']) assert.ok(existsSync(new URL(`../../static/img/weirdwolves/${f}.webp`, import.meta.url)), f);
});
