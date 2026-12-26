// Raiders in Werewolves: Spirits: the Piper leads away a set of 4 or more
// cards from another player's Day or Night (Charmed), the Robber takes a lone
// card from their Night (Robbed); either way the victim may give up a
// Defender instead. And the Sheriff's Loyalty.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { werewolfProject, normalizeProject, applyVariants } = await import('../../static/js/model.js');
const { createGame, apply, legalMoves, zoneTricks, setsBreakdown, checkAction, activePlayer, setsBotTurn } = await import('../../static/js/engine.js');

const players = ['A', 'B', 'C'].map((name) => ({ name, controller: 'ai-random' }));
const defs = (st, z) => st.zones[z].cards.map((u) => st.cards[u].defId).sort();
// A game with these cards moved from the deck (a fresh one each time).
function table(place, { spirits } = {}) {
  const p = applyVariants(normalizeProject(werewolfProject()), {});
  if (spirits) Object.assign(p.automation.sets.powers, { mode: 'random', fixed: spirits });
  const st = createGame(p, { players, seed: 21 });
  for (const zid of ['p1.hand', 'p2.hand', 'p3.hand', 'p1.night']) {
    for (const u of st.zones[zid].cards.splice(0)) { st.cards[u].zone = 'nightpile'; st.zones.nightpile.cards.push(u); }
  }
  const got = {};
  for (const [zid, list] of Object.entries(place)) {
    for (const d of list) {
      const u = st.zones.nightpile.cards.find((x) => st.cards[x].defId === d);
      assert.ok(u, `a ${d} in the deck`);
      st.zones.nightpile.cards.splice(st.zones.nightpile.cards.indexOf(u), 1);
      Object.assign(st.cards[u], { zone: zid, faceUp: !zid.endsWith('.night') });
      st.zones[zid].cards.push(u);
      (got[d] ||= []).push(u);
    }
  }
  return { p, st, u: (d, i = 0) => got[d][i] };
}

