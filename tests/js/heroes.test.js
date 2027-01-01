// "Super, Probably" and the duel style: the cards fit together, situations are judged
// from the words on the cards, and whole games play through for 2 to 6 players.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, POWERS, SITUATIONS, characterCard, heroesProject, powerCard, situationCard } from '../../static/js/heroes.js';
import { NEEDS, needOf, orders, placing, prosCons, rateOrders, scoreOf, traits } from '../../static/js/duel.js';
import { activePlayer, apply, checkAction, createGame, duelSituations } from '../../static/js/engine.js';
import { buildPrompt } from '../../static/js/ai.js';
import { finishTurn, takeAiTurn } from '../../static/js/turns.js';
import { normalizeProject } from '../../static/js/model.js';

const power = (id) => powerCard(POWERS.find((p) => p.id === id));
const sit = (id) => situationCard(SITUATIONS.find((s) => s.id === id));
const person = (id) => characterCard(CHARACTERS.find((c) => c.id === id));
const game = (n, controller = 'human', seed = 5) => {
  const p = normalizeProject(heroesProject());
  return [p, createGame(p, { players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, controller })), seed })];
};
const cards = (st, zone) => [...st.zones[zone].cards];
const defOf = (p, st, u) => p.cards.find((c) => c.id === st.cards[u].defId);
const next = (p, st) => apply(p, st, { type: 'continue', actor: 'designer' });
const buildAction = (p, st, id) => {
  const hand = cards(st, `${id}.hand`);
  const isPerson = (u) => defOf(p, st, u).tags.includes('character');
  return { type: 'build', character: hand.find(isPerson), cards: hand.filter((u) => !isPerson(u)).slice(0, 3), name: `Hero ${id}`, actor: id };
};
const buildAll = (p, st) => { for (const x of st.players) apply(p, st, buildAction(p, st, x.id)); };
const plan = (p, st) => { const id = activePlayer(st).id; apply(p, st, { type: 'plan', order: cards(st, `${id}.hero`), actor: id }); };
const planAll = (p, st) => { while (!st.pending) plan(p, st); };

const on = (c, mark) => prosCons(c.rules).filter((x) => x.mark === mark).map((x) => x.name);
const names = SITUATIONS.map((s) => s.name);
const times = (list) => names.map((n) => list.filter((x) => x === n).length);

test('Every power has three numbers from 1 to 4, and two situations on each side, spread evenly', () => {
  assert.ok(POWERS.length >= 50);
  assert.equal(new Set(POWERS.map((p) => p.id)).size, POWERS.length);
  const total = {};
  for (const p of POWERS) {
    // Read back from the card, as the judging does.
    const card = powerCard(p);
    const list = traits(card.stats);
    assert.equal(list.length, 3, p.name);
    for (const x of list) { assert.ok(x.value >= 1 && x.value <= 4, `${p.name} ${x.name}`); total[x.id] = (total[x.id] || 0) + x.value; }
    assert.equal(list.reduce((n, x) => n + x.value, 0), 7, `${p.name}: the numbers add up to 7`);
    for (const mark of ['+', '-']) assert.equal(on(card, mark).filter((x) => names.includes(x)).length, 2, `${p.name} ${mark}`);
    assert.equal(new Set([...on(card, '+'), ...on(card, '-')]).size, 4, `${p.name}: nothing is on both lists`);
  }
  for (const [id, n] of Object.entries(total)) assert.ok(Math.abs(n - 350 / 6) < 3, `${id} is worth about as much as the others (${n})`);
  for (const mark of ['+', '-']) for (const n of times(POWERS.flatMap((p) => on(powerCard(p), mark)))) assert.ok(n === 3 || n === 4, `each situation is on 3 or 4 powers (${mark}${n})`);
});

test('Every character helps in two situations and hinders in one, spread over all of them', () => {
  const all = CHARACTERS.map(characterCard);
  for (const c of all) {
    assert.equal(on(c, '+').length, 2, c.name);
    assert.equal(on(c, '-').length, 1, c.name);
    for (const n of [...on(c, '+'), ...on(c, '-')]) assert.notEqual(needOf(situationCard(SITUATIONS.find((s) => s.name === n))).id, needOf(c).id, `${c.name}: ${n} is not one they are good at anyway`);
  }
  const plus = times(all.flatMap((c) => on(c, '+')));
  const minus = times(all.flatMap((c) => on(c, '-')));
  assert.ok(plus.every((n) => n <= 1) && minus.every((n) => n <= 1), 'no situation twice');
  assert.ok(plus.every((n, i) => n + minus[i] >= 1), 'every situation is on a character');
});

