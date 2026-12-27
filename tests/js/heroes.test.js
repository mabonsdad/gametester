// "Super, Probably": the powers and situations fit together, battles follow the
// written rules, and the sample project plays through to its automatic end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWERS, SITUATIONS, STYLES, battle, heroesProject } from '../../static/js/heroes.js';
import { activePlayer, apply, cardDef, createGame } from '../../static/js/engine.js';
import { prosCons } from '../../static/js/ui.js';
import { normalizeProject } from '../../static/js/model.js';

const power = (id) => POWERS.find((p) => p.id === id);
const sit = (id) => SITUATIONS.find((s) => s.id === id);

test('Every power has scores out of 7 and three known situations on each side', () => {
  assert.ok(POWERS.length >= 20);
  assert.equal(new Set(POWERS.map((p) => p.id)).size, POWERS.length);
  for (const p of POWERS) {
    for (const k of ['cool', 'evil']) assert.ok(Number.isInteger(p[k]) && p[k] >= 1 && p[k] <= 7, `${p.name} ${k}`);
    for (const k of ['helps', 'hinders']) {
      assert.equal(Object.keys(p[k]).length, 3, `${p.name} ${k}`);
      for (const [id, why] of Object.entries(p[k])) assert.ok(sit(id) && why, `${p.name} ${k} ${id}`);
    }
  }
});

test('Every situation helps and hinders at least three powers; each style is used equally', () => {
  for (const s of SITUATIONS) {
    for (const k of ['helps', 'hinders']) assert.ok(POWERS.filter((p) => p[k][s.id]).length >= 3, `${s.name} ${k}`);
  }
  for (const k of Object.keys(STYLES)) assert.equal(SITUATIONS.filter((s) => s.style === k).length, 4, k);
});

test('Each power card lists its reasons so that the pros and cons card face can show them', () => {
  for (const c of heroesProject().cards.filter((x) => x.tags.includes('power'))) {
    const points = prosCons(c.rules);
    assert.equal(points.filter((x) => x.mark === '+').length, 3, c.name);
    assert.equal(points.filter((x) => x.mark === '-').length, 3, c.name);
  }
});

test('Battles: helps, hinders, double-edged powers and style', () => {
  // Cat: 3 helps + style (least evil) against 3 hinders.
  const cat = battle(sit('cat'), ['flight', 'stretchy-limbs', 'sticky-hands'].map(power), ['laser-eyes', 'sonic-scream', 'pigeon-army'].map(power));
  assert.deepEqual(cat, { a: 4, b: -3, winner: 'a' });
  // Laser Eyes both helps and hinders a date, so only style counts (cool 6 v 3).
  assert.deepEqual(battle(sit('date'), [power('laser-eyes')], [power('shrinking')]), { a: 1, b: 0, winner: 'a' });
  // Same cool, neither helped nor hindered: a draw.
  assert.equal(battle(sit('volcano'), [power('invisibility')], [power('shape-shifting')]).winner, null);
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
