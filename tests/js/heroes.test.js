// "Super, Probably" and the duel style: the cards fit together, rounds are judged
// from the words on the cards, and whole games play through for 1 to 4 players.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWERS, SCALES, SITUATIONS, heroesProject, powerCard, situationCard } from '../../static/js/heroes.js';
import { combine, judge, orders, prosCons, rateOrders, schedule, tally, wantsOf } from '../../static/js/duel.js';
import { activePlayer, apply, checkAction, createGame, duelPairs, duelSituations } from '../../static/js/engine.js';
import { buildPrompt } from '../../static/js/ai.js';
import { takeAiTurn } from '../../static/js/turns.js';
import { normalizeProject } from '../../static/js/model.js';

const power = (id) => powerCard(POWERS.find((p) => p.id === id));
const sit = (id) => situationCard(SITUATIONS.find((s) => s.id === id));
const game = (n, controller = 'human', seed = 5) => {
  const p = normalizeProject(heroesProject());
  return [p, createGame(p, { players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, controller })), seed })];
};
const cards = (st, zone) => [...st.zones[zone].cards];
const buildAll = (p, st) => { for (const x of st.players) apply(p, st, { type: 'build', cards: cards(st, `${x.id}.hand`).slice(0, 3), actor: x.id }); };
const plan = (p, st) => { const id = activePlayer(st).id; apply(p, st, { type: 'plan', order: cards(st, `${id}.hero`), actor: id }); };

test('Every power has three measures from 1 to 7 and three known situations on each side', () => {
  assert.ok(POWERS.length >= 50);
  assert.equal(new Set(POWERS.map((p) => p.id)).size, POWERS.length);
  const names = SITUATIONS.map((s) => s.name);
  for (const p of POWERS) {
    for (const { stat } of SCALES) assert.ok(Number.isInteger(p[stat]) && p[stat] >= 1 && p[stat] <= 7, `${p.name} ${stat}`);
    // Read back from the card's words, as the judging does.
    const points = prosCons(powerCard(p).rules);
    for (const mark of ['+', '-']) assert.equal(points.filter((x) => x.mark === mark && x.why && names.includes(x.name)).length, 3, `${p.name} ${mark}`);
  }
});

test('Every situation helps and hinders some powers; half want each end of each scale', () => {
  assert.ok(SITUATIONS.length >= 30);
  assert.equal(new Set(SITUATIONS.map((s) => s.icon)).size, SITUATIONS.length, 'icons tell situations apart on small cards');
  for (const s of SITUATIONS) {
    for (const k of ['helps', 'hinders']) assert.ok(POWERS.filter((p) => p[k][s.id]).length >= 3, `${s.name} ${k}`);
    assert.deepEqual(wantsOf(situationCard(s)).map((w) => w.stat), SCALES.map((c) => c.stat), s.name);
  }
  SCALES.forEach((c, i) => assert.equal(SITUATIONS.filter((s) => wantsOf(situationCard(s))[i].sign === 1).length, SITUATIONS.length / 2, c.name));
});

test('A round: helps, hinders, double-edged powers and what the situation wants', () => {
  const score = (s, a, b) => { const r = judge(sit(s), power(a), power(b)); return [r.a, r.b, r.winner]; };
  // Cat wants least Style, Evil and Brains: Endless Custard (2,2,1) has all three over Shape-Shifting (6,7,5).
  // The cat is on neither card.
  assert.deepEqual(score('cat', 'endless-custard', 'shape-shifting'), [3, 0, 'a']);
  // Flight (7,1,4) is helped and less evil; Laser Eyes (6,6,1) is hindered, but less showy and less brainy.
  assert.deepEqual(score('cat', 'flight', 'laser-eyes'), [2, 1, 'a']);
  // A date both helps and hinders Laser Eyes, so only the wants count.
  assert.deepEqual(score('date', 'laser-eyes', 'sticky-hands'), [1, 2, 'b']);
  assert.deepEqual(score('talks', 'flight', 'flight'), [0, 0, null]);
  assert.match(judge(sit('cat'), power('flight'), power('laser-eyes')).why.b.join('|'), /−1 The cat is fine/);
});

