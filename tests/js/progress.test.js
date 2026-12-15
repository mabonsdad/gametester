// Unlocks (static/js/progress.js): a smaller deck as a common spirit at first;
// wins add the Defender, the Cannibal, the first spirits, the Sister, the
// Hunter, then the last spirits once each of the first has won; later the
// Wolfhound (13 wins), the Pied Piper (16) and the Sun and Guardian spirits
// with the Tanner (16 wins, and a win as every other spirit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.location = { hash: '' };
const { openSpirits, recordResult, pendingNews, markNewsShown, lockNote, readProgress, heldBack, nextUnlock, withoutCards, totalWins } = await import('../../static/js/progress.js');
const { werewolfProject, normalizeProject } = await import('../../static/js/model.js');
const { createGame } = await import('../../static/js/engine.js');
const ww = normalizeProject(werewolfProject());
const win = (spirit, key) => recordResult('g', ww, { won: true, spirit, gameKey: key });
const ids = (steps) => steps.map((x) => x.id);

test('unlocks: the first deck has no Defender, Cannibal, Sister or Hunter, and no spirits', () => {
  store.clear();
  assert.equal(openSpirits('g', ww).size, 0);
  assert.deepEqual(heldBack('g', ww).sort(), ['cannibal', 'defender', 'hunter', 'piper', 'sister', 'tanner', 'wolfhound']);
  assert.equal(nextUnlock('g', ww), 'the Defender joins the deck after 2 wins');
  const deck = withoutCards(ww, heldBack('g', ww));
  assert.deepEqual(deck.leftOut.sort(), ['cannibal', 'defender', 'hunter', 'piper', 'sister', 'tanner', 'wolfhound']);
  assert.equal(ww.cards.find((c) => c.id === 'sister').count, 6, 'the project itself is unchanged');
  const st = createGame(deck, { players: [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }], seed: 3 });
  const all = Object.values(st.zones).flatMap((z) => z.cards || []).map((c) => c.defId || c.def || c.id);
  assert.ok(all.length > 50);
  assert.ok(!all.some((d) => ['defender', 'cannibal', 'sister', 'hunter', 'wolfhound', 'piper', 'tanner'].includes(d)), 'none of them dealt');
});

test('unlocks: wins add the cards, then the first spirits, one step at a time', () => {
  store.clear();
  assert.deepEqual(win(undefined, 'a'), []);
  assert.deepEqual(win(undefined, 'a'), [], 'the same game counts once');
  recordResult('g', ww, { won: false, gameKey: 'b' });
  assert.equal(totalWins(readProgress('g')), 1, 'a loss does not count');
  assert.deepEqual(ids(win('none', 'c')), ['defender']);
  assert.deepEqual(heldBack('g', ww).sort(), ['cannibal', 'hunter', 'piper', 'sister', 'tanner', 'wolfhound']);
  markNewsShown('g', 'defender');
  assert.deepEqual(pendingNews('g', ww), []);
  win(undefined, 'd');
  assert.deepEqual(ids(win(undefined, 'e')), ['cannibal']);
  markNewsShown('g', 'cannibal');
  assert.match(lockNote('g', ww, 'moon'), /after 6 wins \(4 so far\)/);
  win(undefined, 'f');
  assert.deepEqual(ids(win(undefined, 'g')), ['spirits1']);
  assert.deepEqual([...openSpirits('g', ww)].sort(), ['fortune', 'hunger', 'moon', 'panic']);
  markNewsShown('g', 'spirits1');
  win('moon', 'h');
  assert.deepEqual(ids(win('fortune', 'i')), ['sister']);
  markNewsShown('g', 'sister');
  win('moon', 'j');
  assert.deepEqual(ids(win('moon', 'k')), ['hunter']);
  markNewsShown('g', 'hunter');
  assert.deepEqual(heldBack('g', ww).sort(), ['piper', 'tanner', 'wolfhound'], 'the expansion cards come later');
});

test('unlocks: Courage, Trust and Power need a win as each first spirit and more than 12 wins', () => {
  // 10 wins so far, as Wolf and Foresight.
  win('moon', 'l'); win('moon', 'm');
  assert.equal(totalWins(readProgress('g')), 12);
  assert.match(lockNote('g', ww, 'power'), /won as each of Wolf, Foresight, Hunger and Panic.*Won as: Wolf, Foresight/);
  assert.deepEqual(ids(win('hunger', 'n')), ['wolfhound'], '13 wins, but not yet as Panic: only the Wolfhound');
  markNewsShown('g', 'wolfhound');
  assert.match(nextUnlock('g', ww), /Courage, Trust and Power Spirits once you have won as each of the others/);
  assert.deepEqual(ids(win('panic', 'o')), ['spirits2']);
  markNewsShown('g', 'spirits2');
  assert.equal(nextUnlock('g', ww), 'the Pied Piper joins the deck after 16 wins');
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length - 2, 'all but the Sun and Guardian');
  assert.equal(openSpirits('other game', ww).size, 0, 'kept per game');
});

test('unlocks: the Pied Piper after 16 wins; Sun, Guardian and the Tanner once every other spirit has won', () => {
  win('courage', 'p');
  assert.deepEqual(ids(win('trust', 'q')), ['piper'], '16 wins, but not yet as Power');
  markNewsShown('g', 'piper');
  assert.deepEqual(heldBack('g', ww), ['tanner'], 'the Tanner comes with the last spirits');
  assert.match(lockNote('g', ww, 'sun'), /Power/);
  assert.deepEqual(ids(win('power', 'r')), ['spirits3', 'tanner']);
  assert.deepEqual(heldBack('g', ww), []);
  assert.equal(openSpirits('g', ww).size, ww.automation.sets.powers.list.length);
  assert.equal(nextUnlock('g', ww), '');
});

test('unlocks: a project without the expansion cards and spirits skips those steps', () => {
  store.clear();
  const old = normalizeProject(werewolfProject());
  old.cards = old.cards.filter((c) => !['wolfhound', 'piper', 'tanner'].includes(c.id));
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
