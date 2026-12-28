// The How to play tour (static/js/tour.js): which pages a set game gets and
// what they say, from its settings; and remembering it was seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyVariants, normalizeProject, werewolfProject } from '../../static/js/model.js';

// Just enough of a page for ui.js's h() to build elements and for the test
// to read their words back.
class FakeNode {
  constructor(text = null) { this.text = text; this.children = []; this.style = { setProperty() {} }; this.dataset = {}; this.attrs = {}; this.classList = { add() {}, remove() {}, toggle() {} }; }
  replaceChildren(...c) { this.children = c; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener() {}
  append(...c) { this.children.push(...c); }
  get textContent() { return this.text ?? this.children.map((c) => c.textContent).join(' '); }
}
globalThis.Node = FakeNode;
globalThis.document = { createElement: () => new FakeNode(), createTextNode: (t) => new FakeNode(t) };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };

const { cardFacts, cardUnlockPage, markTourSeen, setsTourPages, spiritUnlockPage, tourKey, tourSeen } = await import('../../static/js/tour.js');
const { withoutCards } = await import('../../static/js/progress.js');
const words = (page) => [page.title, ...[page.text].flat(Infinity).filter(Boolean).map((x) => x.textContent)].join(' ').replace(/\s+/g, ' ');
const ww = () => normalizeProject(werewolfProject());