test('Best of three, and orders rated against every reply', () => {
  const r = (...w) => tally(w.map((winner) => ({ winner }))).winner;
  assert.equal(r('a', 'b', 'a'), 'a');
  assert.equal(r('b', null, null), 'b');
  assert.equal(r('a', 'b', null), null);
  assert.equal(orders([1, 2, 3]).length, 6);
  const rated = rateOrders(['cat', 'moon', 'date'].map(sit), ['flight', 'telekinesis', 'perfect-hair'].map(power), ['laser-eyes', 'mind-control', 'pigeon-army'].map(power));
  const value = (...ids) => rated.find((x) => x.order.map((c) => c.id).join() === ids.map((i) => `k_${i}`).join()).value;
  assert.ok(value('flight', 'telekinesis', 'perfect-hair') > value('telekinesis', 'perfect-hair', 'flight'));
});

test('A whole hero counts every help and hinder, and its totals', () => {
  const hero = combine(['flight', 'laser-eyes', 'sticky-hands'].map(power));
  assert.deepEqual(hero.stats, { style: 14, evil: 9, brains: 7 });
  // Cat: Flight and Sticky Hands help, Laser Eyes hinders.
  const r = judge(sit('cat'), hero, combine([]));
  assert.equal(r.why.a.filter((x) => x.startsWith('+1')).length, 2);
  assert.equal(r.a, 1);
});

test('Everybody meets everybody once; two players meet three times', () => {
  for (const n of [3, 4]) {
    const met = schedule(n).flat().map((p) => [...p].sort().join('-'));
    assert.equal(met.length, (n * (n - 1)) / 2);
    assert.equal(new Set(met).size, met.length);
  }
  assert.equal(schedule(2).length, 3);
});

test('Plans stay secret until both are in, then rounds are judged and scored', () => {
  const [p, st] = game(2);
  assert.match(checkAction(p, st, { type: 'plan', order: [], actor: 'p1' }), /Choose 3/);
  buildAll(p, st);
  assert.equal(duelSituations(p, st).length, 3);
  assert.equal(activePlayer(st).id, 'p1');
  assert.match(checkAction(p, st, { type: 'move', card: cards(st, 'p1.hero')[0], to: 'p1.hand', actor: 'p1' }), /Decide/);
  assert.match(checkAction(p, st, { type: 'plan', order: [cards(st, 'p1.hero')[0]], actor: 'p1' }), /once/);
  const before = st.log.length;
  plan(p, st);
  const names = cards(st, 'p1.hero').map((u) => p.cards.find((c) => c.id === st.cards[u].defId).name);
  for (const e of st.log.slice(before)) for (const n of names) assert.ok(!e.text.includes(n), `the log gives away ${n}`);
  const seen = JSON.stringify(buildPrompt(p, st, 'p2'));
  assert.ok(!seen.includes(JSON.stringify(st.duel.plans.p1).slice(1, -1)) || seen.includes('whose hero has'), 'only the hero is shown');
  assert.equal(st.pending, null);
  plan(p, st);
  assert.equal(st.pending.type, 'duel');
  const [r] = st.duel.results;
  assert.equal(r.rounds.length, 3);
  const total = st.players.reduce((n, x) => n + x.counters.score, 0);
  assert.equal(total, r.level ? 0 : 1);
});

test('One swap per game, before planning', () => {
  const [p, st] = game(2);
  buildAll(p, st);
  const [give] = cards(st, 'p1.hero');
  const [take] = cards(st, 'p1.hand');
  apply(p, st, { type: 'swap', give, take, actor: 'p1' });
  assert.ok(cards(st, 'p1.hero').includes(take) && cards(st, 'p1.hand').includes(give));
  assert.equal(cards(st, 'p1.hero').length, 3);
  assert.throws(() => apply(p, st, { type: 'swap', give: take, take: give, actor: 'p1' }), /already/);
});

