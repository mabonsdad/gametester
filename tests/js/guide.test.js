// The guided first game (static/js/guide.js): the cards are arranged so the
// first turns teach taking, holding a set, putting it down, adding to it and
// stealing, by swapping only cards no one has seen.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { werewolfProject, normalizeProject } = await import('../../static/js/model.js');
const { createGame, apply, legalMoves, zoneTricks } = await import('../../static/js/engine.js');
const { withoutCards } = await import('../../static/js/progress.js');
const { rigDeal, rigTake, stealSetup, handSets, smallerSet, addOptions } = await import('../../static/js/guide.js');

const firstDeck = () => withoutCards(normalizeProject(werewolfProject()), ['defender', 'cannibal', 'sister', 'hunter', 'wolfhound', 'piper', 'tanner', 'robber', 'sheriff']);
const defs = (st, z) => st.zones[z].cards.map((u) => st.cards[u].defId);
const count = (st) => Object.values(st.cards).reduce((m, c) => ({ ...m, [c.defId]: (m[c.defId] || 0) + 1 }), {});

for (const seed of [1, 2, 3, 7, 11]) {
  test(`guide: the first three turns go to plan (seed ${seed})`, () => {
    const game = firstDeck();
    const st = createGame(game, { players: [{ name: 'you' }, { name: 'b' }, { name: 'c' }], seed });
    const was = count(st);
    assert.ok(rigDeal(game, st, 'p1'));
    assert.deepEqual(count(st), was, 'the same cards, only moved about');
    assert.deepEqual(defs(st, 'p1.hand').sort(), ['seer', 'villager', 'villager']);
    assert.deepEqual(handSets(game, st, 'p1'), [], 'no set to start with');
    // Turn 1: a blind card, then the face-up Witch that replaced it.
    const blind = st.zones.dayrow.cards[0];
    const take1 = { type: 'take', with: blind, to: 'p1.hand' };
    rigTake(game, st, 'p1', take1, 1);
    apply(game, st, { ...take1, actor: 'p1' });
    assert.equal(st.cards[blind].defId, 'werewolf');
    const sets = handSets(game, st, 'p1');
    assert.deepEqual(sets.map((x) => x.label), ['Dinner']);
    const witch = st.zones.dayrow.cards.find((u) => st.cards[u].faceUp);
    assert.equal(st.cards[witch].defId, 'witch', 'the face-up refill is a Witch');
    const take2 = { type: 'take', with: witch, to: 'p1.hand' };
    rigTake(game, st, 'p1', take2, 2);
    apply(game, st, { ...take2, actor: 'p1' });
    assert.deepEqual(handSets(game, st, 'p1').map((x) => x.label), ['Magic'], 'Witch + Villager + Werewolf');
    const part = smallerSet(game, st, 'p1', handSets(game, st, 'p1')[0].cards, 2);
    assert.equal(part.label, 'Dinner', 'two of them make Dinner');
    for (const p of ['p2', 'p3']) apply(game, st, { type: 'endTurn', actor: p });
    // Turn 2: Dinner into the Day.
    for (const u of part.cards) apply(game, st, { type: 'move', card: u, to: 'p1.day', actor: 'p1' });
    assert.deepEqual(zoneTricks(game, st, 'p1.day').tricks.map((x) => x.label), ['Dinner']);
    apply(game, st, { type: 'endTurn', actor: 'p2' });
    // p3, the player before you, leaves a lone Werewolf.
    const acts = stealSetup(game, st, 'p3', 'p1');
    assert.ok(acts, 'a turn that leaves a lone card');
    for (const a of acts) apply(game, st, { ...a, actor: 'p3' });
    if (st.turn.active !== 0) apply(game, st, { type: 'endTurn', actor: 'p3' });
    assert.equal(st.turn.active, 0);
    assert.deepEqual(count(st), was);
    // Turn 3: you can steal it, and the Witch makes Dinner into Magic.
    const lm = legalMoves(game, st, 'p1');
    const steal = lm.options.find((o) => o.kind === 'give' && o.taking?.length);
    assert.ok(steal, 'a steal');
    assert.equal(steal.victim, 'p3');
    const add = addOptions(game, st, 'p1', lm);
    assert.deepEqual(add.map((x) => [st.cards[x.card].defId, x.was, x.now]), [['witch', 'Dinner', 'Magic']]);
  });
}

test('guide: a face-up card is never changed, nor a blind card once you have a Witch', () => {
  const game = firstDeck();
  const st = createGame(game, { players: [{ name: 'you' }, { name: 'b' }], seed: 4 });
  rigDeal(game, st, 'p1');
  const u = st.zones.dayrow.cards[1];
  st.cards[u].faceUp = true;
  const d = st.cards[u].defId;
  assert.equal(rigTake(game, st, 'p1', { type: 'take', with: u, to: 'p1.hand' }, 1), false);
  assert.equal(st.cards[u].defId, d);
});