test('Werewolves: Spirits gets every page, in order, with its own numbers', () => {
  const pages = setsTourPages(ww(), { highScores: true });
  // (No spirits page: spirits are earned, and announced with spiritUnlockPage.)
  // (No opening page either: the four middle cards start face down, and the
  // actions page says so in one line.)
  assert.deepEqual(pages.map((x) => x.id), ['intro', 'sets', 'zones', 'actions', 'limit', 'end']);
  const by = Object.fromEntries(pages.map((x) => [x.id, words(x)]));
  assert.match(by.intro, /Varkolak Mountains/);
  assert.match(by.sets, /the Werewolf's is "Dinner: \+ 1 x Villager" so a Dinner set is a Werewolf laid on top of a Villager \(3 points\)/);
  assert.match(by.sets, /Add a Witch and it becomes the Witch's power "Magic: \+ 1 x Villager \+ 1 x Werewolf" \(6 points\)/);
  assert.match(by.sets, /a lone card\) scores nothing/);
  assert.doesNotMatch(by.intro, /A few pages on how to play/);
  assert.match(by.sets, /^How to Play Collect cards into sets that represent each role's powers/);
  assert.match(by.intro, /In this tricksy card game, based on the beloved roles of the social game Werewolves/);
  assert.equal(pages.find((x) => x.id === 'sets').speed, 0.8, 'the sets scene plays at 80% speed');
  assert.match(by.actions, /take one of the four cards in the middle of the table into your hand.*These are face down at the start of the game, and are replaced face up from the deck whenever they are picked up\./);
  assert.match(by.actions, /Your turn: 2 actions/);
  assert.match(by.zones, /^Day, Night and stealing/);
  assert.match(by.zones, /sets score a ×2 bonus/);
  assert.match(by.zones, /nobody can steal them, but no bonus/);
  assert.match(by.zones, /take the whole set/);
  assert.match(by.actions, /Pick up.*Play.*Steal/);
  assert.equal(pages.find((x) => x.id === 'actions').interactive, true, 'the actions page has tabs to click');
  assert.match(by.limit, /^Hand limit: 5 cards/);
  assert.match(by.limit, /the whole pile/);
  assert.match(by.end, /Day sets score ×2\. Night sets score ×1\. Lone cards score nothing/);
  assert.doesNotMatch(by.end, /sets sets/);
  assert.match(by.end, /The best scores go on the high score table/);
  const p = ww();
  const four = p.automation.sets.powers.list.filter((x) => ['moon', 'trust', 'fortune', 'hunger'].includes(x.id));
  const news = words(spiritUnlockPage(p, four, { title: 'You can now play as a Spirit', intro: 'You have proven yourself worthy.' }));
  assert.match(news, /^You can now play as a Spirit You have proven yourself worthy\./);
  assert.match(news, /Wolf Spirit: .*Hunger Spirit: /);
  assert.doesNotMatch(news, /Power Spirit/);
  assert.ok(pages.every((x) => x.art || x.scene), 'every set-game page has a picture');
});

test('the pages follow the options chosen', () => {
  // All 4 face-up cards from the start: no page on the row filling up.
  const allFour = setsTourPages(normalizeProject(applyVariants(werewolfProject(), { opening: 1 })));
  assert.ok(!allFour.some((x) => x.id === 'ramp'));
  assert.match(words(allFour.find((x) => x.id === 'actions')), /The deck fills the gap/);
  // The old opening (one more card turned face up each turn) keeps its page.
  const ramp = setsTourPages(normalizeProject(applyVariants(werewolfProject(), { opening: 0 })));
  const rp = words(ramp.find((x) => x.id === 'ramp'));
  assert.match(rp, /^Starting the Game/);
  assert.match(rp, /Player 1 can choose that known card or any of the face-down cards/);
  assert.match(rp, /no player can pick up from the deck/);
  // Every card scores; the old discard pile with a hand of 6.
  const every = setsTourPages(normalizeProject(applyVariants(werewolfProject(), { scoring: 1, discards: 2 })));
  const by = Object.fromEntries(every.map((x) => [x.id, words(x)]));
  assert.match(by.sets, /Every card scores its value/);
  assert.match(by.end, /Day sets score ×3/);
  assert.match(by.limit, /^Hand limit: 6 cards/);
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

test('a new card gets a page with its value and sets; left-out cards stay out of the pages', () => {
  // (As at 2 wins: the later cards are still left out.)
  const deck = withoutCards(ww(), ['cannibal', 'sister', 'hunter', 'wolfhound', 'piper']);
  const def = deck.cards.find((c) => c.id === 'defender');
  const page = words(cardUnlockPage(deck, def, { title: 'New card: the Defender', intro: '2 wins! The Defender joins the deck.' }));
  assert.match(page, /^New card: the Defender 2 wins!/);
  assert.match(page, /Defender: wild/);
  // Its partners are the ones in the deck, and its value follows theirs.
  assert.match(page, /Defend: Defender \+ a Villager, Seer or Witch/);
  assert.doesNotMatch(page, /Sister|Hunter|Wolfhound/);
  assert.match(page, /Defender \+ Villager scores 2 points, and Defender \+ Witch scores 6 points/);
  const withStory = words(cardUnlockPage(deck, def, { title: 'x', intro: 'y', story: 'Guards the good folk.' }));
  assert.match(withStory, /^x y Guards the good folk\. Defender:/);
  const can = cardUnlockPage(withoutCards(ww(), ['sister', 'hunter', 'wolfhound', 'piper']), ww().cards.find((c) => c.id === 'cannibal'), { title: 'x', intro: 'y' });
  assert.match(words(can), /Cannibal: worth 9\. Feast: Cannibal \+ 5 × Villager/);
  const hound = words(cardUnlockPage(ww(), ww().cards.find((c) => c.id === 'wolfhound'), { title: 'x', intro: 'y' }));
  assert.match(hound, /Wolfhound: worth 3/);
  const piper = words(cardUnlockPage(ww(), ww().cards.find((c) => c.id === 'piper'), { title: 'x', intro: 'y' }));
  assert.match(piper, /The Piper: worth 0/);
  // With a power and a tip (progress.js): the story, then the power, then the tip; not every set.
  const told = words(cardUnlockPage(ww(), ww().cards.find((c) => c.id === 'robber'), { title: 'x', intro: 'y', story: 'A fiend.', power: 'Robbery: takes a card.', tip: 'Rob the biggest Night.' }));
  assert.match(told, /^x y A fiend\. Robber: Robbery: takes a card\. Tip: Rob the biggest Night\. It is in every game/);
  assert.doesNotMatch(told, /Vision/);
  const tanner = words(cardUnlockPage(ww(), ww().cards.find((c) => c.id === 'tanner'), { title: 'x', intro: 'y' }));
  assert.match(tanner, /Tanner: costs 4 if it ends the game in no set \(8 alone in your Day sets\)/);
  assert.match(tanner, /Executed: 4 × Villager \+ Tanner/);
  assert.equal(words(can).match(/Feast/g).length, 1, 'the set is spelled out once');
  assert.equal(can.art.children.filter(Boolean).length, 2, 'the card, and a set it makes');
});

test('card facts: its own set first, different cards spelled out, no points where they vary', () => {
  const deck = ww();
  const facts = (id) => cardFacts(deck, deck.cards.find((c) => c.id === id));
  const wolf = facts('werewolf');
  assert.equal(wolf.sets[0].cb.label, 'Dinner', 'the set it leads comes first');
  assert.equal(wolf.ex.cb.label, 'Dinner');
  const vision = wolf.sets.find((x) => x.cb.label === 'Vision');
  assert.match(vision.parts.join(' + '), /^Seer \+ Werewolf \+ 2 other different: Witch, Vampire, Alpha Wolf, Wolfhound, the Piper or Robber$/);
  assert.equal(new Set(vision.ids).size, vision.ids.length, 'the example uses different cards');
  assert.ok(vision.varies);
  assert.match(facts('cupid').sets[0].parts.join(' + '), /^Cupid \+ 2 different cards, not the Piper or Tanner$/);
  const early = withoutCards(ww(), ['piper', 'tanner']);
  assert.match(cardFacts(early, early.cards.find((c) => c.id === 'cupid')).sets[0].parts.join(' + '), /^Cupid \+ 2 different cards$/);
  assert.ok(!wolf.sets.find((x) => x.cb.label === 'Dinner').varies);
});