test('A level battle goes to a vote, or to a secret situation if nobody decides', () => {
  for (const how of ['p2', 'both', 'skip', 'duo', 'solo']) {
    const [p, st] = game({ duo: 2, solo: 1 }[how] || 3);
    buildAll(p, st);
    while (!st.pending) plan(p, st);
    // Make it level.
    for (const x of st.players) x.counters.score = 0;
    Object.assign(st.duel.results[0], { winner: null, level: true });
    const [res] = st.duel.results;
    if (how === 'p2' || how === 'both') {
      assert.throws(() => apply(p, st, { type: 'vote', battle: 0, winner: 'p3', actor: 'p1' }), /one of the two/);
      apply(p, st, { type: 'vote', battle: 0, winner: how, actor: 'p1' });
      assert.throws(() => apply(p, st, { type: 'vote', battle: 0, winner: how, actor: 'p1' }), /nothing to vote/);
      assert.deepEqual(st.players.map((x) => x.counters.score), how === 'p2' ? [0, 1, 0] : [1, 1, 0], how);
    } else {
      if (how !== 'skip') assert.throws(() => apply(p, st, { type: 'vote', battle: 0, winner: 'p1', actor: 'p1' }), /nobody to vote/);
      const def = (u) => p.cards.find((c) => c.id === st.cards[u].defId);
      const hero = (zone) => combine(cards(st, zone).map(def));
      const [a, b] = [hero('p1.hero'), hero(how === 'solo' ? 'understudy' : 'p2.hero')];
      const secret = cards(st, 'situations').at(-1);
      apply(p, st, { type: 'continue', actor: 'designer' });
      assert.equal(st.pending.type, 'duel', 'it stops to show the result');
      assert.equal(res.showdown[0].sit, secret);
      const last = res.showdown.at(-1);
      const r = judge(def(last.sit), a, b);
      assert.deepEqual([last.a, last.b], [r.a, r.b]);
      assert.equal(res.winner, r.winner === 'a' ? 'p1' : how === 'solo' ? 'rival' : 'p2');
      assert.equal(st.players.reduce((n, x) => n + x.counters.score, 0), res.winner === 'rival' ? 0 : 1);
    }
    apply(p, st, { type: 'continue', actor: 'designer' });
    assert.equal(st.duel.battle, 2);
    assert.equal(st.pending, null);
  }
});

for (const n of [1, 2, 3, 4]) {
  test(`Whole ${n}-player games with quick bots reach an end`, async () => {
    for (let seed = 1; seed <= 15; seed++) {
      const [p, st] = game(n, 'ai-random', seed);
      let secrets = 0;
      const battles = new Set();
      for (let k = 0; k < 60 && st.status === 'playing'; k++) {
        if (st.pending) {
          battles.add(st.duel.battle);
          secrets += (st.duel.results.every((r) => r.winner) ? st.duel.results.reduce((n, r) => n + (r.showdown?.length || 0), 0) : 0);
          assert.equal(st.duel.results.length, n === 4 ? 2 : 1);
          assert.equal(duelPairs(p, st).length, st.duel.results.length);
          apply(p, st, { type: 'continue', actor: 'designer' });
        } else await takeAiTurn(p, st);
      }
      assert.equal(st.status, 'ended');
      assert.equal(battles.size, 3);
      assert.equal(st.zones.used.cards.length, (n === 1 ? 18 : 9) + secrets);
      assert.ok(!st.log.some((e) => /rejected|failed|did not make|⚠/.test(e.text)), st.log.map((e) => e.text).find((x) => /rejected|failed|did not make|⚠/.test(x)));
      assert.ok(n === 1 || st.result.winners.length);
    }
  });
}

test('An AI that answers with nonsense still gets a legal turn', async () => {
  const [p, st] = game(2);
  const { finishTurn } = await import('../../static/js/turns.js');
  finishTurn(p, st, st.players[0]);
  assert.equal(cards(st, 'p1.hero').length, 3);
  finishTurn(p, st, st.players[1]);
  finishTurn(p, st, st.players[0]);
  finishTurn(p, st, st.players[1]);
  assert.equal(st.pending.type, 'duel');
});
