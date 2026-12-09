// The How to play tour (static/js/tour.js): which pages a set game gets and
// what they say, from its settings; and remembering it was seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyVariants, normalizeProject, werewolfProject } from '../../static/js/model.js';

// Just enough of a page for ui.js's h() to build elements and for the test
// to read their words back.
class FakeNode {
  constructor(text = null) { this.text = text; this.children = []; this.style = { setProperty() {} }; this.dataset = {}; this.attrs = {}; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener() {}
  append(...c) { this.children.push(...c); }
  get textContent() { return this.text ?? this.children.map((c) => c.textContent).join(' '); }
}
globalThis.Node = FakeNode;
globalThis.document = { createElement: () => new FakeNode(), createTextNode: (t) => new FakeNode(t) };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };

const { markTourSeen, setsTourPages, tourKey, tourSeen } = await import('../../static/js/tour.js');
const words = (page) => [page.title, ...[page.text].flat(Infinity).filter(Boolean).map((x) => x.textContent)].join(' ').replace(/\s+/g, ' ');
const ww = () => normalizeProject(werewolfProject());

test('Weirdwolves gets every page, in order, with its own numbers', () => {
  const pages = setsTourPages(ww(), { highScores: true });
  assert.deepEqual(pages.map((x) => x.id), ['intro', 'sets', 'ramp', 'actions', 'zones', 'limit', 'end', 'spirits']);
  const by = Object.fromEntries(pages.map((x) => [x.id, words(x)]));
  assert.match(by.intro, /Varkolak Mountains/);
  assert.match(by.sets, /Dinner is Werewolf \+ Villager \(3 points\)/);
  assert.match(by.sets, /becomes Potions \(6\)/);
  assert.match(by.sets, /a lone card\) scores nothing/);
  assert.match(by.ramp, /there are 4/);
  assert.match(by.actions, /Your turn: 2 actions/);
  assert.match(by.zones, /score ×2/);
  assert.match(by.limit, /Keep 5 cards/);
  assert.match(by.limit, /the whole pile/);
  assert.match(by.end, /Day sets score ×2\. Night sets score ×1\. Lone cards score nothing/);
  assert.doesNotMatch(by.end, /sets sets/);
  assert.match(by.end, /high score table/);
  assert.match(by.spirits, /Power Spirit/);
  assert.ok(pages.every((x) => x.art || x.scene), 'every set-game page has a picture');
});

test('the pages follow the options chosen', () => {
  // All 4 face-up cards from the start: no page on the row filling up.
  const allFour = setsTourPages(normalizeProject(applyVariants(werewolfProject(), { opening: 1 })));
  assert.ok(!allFour.some((x) => x.id === 'ramp'));
  // Every card scores; the old discard pile with a hand of 6.
  const every = setsTourPages(normalizeProject(applyVariants(werewolfProject(), { scoring: 1, discards: 2 })));
  const by = Object.fromEntries(every.map((x) => [x.id, words(x)]));
  assert.match(by.sets, /Every card scores its value/);
  assert.match(by.end, /Day sets score ×3/);
  assert.match(by.limit, /Keep 6 cards/);
  assert.match(by.limit, /Discard any extra/);
  // No spirits, no hand limit, no high scores: those pages and lines go.
  const p = ww();
  p.automation.sets.powers.list = [];
  p.automation.sets.handLimit = 0;
  const fewer = setsTourPages(p);
  assert.ok(!fewer.some((x) => x.id === 'spirits' || x.id === 'limit'));
  assert.doesNotMatch(words(fewer.find((x) => x.id === 'end')), /high score/);
});

test('the tour is remembered per link, until the project asks for it again', () => {
  const p = ww();
  const a = tourKey(p, 'tokA');
  const b = tourKey(p, 'tokB');
  assert.equal(tourSeen(a, p), false);
  markTourSeen(a, p);
  assert.equal(tourSeen(a, p), true);
  assert.equal(tourSeen(b, p), false, 'another link shows it again');
  assert.equal(tourKey(p, null), `p:${p.id}`, 'opened from the test bench: per project');
  p.rules.tourVersion = 2;
  assert.equal(tourSeen(a, p), false, 'a new tour version shows it again');
});
