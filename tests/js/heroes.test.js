// "Super, Probably": the powers and situations fit together, battles follow the
// written rules, and the sample project plays through to its automatic end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWERS, SCALES, SITUATIONS, battle, heroesProject, wants } from '../../static/js/heroes.js';
import { activePlayer, apply, cardDef, createGame } from '../../static/js/engine.js';
import { prosCons } from '../../static/js/ui.js';
import { normalizeProject } from '../../static/js/model.js';

const power = (id) => POWERS.find((p) => p.id === id);
const sit = (id) => SITUATIONS.find((s) => s.id === id);

test('Every power has scores out of 7 and three known situations on each side', () => {
  assert.ok(POWERS.length >= 50);
  assert.equal(new Set(POWERS.map((p) => p.id)).size, POWERS.length);
  for (const p of POWERS) {
    for (const k of ['style', 'evil', 'brains']) assert.ok(Number.isInteger(p[k]) && p[k] >= 1 && p[k] <= 7, `${p.name} ${k}`);
    for (const k of ['helps', 'hinders']) {
      assert.equal(Object.keys(p[k]).length, 3, `${p.name} ${k}`);
      for (const [id, why] of Object.entries(p[k])) assert.ok(sit(id) && why, `${p.name} ${k} ${id}`);
    }
  }
});

test('Every situation helps and hinders some powers; half want each end of each scale', () => {
  assert.ok(SITUATIONS.length >= 30);
  assert.equal(new Set(SITUATIONS.map((s) => s.icon)).size, SITUATIONS.length, 'icons tell situations apart on small cards');
  for (const s of SITUATIONS) {
    for (const k of ['helps', 'hinders']) assert.ok(POWERS.filter((p) => p[k][s.id]).length >= 3, `${s.name} ${k}`);
    SCALES.forEach((sc, i) => assert.ok([sc.low.code, sc.high.code].includes(s.wants[i]), `${s.name} ${sc.name}`));
  }
  SCALES.forEach((sc, i) => assert.equal(SITUATIONS.filter((s) => s.wants[i] === sc.high.code).length, SITUATIONS.length / 2, sc.name));
});

test('Each power card lists its reasons so that the pros and cons card face can show them', () => {
  for (const c of heroesProject().cards.filter((x) => x.tags.includes('power'))) {
    const points = prosCons(c.rules);
    assert.equal(points.filter((x) => x.mark === '+').length, 3, c.name);
    assert.equal(points.filter((x) => x.mark === '-').length, 3, c.name);
  }
});

test('Battles: helps, hinders, double-edged powers and the three measures', () => {
  // Cat wants sensible, service, brawn. Endless Custard (2,2,1) has all three; neither side is listed.
  assert.deepEqual(wants(sit('cat')).map((w) => w.label), ['SENSIBLE', 'SERVICE', 'BRAWN']);
  assert.deepEqual(battle(sit('cat'), [power('endless-custard')], [power('shape-shifting')]), { a: 3, b: 0, winner: 'a' });
  // Helps and hinders: Flight +1, Laser Eyes -1; Flight is also less evil, Laser Eyes less showy and brainy.
  assert.deepEqual(battle(sit('cat'), [power('flight')], [power('laser-eyes')]), { a: 2, b: 1, winner: 'a' });
  // Laser Eyes both helps and hinders a date, so only the measures count.
  assert.deepEqual(battle(sit('date'), [power('laser-eyes')], [power('sticky-hands')]), { a: 1, b: 1, winner: null });
  // The same totals score nothing for either side.
  assert.deepEqual(battle(sit('talks'), [power('flight')], [power('flight')]), { a: 0, b: 0, winner: null });
});

test('The table adds up each hero, and nobody can change the totals by hand', () => {
  const p = normalizeProject(heroesProject());
  const st = createGame(p, { players: [{ name: 'A' }, { name: 'B' }], seed: 3 });
  const cards = st.zones['p1.hand'].cards.slice(0, 3);
  for (const u of cards) apply(p, st, { type: 'move', card: u, to: 'p1.hero', actor: 'p1' });
  const total = (k) => cards.reduce((n, u) => n + cardDef(p, st, u).stats[k], 0);
  for (const k of ['style', 'evil', 'brains']) assert.equal(st.players[0].counters[k], total(k), k);
  assert.equal(st.players[1].counters.style, 0);
  apply(p, st, { type: 'move', card: cards[0], to: 'p1.hand', actor: 'p1' });
  assert.equal(st.players[0].counters.evil, total('evil') - cardDef(p, st, cards[0]).stats.evil);
  assert.throws(() => apply(p, st, { type: 'counter', player: 'p1', counter: 'evil', delta: 1, actor: 'p1' }), /worked out/);
});

for (const [n, turns] of [[1, 6], [2, 8], [3, 9], [4, 12]]) {
  test(`A ${n}-player game has enough cards and ends by itself after ${turns} turns`, () => {
    const p = normalizeProject(heroesProject());
    const st = createGame(p, { players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, controller: 'human' })), seed: 5 });
    const top = (z) => st.zones[z].cards.at(-1);
    const reveal = () => {
      assert.ok(top('situations'));
      apply(p, st, { type: 'move', card: top('situations'), to: 'arena', actor: activePlayer(st).id });
      for (let k = 0; n === 1 && k < 3; k++) {
        assert.ok(top('powers'));
        apply(p, st, { type: 'move', card: top('powers'), to: 'understudy', actor: 'p1' });
      }
    };
    for (let t = 1; t <= turns; t++) {
      assert.equal(st.status, 'playing', `turn ${t}`);
      const pid = activePlayer(st).id;
      if (t <= n) {
        assert.equal(st.zones[`${pid}.hand`].cards.length, 5);
        for (const u of st.zones[`${pid}.hand`].cards.slice(0, 3)) apply(p, st, { type: 'move', card: u, to: `${pid}.hero`, actor: pid });
        if (t === n) reveal();
      } else {
        assert.ok(cardDef(p, st, top('arena')).tags.includes('situation'));
        apply(p, st, { type: 'counter', player: pid, counter: 'score', delta: 1, actor: pid });
        for (const z of ['arena', 'understudy']) for (const u of [...st.zones[z].cards]) apply(p, st, { type: 'move', card: u, to: 'used', actor: pid });
        if (t < turns) reveal();
      }
      apply(p, st, { type: 'endTurn', actor: pid });
    }
    assert.notEqual(st.status, 'playing');
    assert.equal(st.zones.arena.cards.length, 0);
  });
}