test('the Piper leads away a set of 4 or more from a Day, with him, to your Night', () => {
  const { p, st, u } = table({ 'p1.hand': ['piper'], 'p2.day': ['villager', 'villager', 'villager', 'villager', 'werewolf', 'villager'] });
  const lm = legalMoves(p, st, 'p1');
  const raids = lm.options.filter((o) => o.kind === 'raid');
  assert.ok(raids.some((o) => o.to === 'p2.day' && o.combo === 'Execution' && o.gain === 4), raids.map((o) => o.label).join('; '));
  assert.ok(!lm.options.some((o) => o.kind === 'give' && o.card === u('piper')), 'the Piper into a Day is never just a gift');
  assert.equal(checkAction(p, st, { type: 'move', card: u('piper'), to: 'p2.day', actor: 'p1' }), null);
  apply(p, st, { type: 'move', card: u('piper'), to: 'p2.day', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.night'), ['piper', 'villager', 'villager', 'villager', 'villager']);
  assert.deepEqual(defs(st, 'p2.day'), ['villager', 'werewolf'], 'the Dinner (fewer than 4) stays');
  assert.equal(setsBreakdown(p, st, 'p1').total, 4, 'the Execution scores for its new owner; the Piper is worth 0');
  assert.equal(st.log.filter((e) => e.type === 'steal').at(-1).data.raid, 'piper');
});

test('a Defender is given up instead: it joins the Piper in the raider\'s hand', () => {
  const { p, st, u } = table({ 'p1.hand': ['piper'], 'p2.day': ['villager', 'villager', 'villager', 'villager'], 'p2.hand': ['defender'] });
  apply(p, st, { type: 'move', card: u('piper'), to: 'p2.day', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.hand'), ['defender', 'piper']);
  assert.deepEqual(defs(st, 'p2.day'), ['villager', 'villager', 'villager', 'villager'], 'the set stays');
  assert.equal(st.zones['p2.hand'].cards.length, 0);
  assert.ok(st.log.filter((e) => e.type === 'steal').at(-1).data.ward);
});

test('a Defender in a valuable Day set is kept: the cheaper loss goes', () => {
  // A Trust Spirit's Defender + Sister in the Day (8, doubled: 16) costs more
  // than their Day Execution (4, doubled: 8, and 4 more to the raider).
  const { p, st, u } = table({ 'p1.hand': ['piper'], 'p2.day': ['defender', 'sister', 'villager', 'villager', 'villager', 'villager'] }, { spirits: { p2: 'trust', p1: 'none', p3: 'none' } });
  st.autoSets = { 'p2.day': zoneTricks(p, st, 'p2.day').tricks.map((t) => t.cards) };
  apply(p, st, { type: 'move', card: u('piper'), to: 'p2.day', target: zoneTricks(p, st, 'p2.day').tricks.find((t) => t.label === 'Execution').cards, actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.night'), ['piper', 'villager', 'villager', 'villager', 'villager']);
});

test('the Shield Spirit\'s Day is safe from the Piper; her Night is not', () => {
  const { p, st, u } = table({ 'p1.hand': ['piper'], 'p2.day': ['villager', 'villager', 'villager', 'villager'], 'p2.night': ['werewolf', 'werewolf', 'werewolf', 'alpha-wolf'] }, { spirits: { p2: 'guardian', p1: 'none', p3: 'none' } });
  const raids = legalMoves(p, st, 'p1').options.filter((o) => o.kind === 'raid');
  assert.deepEqual(raids.map((o) => o.to), ['p2.night']);
  assert.ok(checkAction(p, st, { type: 'move', card: u('piper'), to: 'p2.day', actor: 'p1' }));
  apply(p, st, { type: 'move', card: u('piper'), to: 'p2.night', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.night'), ['alpha-wolf', 'piper', 'werewolf', 'werewolf', 'werewolf'], 'a Night set picked at random: the only one');
});

test('a Night with no set of 4 sends the Piper back to the hand, the action used', () => {
  const { p, st, u } = table({ 'p1.hand': ['piper'], 'p2.night': ['werewolf', 'villager', 'seer', 'witch'] });
  apply(p, st, { type: 'move', card: u('piper'), to: 'p2.night', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.hand'), ['piper']);
  assert.equal(st.hand.actionsUsed, 1);
  assert.equal(st.log.at(-1).type, 'raid');
});

test('the Robber takes a lone Night card at random and makes Robbed in your Night', () => {
  const { p, st, u } = table({ 'p1.hand': ['robber', 'villager'], 'p2.night': ['werewolf', 'villager', 'alpha-wolf'] });
  const raids = legalMoves(p, st, 'p1').options.filter((o) => o.kind === 'raid' && o.card === u('robber'));
  assert.deepEqual(raids.map((o) => o.to).sort(), ['p2.night'], 'only into a Night with cards (p3 has none)');
  apply(p, st, { type: 'move', card: u('robber'), to: 'p2.night', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.night'), ['alpha-wolf', 'robber'], 'the one lone card (the others are a Dinner)');
  assert.deepEqual(zoneTricks(p, st, 'p1.night').tricks.map((t) => [t.label, t.points]), [['Robbed', 10]]);
  // Robbed is only made by robbing: a Robber played with a Villager makes nothing.
  apply(p, st, { type: 'move', card: u('villager'), to: 'p1.night', actor: 'p1' });
  assert.deepEqual(zoneTricks(p, st, 'p1.night').tricks.map((t) => t.label), ['Robbed']);
});

test('a Defender given up to the Robber makes Robbed worth 8', () => {
  const { p, st, u } = table({ 'p1.hand': ['robber', 'robber'], 'p2.night': ['cannibal'], 'p2.day': ['defender', 'villager'] });
  apply(p, st, { type: 'move', card: u('robber'), to: 'p2.night', actor: 'p1' });
  assert.deepEqual(defs(st, 'p1.night'), ['defender', 'robber'], 'a lone Cannibal (9) costs more than a Defender');
  assert.deepEqual(zoneTricks(p, st, 'p1.night').tricks.map((t) => [t.label, t.points]), [['Robbed', 8]]);
  assert.deepEqual(defs(st, 'p2.night'), ['cannibal']);
});

test('the Sheriff: Loyalty with 2 Villagers or 2 Werewolves, never one of each; +1 for the Trust Spirit', () => {
  // (3 players: one of the 3 Sheriffs is left out.)
  const { p, st } = table({ 'p1.night': ['sheriff', 'werewolf', 'werewolf'], 'p2.night': ['sheriff', 'villager', 'werewolf'], 'p3.night': ['villager'] }, { spirits: { p1: 'trust', p2: 'none', p3: 'none' } });
  assert.deepEqual(zoneTricks(p, st, 'p1.night').tricks.map((t) => [t.label, t.points]), [['Loyalty', 7]], '2 + 4, +1 for the Trust Spirit');
  assert.deepEqual(zoneTricks(p, st, 'p2.night').tricks.map((t) => t.label), ['Dinner'], 'a Villager and a Werewolf are no Loyalty');
  const v = st.zones['p3.night'].cards.pop();
  Object.assign(st.cards[v], { zone: 'p2.night' });
  st.zones['p2.night'].cards.push(v);
  assert.deepEqual(zoneTricks(p, st, 'p2.night').tricks.map((t) => [t.label, t.points]), [['Loyalty', 4]]);
});

test('bots play whole games with the Piper and the Robber, every move legal', () => {
  const p = applyVariants(normalizeProject(werewolfProject()), {});
  let raids = 0;
  for (const seed of [3, 4]) {
    const st = createGame(p, { players, seed });
    let guard = 0;
    while (st.status === 'playing' && guard++ < 2000) {
      const pid = activePlayer(st).id;
      const turn = st.turn.number;
      for (const a of setsBotTurn(p, st, pid, seed === 3 ? 'standard' : 'spoiler')) {
        assert.equal(checkAction(p, st, { ...a, actor: pid }), null, JSON.stringify(a));
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
      if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) apply(p, st, { type: 'endTurn', actor: pid });
    }
    assert.equal(st.status, 'ended');
    assert.equal(Object.values(st.zones).reduce((s, z) => s + z.cards.length, 0), 106 - 10);
    raids += st.log.filter((e) => e.data?.raid || e.type === 'raid').length;
  }
  assert.ok(raids > 0, 'the bots use them');
});