test('Every situation needs one thing, each need equally often, and helps and hinders some powers', () => {
  assert.equal(new Set(SITUATIONS.map((s) => s.icon)).size, SITUATIONS.length, 'icons tell situations apart on small cards');
  for (const n of Object.values(NEEDS)) assert.ok(!SITUATIONS.some((s) => s.icon === n.icon), `${n.icon} means ${n.name}`);
  for (const s of SITUATIONS) for (const k of ['helps', 'hinders']) assert.ok(POWERS.filter((p) => p[k][s.id]).length >= 3, `${s.name} ${k}`);
  for (const id of Object.keys(NEEDS)) {
    assert.equal(SITUATIONS.filter((s) => needOf(situationCard(s))?.id === id).length, SITUATIONS.length / 6, id);
    assert.equal(CHARACTERS.filter((c) => needOf(characterCard(c))?.id === id).length, 2, id);
  }
});

test('A score: the one number, then 👍 or 👎, then the character', () => {
  const card = (id, morality, style, aptitude) => ({ ...power(id), stats: { morality, style, aptitude } });
  const score = (...a) => scoreOf(...a).total;
  // The cat needs GOOD, and is on Sticky Hands' good list and on Pigeon Army's bad one.
  assert.equal(score(sit('cat'), [card('sticky-hands', 3, 3, 0)], person('big-brain')), 5);
  assert.equal(score(sit('cat'), [card('sticky-hands', 3, 3, 0)], person('heart-of-gold')), 6);
  assert.equal(score(sit('cat'), [card('pigeon-army', -2, 2, -3)], person('big-brain')), -2, 'being evil does not count against it: 0, then 👎');
  // Being at the "low" end is worth just as much when that is what is needed.
  assert.equal(score(sit('train'), [card('flight', 3, 3, -3)]), 3);
  const parts = scoreOf(sit('cat'), [card('sticky-hands', 3, 3, 0)], person('heart-of-gold')).parts;
  assert.deepEqual(parts.map((x) => [x.kind, x.value]), [['fit', 3], ['help', 2], ['character', 1]]);
  // A whole hero: every power's number and lists, and the character once.
  assert.equal(score(sit('cat'), [card('sticky-hands', 3, 0, 0), card('pigeon-army', -2, 0, 0), card('x-ray-vision', 1, 0, 0)], person('heart-of-gold')), 3 + 1 + 2 - 2 + 1);
});

test('The best, and orders rated against what everyone may send', () => {
  assert.deepEqual(placing([5, 3, 3, 0]), [0]);
  assert.deepEqual(placing([1, 4, 4, 1]), [1, 2]);
  assert.deepEqual(placing([2, 2]), [0, 1]);
  assert.equal(orders([1, 2, 3]).length, 6);
  const mine = [[5, 0, 0], [0, 5, 0], [0, 0, 5]];
  const rated = rateOrders(mine, [[[1, 1, 1], [2, 2, 2], [3, 3, 3]]]);
  assert.deepEqual(rated.reduce((a, b) => (b.value > a.value ? b : a)).order, [0, 1, 2]);
});

test('Building: one character, three powers and a name', () => {
  const [p, st] = game(3);
  const a = buildAction(p, st, 'p1');
  assert.match(checkAction(p, st, { type: 'plan', order: [], actor: 'p1' }), /character and 3/);
  assert.match(checkAction(p, st, { ...a, character: a.cards[0] }), /characters/);
  assert.match(checkAction(p, st, { ...a, cards: a.cards.slice(1) }), /3 different/);
  apply(p, st, a);
  assert.deepEqual(cards(st, 'p1.character'), [a.character]);
  assert.equal(cards(st, 'p1.hero').length, 3);
  assert.equal(cards(st, 'p1.hand').length, 2, 'two spare powers, and no spare character');
  assert.equal(st.duel.names.p1, 'Hero p1');
  apply(p, st, { ...buildAction(p, st, 'p2'), name: '  ' });
  assert.ok(st.duel.names.p2, 'a hero without a name gets one');
});

test('The two characters you choose from are good at different things', () => {
  for (const n of [2, 6]) for (let seed = 1; seed <= 40; seed++) {
    const [p, st] = game(n, 'human', seed);
    const all = st.players.map((x) => cards(st, `${x.id}.hand`).filter((u) => defOf(p, st, u).tags.includes('character')));
    for (const two of all) assert.equal(new Set(two.map((u) => needOf(defOf(p, st, u)).id)).size, 2);
    assert.equal(new Set([...all.flat(), ...cards(st, 'characters')]).size, CHARACTERS.length);
    for (const z of Object.values(st.zones)) for (const u of z.cards) assert.equal(st.cards[u].zone, z.id, 'every card knows where it is');
  }
});

test('Plans stay secret until everyone is ready; situations are revealed one at a time', () => {
  const [p, st] = game(3);
  buildAll(p, st);
  assert.equal(duelSituations(p, st).length, 3);
  assert.match(checkAction(p, st, { type: 'move', card: cards(st, 'p1.hero')[0], to: 'p1.hand', actor: 'p1' }), /Decide/);
  assert.match(checkAction(p, st, { type: 'plan', order: [cards(st, 'p1.hero')[0]], actor: 'p1' }), /once/);
  const before = st.log.length;
  const prompt = JSON.stringify(buildPrompt(p, st, 'p2'));
  const order = cards(st, 'p1.hero').reverse();
  apply(p, st, { type: 'plan', order, actor: 'p1' });
  for (const e of st.log.slice(before)) for (const u of order) assert.ok(!e.text.includes(defOf(p, st, u).name), 'the log gives nothing away');
  const after = JSON.stringify(buildPrompt(p, st, 'p2'));
  const place = (s) => order.map((u) => s.lastIndexOf(defOf(p, st, u).name)).map((x, i, l) => l.filter((y) => y < x).length);
  assert.deepEqual(place(after), place(prompt), 'the prompt does not show the order');
  assert.equal(st.pending, null);
  planAll(p, st);
  assert.equal(st.duel.results.length, 1);
  const [r] = st.duel.results;
  assert.deepEqual(r.entries.map((e) => e.pid), ['p1', 'p2', 'p3']);
  assert.equal(r.entries[0].card, order[0]);
  for (const x of st.players) assert.equal(x.counters.score, r.winner === x.id ? 1 : 0);
});

test('One swap per game, before planning', () => {
  const [p, st] = game(2);
  buildAll(p, st);
  const [give] = cards(st, 'p1.hero');
  const [take] = cards(st, 'p1.hand');
  apply(p, st, { type: 'swap', give, take, actor: 'p1' });
  assert.ok(cards(st, 'p1.hero').includes(take) && cards(st, 'p1.hand').includes(give));
  assert.throws(() => apply(p, st, { type: 'swap', give: take, take: give, actor: 'p1' }), /already/);
});

test('A tie for best goes to a vote, or to a secret situation if nobody decides', () => {
  for (const how of ['p2', 'share', 'skip', 'duo']) {
    const [p, st] = game(how === 'duo' ? 2 : 3);
    buildAll(p, st);
    planAll(p, st);
    // Make it a tie.
    for (const x of st.players) x.counters.score = 0;
    const [res] = st.duel.results;
    Object.assign(res, { winner: null, tied: ['p1', 'p2'], showdown: undefined });
    const scores = () => st.players.map((x) => x.counters.score);
    if (how === 'p2' || how === 'share') {
      assert.throws(() => apply(p, st, { type: 'vote', winner: 'p3', actor: 'p3' }), /who tied/);
      apply(p, st, { type: 'vote', winner: how, actor: 'p3' });
      assert.throws(() => apply(p, st, { type: 'vote', winner: how, actor: 'p3' }), /nothing to vote/);
      assert.deepEqual(scores(), how === 'p2' ? [0, 1, 0] : [1, 1, 0]);
    } else {
      if (how === 'duo') assert.throws(() => apply(p, st, { type: 'vote', winner: 'p1', actor: 'p1' }), /nobody to vote/);
      const secret = cards(st, 'situations').at(-1);
      next(p, st);
      assert.equal(st.pending.type, 'duel', 'it stops to show the result');
      assert.equal(res.showdown[0].sit, secret);
      const last = res.showdown.at(-1);
      const want = ['p1', 'p2'].map((id) => scoreOf(defOf(p, st, last.sit), cards(st, `${id}.hero`).map((u) => defOf(p, st, u)), defOf(p, st, cards(st, `${id}.character`)[0])).total);
      assert.deepEqual(last.entries.map((e) => e.total), want);
      assert.equal(res.winner, want[0] > want[1] ? 'p1' : 'p2');
      assert.equal(scores().reduce((a, b) => a + b), 1);
    }
    next(p, st);
    assert.equal(st.duel.results.length, 2, 'on to the next situation');
  }
});

for (const n of [2, 3, 4, 5, 6]) {
  test(`Whole ${n}-player games with quick bots reach an end`, async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const [p, st] = game(n, 'ai-random', seed);
      const seen = new Set();
      for (let k = 0; k < 120 && st.status === 'playing'; k++) {
        if (st.pending) {
          seen.add(`${st.duel.battle}.${st.duel.results.length}`);
          next(p, st);
        } else await takeAiTurn(p, st);
      }
      assert.equal(st.status, 'ended');
      assert.equal(seen.size, 9, 'three battles of three situations');
      const bad = st.log.find((e) => /rejected|failed|did not make|⚠/.test(e.text));
      assert.ok(!bad, bad?.text);
      const top = Math.max(...st.players.map((x) => x.counters.score));
      assert.deepEqual(st.result.winners, st.players.filter((x) => x.counters.score === top).map((x) => x.id));
    }
  });
}

test('An AI that answers with nonsense still gets a legal turn', () => {
  const [p, st] = game(2);
  for (let i = 0; i < 4; i++) finishTurn(p, st, activePlayer(st));
  assert.equal(cards(st, 'p1.hero').length, 3);
  assert.equal(st.pending.type, 'duel');
});

test('A copy made with the older rules says so', () => {
  const p = normalizeProject(heroesProject());
  for (const c of p.cards) if (c.tags.includes('heroic') || c.tags.includes('mundane')) c.rules = '✨ Showy (most Style)';
  p.cards = p.cards.filter((c) => !c.tags.includes('character'));
  assert.throws(() => createGame(p, { players: [{ name: 'A', controller: 'human' }, { name: 'B', controller: 'human' }], seed: 1 }), /older rules/);
});

test('The most wins in a battle earn a bonus, shared by everyone who is level', () => {
  for (const [winners, want] of [[['p1', 'p1', 'p2'], [3, 1, 0]], [['p1', 'p2', 'p3'], [2, 2, 2]], [['share', 'p2', 'p3'], [1, 3, 1]], [['p3', 'p3', 'p3'], [0, 0, 4]]]) {
    const [p, st] = game(3);
    buildAll(p, st);
    planAll(p, st);
    for (const x of st.players) x.counters.score = 0;
    for (const [i, winner] of winners.entries()) {
      // Force the outcome: a tie that the table settles.
      const before = st.players.map((x) => x.counters.score);
      const r = st.duel.results[i];
      if (r.winner) { st.players.forEach((x) => { x.counters.score = before[x.seat] - (r.winner === x.id && i ? 1 : 0); }); }
      if (r.bonus) { for (const id of r.bonus) st.players.find((x) => x.id === id).counters.score -= 1; delete r.bonus; }
      Object.assign(r, { winner: null, tied: winner === 'share' ? ['p1', 'p2'] : [winner, winner === 'p1' ? 'p2' : 'p1'] });
      apply(p, st, { type: 'vote', winner, actor: 'p1' });
      if (i < 2) next(p, st);
    }
    assert.deepEqual(st.players.map((x) => x.counters.score), want, winners.join());
    assert.equal(st.duel.results[2].bonus.length, want.filter((x) => x === Math.max(...want)).length);
  }
});

test('Nobody waits for a turn to build or plan', () => {
  const [p, st] = game(4);
  for (const id of ['p3', 'p1', 'p4']) apply(p, st, buildAction(p, st, id));
  assert.match(checkAction(p, st, buildAction(p, st, 'p3')) || '', /ready/);
  assert.equal(activePlayer(st).id, 'p2');
  apply(p, st, buildAction(p, st, 'p2'));
  for (const id of ['p4', 'p2', 'p3', 'p1']) apply(p, st, { type: 'plan', order: cards(st, `${id}.hero`), actor: id });
  assert.equal(st.duel.results.length, 1);
});
