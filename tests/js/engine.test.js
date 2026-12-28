// Engine tests (node --test tests/js/). Plays whole games with random legal
// moves and checks the automated rules hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProject, whistProject, sampleProject } from '../../static/js/model.js';
import {
  activePlayer, apply, checkAction, createGame, describeAutomation, legalMoves, teamOf, trickWinner, clone,
} from '../../static/js/engine.js';
import { check, run } from '../../static/js/expr.js';

function rng(seed) {
  let x = seed >>> 0;
  return () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
}

const players4 = ['North', 'East', 'South', 'West'].map((name) => ({ name, controller: 'ai-random' }));

test('formulas', () => {
  assert.equal(run('max(0, teamTricks - 6)', { teamTricks: 9 }), 3);
  assert.equal(run('max(0, teamTricks - 6)', { teamTricks: 4 }), 0);
  assert.equal(run('score >= 5 && hand > 1', { score: 5, hand: 2 }), true);
  assert.equal(run('tricks == 0 ? 10 : -tricks', { tricks: 0 }), 10);
  assert.equal(run('wonCount("suit", "Hearts") * 2', { wonCount: (s, v) => (s === 'suit' && v === 'Hearts' ? 4 : 0) }), 8);
  assert.equal(run('(1 + 2) * 3 % 4', {}), 1);
  assert.match(check('max(0, '), /Expected|Unexpected/);
  assert.match(check('a.b'), /Unexpected/);
  assert.throws(() => run('nope + 1', {}), /Unknown name/);
  assert.equal(check('score >= 5'), '');
});

test('trick winner: trumps beat the led suit; off-suit cards never win', () => {
  const p = normalizeProject(whistProject());
  const st = createGame(p, { players: players4, seed: 1 });
  const id = (name) => Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name).uid;
  const plays = (names) => names.map((n, i) => ({ pid: `p${i + 1}`, card: id(n) }));
  assert.equal(trickWinner(p, st, plays(['5♥', 'K♥', 'A♠', '2♥']), 'Clubs').pid, 'p2');    // A♠ is off-suit
  assert.equal(trickWinner(p, st, plays(['5♥', 'K♥', '2♣', 'A♥']), 'Clubs').pid, 'p3');    // lowest trump wins
  assert.equal(trickWinner(p, st, plays(['5♥', '3♣', '9♣', 'A♥']), 'Clubs').pid, 'p3');    // higher trump
  assert.equal(trickWinner(p, st, plays(['5♥', 'K♥', 'A♠', 'A♥']), null).pid, 'p4');       // no trumps
});

test('whist plays to a finish with legal moves, correct scoring and partnerships', () => {
  const p = normalizeProject(whistProject());
  for (let seed = 1; seed <= 15; seed++) {
    const st = createGame(p, { players: players4, seed });
    const r = rng(seed);
    assert.equal(st.teams.length, 2);
    assert.deepEqual(st.teams[0].players, ['p1', 'p3']);
    assert.ok(st.hand.trump, 'trump chosen');
    let handNo = st.hand.number;
    let safety = 0;
    let lastHandTricks = null;
    while (st.status === 'playing' && safety++ < 5000) {
      const pid = activePlayer(st).id;
      const lm = legalMoves(p, st, pid);
      assert.ok(lm.legal.length > 0, 'always a legal card');
      // an illegal card (if any) must be rejected with a reason
      const illegal = Object.entries(lm.cards).find(([, why]) => why);
      if (illegal) assert.match(checkAction(p, st, { type: 'move', card: illegal[0], to: 'trick', actor: pid }), /follow suit/);
      // every legal card follows suit when following is possible
      if (st.hand.led) {
        const hand = st.zones[`${pid}.hand`].cards;
        const suit = (u) => p.cards.find((d) => d.id === st.cards[u].defId).stats.suit;
        if (hand.some((u) => suit(u) === st.hand.led)) assert.ok(lm.legal.every((u) => suit(u) === st.hand.led));
      }
      const card = lm.legal[Math.floor(r() * lm.legal.length)];
      assert.equal(checkAction(p, st, { type: 'move', card, to: 'trick', actor: pid }), null);
      const before = clone(st.hand);
      apply(p, st, { type: 'move', card, to: 'trick', actor: pid });
      if (st.status === 'playing' && st.hand.number !== handNo) {
        lastHandTricks = before; // hand just finished
        handNo = st.hand.number;
      }
      // partners always share a score
      for (const t of st.teams) {
        const [a, b] = t.players.map((id) => st.players.find((x) => x.id === id).counters.score);
        assert.equal(a, b);
      }
    }
    assert.equal(st.status, 'ended', `seed ${seed} finished`);
    const winners = st.result.winners;
    assert.equal(winners.length, 2, 'a partnership wins');
    assert.ok(st.players.find((x) => x.id === winners[0]).counters.score >= 5);
    assert.equal(teamOf(st, winners[0]), teamOf(st, winners[1]));
    // every completed hand had 13 tricks, and scores only change by tricks over six
    const handLogs = st.log.filter((e) => e.type === 'hand' && /over - tricks/.test(e.text));
    assert.ok(handLogs.length >= 1);
    for (const e of handLogs) {
      const nums = [...e.text.matchAll(/\) (\d+)/g)].map((m) => Number(m[1]));
      assert.equal(nums.reduce((a, b) => a + b, 0), 13, e.text);
    }
    for (const e of st.log.filter((x) => x.type === 'score')) {
      assert.ok(e.data.amount >= 1 && e.data.amount <= 7, e.text);
    }
  }
});

test('strict mode blocks non-play actions in trick games; designer actions are not checked', () => {
  const p = normalizeProject(whistProject());
  const st = createGame(p, { players: players4, seed: 3 });
  const pid = activePlayer(st).id;
  assert.match(checkAction(p, st, { type: 'endTurn', actor: pid }), /automatically/);
  assert.match(checkAction(p, st, { type: 'draw', from: 'deck', actor: pid }), /not part of this game/);
  assert.match(checkAction(p, st, { type: 'counter', player: pid, counter: 'score', delta: 1, actor: pid }), /automatic/);
  assert.equal(checkAction(p, st, { type: 'counter', player: pid, counter: 'score', delta: 1, actor: 'designer' }), null);
  const other = st.players.find((x) => x.id !== pid).id;
  const otherCard = st.zones[`${other}.hand`].cards[0];
  assert.match(checkAction(p, st, { type: 'move', card: otherCard, to: 'trick', actor: other }), /turn/);
  assert.ok(describeAutomation(p).some((l) => l.includes('max(0, teamTricks - 6)')));
});

test('free-form projects are unchanged: no restrictions, turn-end scoring works', () => {
  const p = normalizeProject(sampleProject());
  p.automation.scoring = [{ event: 'turnEnd', who: 'active', counter: 'score', expr: 'cardsInHand', when: '', label: 'test' }];
  const st = createGame(p, { players: players4.slice(0, 3), seed: 2 });
  assert.equal(legalMoves(p, st, 'p1'), null);
  assert.equal(checkAction(p, st, { type: 'endTurn', actor: 'p1' }), null);
  const n = st.zones['p1.hand'].cards.length;
  apply(p, st, { type: 'endTurn', actor: 'p1' });
  assert.equal(st.players[0].counters.score, n);
  assert.equal(activePlayer(st).id, 'p2');
});

// ------------------------------------------------------------------ shedding + pauses
import { switchbackProject } from '../../static/js/model.js';
import { announcementsDue, cardEffects, shedColours, shedTop } from '../../static/js/engine.js';

function playShedTurn(p, st, r) {
  const pid = activePlayer(st).id;
  const lm = legalMoves(p, st, pid);
  const stat = (u, k) => p.cards.find((d) => d.id === st.cards[u].defId).stats[k];
  if (lm.legal.length && r() < 0.85) {
    const card = lm.legal[Math.floor(r() * lm.legal.length)];
    // legal means: matches colour or value, or is wild
    const fx = cardEffects(p, st, card);
    assert.ok(fx.wild || String(stat(card, 'colour')) === st.hand.colour || String(stat(card, 'value')) === st.hand.value);
    const colours = shedColours(p);
    const choose = colours[Math.floor(r() * colours.length)];
    // say "Last card!" when due, but forget sometimes
    const due = announcementsDue(p, st, pid, card);
    const announce = due.filter(() => r() < 0.6);
    assert.equal(checkAction(p, st, { type: 'move', card, to: 'discard', actor: pid, choose, announce }), null);
    const nextBefore = st.players[(st.players.findIndex((x) => x.id === pid) + st.dir + st.players.length) % st.players.length];
    const nextHand = st.zones[`${nextBefore.id}.hand`].cards.length;
    const dirBefore = st.dir;
    const roundBefore = st.hand.number;
    const pendingBefore = st.hand.pendingDraw;
    apply(p, st, { type: 'move', card, to: 'discard', actor: pid, choose, announce });
    const sameRound = st.status === 'playing' && st.hand.number === roundBefore;
    if (!sameRound) return; // went out: the next round has been dealt
    assert.equal(shedTop(p, st), card);
    if (fx.wild) assert.equal(st.hand.colour, choose);
    else assert.equal(st.hand.colour, String(stat(card, 'colour')));
    if (fx.reverse) assert.equal(st.dir, -dirBefore);
    if (fx.draw) {
      // stacking: nothing drawn yet; the next player faces the running total
      assert.equal(st.hand.pendingDraw, pendingBefore + fx.draw);
      assert.equal(activePlayer(st).id, nextBefore.id);
    } else if (fx.skip || (fx.reverse && st.players.length === 2)) {
      assert.notEqual(activePlayer(st).id, nextBefore.id, 'victim misses a turn');
    }
    // a missed "Last card!" can be caught by someone else, sometimes
    if (st.catchable && r() < 0.5) {
      const catcher = st.players.find((x) => x.id !== st.catchable.pid).id;
      const target = st.catchable.pid;
      const before = st.zones[`${target}.hand`].cards.length;
      apply(p, st, { type: 'catch', actor: catcher });
      assert.equal(st.zones[`${target}.hand`].cards.length, before + 2, 'caught player draws 2');
    }
    return;
  }
  if (lm.canDraw) {
    assert.equal(checkAction(p, st, { type: 'draw', actor: pid }), null);
    const n = st.hand.pendingDraw;
    const before = st.zones[`${pid}.hand`].cards.length;
    apply(p, st, { type: 'draw', actor: pid });
    if (n) {
      assert.equal(st.zones[`${pid}.hand`].cards.length, before + n, 'took the stacked cards');
      assert.notEqual(activePlayer(st).id, pid, 'and missed the turn');
      assert.equal(st.hand.pendingDraw, 0);
    }
    return;
  }
  assert.ok(lm.canPass);
  apply(p, st, { type: 'endTurn', actor: pid });
}

test('shedding (Switchback): legal plays, effects, round scoring, game end', () => {
  const p = normalizeProject(switchbackProject());
  const total = p.cards.reduce((n, c) => n + c.count, 0);
  for (let seed = 1; seed <= 12; seed++) {
    const n = 2 + (seed % 5);
    const st = createGame(p, { players: players4.concat(players4).slice(0, n), seed });
    const r = rng(seed * 7);
    // starting card is never an action or wild
    const fx0 = cardEffects(p, st, shedTop(p, st));
    assert.ok(!(fx0.wild || fx0.skip || fx0.reverse || fx0.draw));
    let safety = 0;
    let lastScores = st.players.map((x) => x.counters.score);
    let rounds = 0;
    while (st.status === 'playing' && safety++ < 20000) {
      const handNo = st.hand.number;
      playShedTurn(p, st, r);
      // cards are conserved
      assert.equal(Object.values(st.zones).reduce((a, z) => a + z.cards.length, 0), total);
      if (st.hand.number !== handNo || st.status === 'ended') {
        rounds++;
        // exactly one player (the one who went out) gained points: those left in other hands
        const now = st.players.map((x) => x.counters.score);
        const gained = now.map((v, i) => v - lastScores[i]).filter((d) => d !== 0);
        assert.ok(gained.length <= 1, 'only the round winner scores');
        lastScores = now;
      }
    }
    assert.equal(st.status, 'ended', `seed ${seed} finished (${rounds} rounds)`);
    assert.equal(st.result.winners.length, 1);
    assert.ok(st.players.find((x) => x.id === st.result.winners[0]).counters.score >= 150);
  }
});

test('shedding: draw rules - only the drawn card or pass after drawing', () => {
  const p = normalizeProject(switchbackProject());
  const st = createGame(p, { players: players4, seed: 4 });
  const pid = activePlayer(st).id;
  assert.match(checkAction(p, st, { type: 'endTurn', actor: pid }), /play a card or draw/);
  const handBefore = st.zones[`${pid}.hand`].cards.length;
  apply(p, st, { type: 'draw', actor: pid });
  if (activePlayer(st).id === pid) {
    // drawn card is playable: only it is legal, pass allowed, second draw not
    const lm = legalMoves(p, st, pid);
    assert.deepEqual(lm.legal, [st.hand.drawn]);
    assert.ok(lm.canPass && !lm.canDraw);
    assert.match(checkAction(p, st, { type: 'draw', actor: pid }), /already drawn/);
    apply(p, st, { type: 'endTurn', actor: pid });
  }
  assert.notEqual(activePlayer(st).id, pid);
  assert.equal(st.zones[`${pid}.hand`].cards.length, handBefore + 1);
  const other = st.players.find((x) => x.id !== activePlayer(st).id).id;
  assert.match(checkAction(p, st, { type: 'draw', actor: other }), /turn/);
});

test('pauses: after each trick and each hand, until "continue"', () => {
  const p = normalizeProject(whistProject());
  const st = createGame(p, { players: players4, seed: 5, options: { pauseTricks: true, pauseHands: true } });
  for (let i = 0; i < 4; i++) {
    const lm = legalMoves(p, st, activePlayer(st).id);
    apply(p, st, { type: 'move', card: lm.legal[0], to: 'trick', actor: lm.pid });
  }
  assert.equal(st.pending?.type, 'trick');
  assert.equal(st.zones.trick.cards.length, 4, 'trick stays on the table while paused');
  const pid = activePlayer(st).id;
  assert.equal(legalMoves(p, st, pid).legal.length, 0);
  assert.match(checkAction(p, st, { type: 'move', card: st.zones[`${pid}.hand`].cards[0], to: 'trick', actor: pid }), /paused/);
  apply(p, st, { type: 'continue', actor: 'designer' });
  assert.equal(st.pending, null);
  assert.equal(st.zones.trick.cards.length, 0);
  assert.equal(st.hand.tricksPlayed, 1);
  // play out the hand: it should pause after the 13th trick, before re-dealing
  let guard = 0;
  while (st.hand.number === 1 && guard++ < 200) {
    if (st.pending?.type === 'hand') break;
    if (st.pending) { apply(p, st, { type: 'continue', actor: 'designer' }); continue; }
    const lm = legalMoves(p, st, activePlayer(st).id);
    apply(p, st, { type: 'move', card: lm.legal[0], to: 'trick', actor: lm.pid });
  }
  assert.equal(st.pending?.type, 'hand');
  assert.ok(st.lastHand && st.lastHand.changes.length === 2);
  assert.equal(Object.values(st.lastHand.tricks).reduce((a, b) => a + b, 0), 13);
  apply(p, st, { type: 'continue', actor: 'designer' });
  assert.equal(st.hand.number, 2);
  assert.equal(st.zones['p1.hand'].cards.length, 13);
});

// ------------------------------------------------------------------ stacking + announcements
function setHand(p, st, pid, names) {
  // put all of pid's cards back in the draw pile, then give them the named cards
  for (const u of [...st.zones[`${pid}.hand`].cards]) apply(p, st, { type: 'move', card: u, to: 'deck', actor: 'designer' });
  for (const name of names) {
    const top = shedTop(p, st);
    const u = Object.values(st.cards).find((c) => c.zone !== `${pid}.hand` && c.uid !== top && p.cards.find((d) => d.id === c.defId).name === name).uid;
    apply(p, st, { type: 'move', card: u, to: `${pid}.hand`, actor: 'designer' });
  }
}
const uidOf = (p, st, pid, name) => st.zones[`${pid}.hand`].cards.find((u) => p.cards.find((d) => d.id === st.cards[u].defId).name === name);

test('stacking draw cards (same size only)', () => {
  const p = normalizeProject(switchbackProject());
  const st = createGame(p, { players: players4, seed: 8 });
  const [a, b, c, d] = ['p1', 'p2', 'p3', 'p4'];
  st.turn.active = 0; st.hand.colour = 'Ember'; st.hand.value = '3';
  setHand(p, st, a, ['Ember +2', 'Ember 5', 'Ember 6']);
  setHand(p, st, b, ['Lagoon +2', 'Prism +4', 'Moss 1']);
  setHand(p, st, c, ['Plum 2', 'Plum 3']);
  apply(p, st, { type: 'move', card: uidOf(p, st, a, 'Ember +2'), to: 'discard', actor: a });
  assert.equal(activePlayer(st).id, b);
  assert.equal(st.hand.pendingDraw, 2);
  const lm = legalMoves(p, st, b);
  assert.deepEqual(lm.legal, [uidOf(p, st, b, 'Lagoon +2')], 'only the same-size draw card can be stacked');
  assert.equal(lm.takeCount, 2);
  assert.match(checkAction(p, st, { type: 'endTurn', actor: b }), /Stack a draw card or take/);
  assert.match(checkAction(p, st, { type: 'move', card: uidOf(p, st, b, 'Prism +4'), to: 'discard', actor: b }), /stack another draw-2/);
  apply(p, st, { type: 'move', card: uidOf(p, st, b, 'Lagoon +2'), to: 'discard', actor: b });
  assert.equal(st.hand.pendingDraw, 4);
  assert.equal(activePlayer(st).id, c);
  apply(p, st, { type: 'draw', actor: c });
  assert.equal(st.zones[`${c}.hand`].cards.length, 6, 'took 4');
  assert.equal(activePlayer(st).id, d, 'and missed the turn');

  // "any" mode lets a +4 go on a +2
  p.automation.shedding.stackDraws = 'any';
  const st2 = createGame(p, { players: players4, seed: 8 });
  st2.turn.active = 0; st2.hand.colour = 'Ember'; st2.hand.value = '3';
  setHand(p, st2, a, ['Ember +2', 'Ember 5']);
  setHand(p, st2, b, ['Prism +4', 'Moss 1']);
  apply(p, st2, { type: 'move', card: uidOf(p, st2, a, 'Ember +2'), to: 'discard', actor: a });
  assert.deepEqual(legalMoves(p, st2, b).legal, [uidOf(p, st2, b, 'Prism +4')]);
});

test('announcements: say it in time, get caught, automatic penalty, tracked in scoring', () => {
  const p = normalizeProject(switchbackProject());
  const st = createGame(p, { players: players4, seed: 9 });
  const [a, b, c] = ['p1', 'p2', 'p3'];
  st.turn.active = 0; st.hand.colour = 'Ember'; st.hand.value = '3';
  setHand(p, st, a, ['Ember 5', 'Ember 6']);
  assert.deepEqual(announcementsDue(p, st, a, uidOf(p, st, a, 'Ember 5')), ['lastCard']);
  // 1. said in time (separate announce action, then the play)
  assert.equal(checkAction(p, st, { type: 'announce', id: 'lastCard', actor: b }), 'You can only make an announcement on your own turn.');
  apply(p, st, { type: 'announce', id: 'lastCard', actor: a });
  apply(p, st, { type: 'move', card: uidOf(p, st, a, 'Ember 5'), to: 'discard', actor: a });
  assert.equal(st.catchable, null);
  assert.equal(st.annStats[a].lastCard.made, 1);

  // 2. forgotten and caught: the catcher's "Catches" counter goes up (scoring rule on the penalty event)
  st.turn.active = 0; st.hand.colour = 'Ember'; st.hand.value = '3';
  setHand(p, st, a, ['Ember 7', 'Ember 8']);
  apply(p, st, { type: 'move', card: uidOf(p, st, a, 'Ember 7'), to: 'discard', actor: a });
  assert.equal(st.catchable?.pid, a);
  assert.match(checkAction(p, st, { type: 'catch', actor: a }), /yourself/);
  apply(p, st, { type: 'catch', actor: c });
  assert.equal(st.zones[`${a}.hand`].cards.length, 3, '1 + 2 penalty cards');
  assert.equal(st.annStats[a].lastCard.missed, 1);
  assert.equal(st.annStats[a].lastCard.caught, 1);
  assert.equal(st.annStats[c].lastCard.catches, 1);
  assert.equal(st.players[2].counters.catches, 1);

  // 3. forgotten, nobody catches before the next player acts: the window closes
  st.turn.active = 0; st.hand.colour = 'Ember'; st.hand.value = '3';
  setHand(p, st, a, ['Ember 9', 'Ember 4']);
  apply(p, st, { type: 'move', card: uidOf(p, st, a, 'Ember 9'), to: 'discard', actor: a });
  assert.ok(st.catchable);
  apply(p, st, { type: 'draw', actor: activePlayer(st).id });
  assert.equal(st.catchable, null);
  assert.match(st.log.map((e) => e.text).join('\n'), /Nobody caught North in time/);

  // 4. automatic penalty mode, and a points penalty instead of cards
  p.automation.announcements[0] = { ...p.automation.announcements[0], ifMissed: 'auto', penaltyDraw: 0, penaltyCounter: 'score', penaltyAmount: '-10' };
  st.turn.active = 0; st.hand.colour = 'Ember'; st.hand.value = '3';
  setHand(p, st, a, ['Ember 1', 'Ember 2']);
  apply(p, st, { type: 'move', card: uidOf(p, st, a, 'Ember 1'), to: 'discard', actor: a });
  assert.equal(st.catchable, null);
  assert.equal(st.players[0].counters.score, -10);
  assert.equal(st.annStats[a].lastCard.missed, 3);
  assert.ok(describeAutomation(p).some((l) => l.includes('Announcement "Last card!"')));
});

// ------------------------------------------------------------------ set collection (Weirdwolves)
import { applyVariants, werewolfProject } from '../../static/js/model.js';
import { setsBotTurn, setsBreakdown, zoneTricks } from '../../static/js/engine.js';
import { bestTricks, compileSets, parsePattern } from '../../static/js/sets.js';

test('set collection: patterns and the best split into tricks', () => {
  const p = normalizeProject(werewolfProject());
  const C = compileSets(p, p.automation.sets);
  assert.deepEqual(C.errors, []);
  const score = (names) => bestTricks(C, names.map((n) => p.cards.find((c) => c.name === n).id)).total;
  assert.equal(score(Array(4).fill('Villager')), 4, 'Execution');
  assert.equal(score(Array(3).fill('Villager')), 0, 'three villagers are not a set');
  assert.equal(score(['Seer', 'Witch', 'Werewolf', 'Vampire']), 11, 'Vision: 3 different Night characters');
  assert.equal(score(['Seer', 'Seer', 'Werewolf', 'Witch']), 0, 'a second Seer does not count towards a Vision');
  assert.equal(score(['Seer', 'Sister', 'Hunter', 'Cupid']), 5, 'Day characters do not count for a Seer: only Lovers (3 + 2)');
  assert.equal(score(['Seer', 'Witch', 'Villager', 'Werewolf']), 6, 'a Villager is not a Night character: Magic instead');
  assert.equal(score(['Sister', 'Sister']), 6, 'Sisters');
  assert.equal(score(['Hunter', 'Werewolf']), 4, 'Revenge');
  assert.equal(score(['Defender', 'Sister']), 6, 'a Defender can guard a Sister');
  assert.equal(score(['Defender', 'Hunter']), 4, 'and a Hunter');
  assert.equal(score(['Sister']), 0, 'one Sister alone is not a set');
  assert.equal(score(['Werewolf', 'Villager']), 3, 'Dinner');
  assert.equal(score(['Witch', 'Villager', 'Werewolf']), 6, 'Magic');
  assert.equal(score(['Alpha Wolf', 'Werewolf', 'Werewolf', 'Werewolf']), 12, 'Wolfpack: 3 Werewolves');
  assert.equal(score(['Alpha Wolf', 'Werewolf', 'Werewolf']), 0, 'two Werewolves are not a Wolfpack');
  assert.equal(score(['Defender', 'Villager']), 2, 'Defend = 2 x the guarded card');
  assert.equal(score(['Defender', 'Witch']), 6);
  assert.equal(score(['Vampire', 'Villager', 'Villager', 'Villager']), 8, 'Bloodlust');
  assert.equal(score(['Cupid', 'Vampire', 'Witch']), 8, 'Lovers: the two cards (Cupid is worth 0)');
  assert.equal(score(['Cupid', 'Vampire', 'Vampire']), 0, 'Lovers need two different cards');
  assert.equal(score(['Cannibal', ...Array(5).fill('Villager')]), 14, 'Feast beats a Execution');
  assert.equal(score(['Cannibal', 'Sister', 'Sister', 'Hunter', 'Villager', 'Villager']), 6, 'a Feast needs 5 Villagers: only the Sisters');
  assert.equal(score(['Cannibal', 'Werewolf', 'Villager', 'Villager', 'Villager', 'Villager']), 4, 'a Werewolf is not a Day character: no Feast, a Execution of 4 beats a Dinner');
  // Each card counts once, and the best arrangement wins: Bloodlust + Dinner beats Execution.
  assert.equal(score(['Vampire', 'Werewolf', ...Array(5).fill('Villager')]), 11);
  assert.match(parsePattern('dragon + villager', p.cards).error, /No card is called "dragon"/);
  // The other scoring: every card scores, sets add a bonus (Day x3).
  const q = normalizeProject(applyVariants(werewolfProject(), { scoring: 1 }));
  const st = createGame(q, { players: players4.slice(0, 3), seed: 2 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => q.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
  };
  for (const n of ['Werewolf', 'Villager', 'Vampire']) put(n, 'p1.night');
  assert.equal(zoneTricks(q, st, 'p1.night').total, 2 + 0 + 1 + 4, 'Dinner (2 + 0 + bonus 1) and a lone Vampire (4)');
  for (let i = 0; i < 5; i++) put('Villager', 'p2.day');
  put('Cannibal', 'p2.day');
  assert.equal(setsBreakdown(q, st, 'p2').zones[0].points, (4 + 10) * 3, 'Feast in the Day: (4 + bonus 10) x 3');
});

test('set collection: actions, swaps, steals, hand limit and the end of the game', () => {
  const p = normalizeProject(applyVariants(werewolfProject(), { pickup: 1, opening: 1, discards: 2 })); // draw and swap, 4 face-up cards, a discard pile

  p.automation.sets.arrange = 'manual';
  const st = createGame(p, { players: players4.slice(0, 3), seed: 5 });
  const [a, b] = ['p1', 'p2'];
  assert.equal(st.zones['p1.hand'].cards.length, 3);
  assert.equal(st.zones.dayrow.cards.length, 4);
  const card = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone !== `${a}.day` && c.zone !== `${b}.day` && c.zone !== zone).uid;
    const from = st.zones[st.cards[u].zone].cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  // B has a loose Werewolf in their Day tricks; A completes the Revenge with a Villager and takes it.
  const wolf = card('Werewolf', `${b}.day`);
  const vil = card('Villager', `${a}.hand`);
  assert.equal(zoneTricks(p, st, `${b}.day`).loose.length, 1);
  assert.ok(legalMoves(p, st, a).options.some((o) => o.kind === 'give' && o.card === vil && o.victim === b));
  apply(p, st, { type: 'move', card: vil, to: `${b}.day`, actor: a });
  assert.equal(st.cards[wolf].zone, `${a}.night`);
  assert.equal(st.cards[vil].zone, `${a}.night`);
  assert.equal(setsBreakdown(p, st, a).hidden, 3);
  assert.equal(st.players[0].counters.score, 0, 'night points stay hidden until the end');
  // A card that completes nothing is just offered (the option says so), and only when gifts are allowed.
  const lone = card('Seer', `${a}.hand`);
  assert.ok(legalMoves(p, st, a).options.some((o) => o.kind === 'give' && o.card === lone && !o.combo && /stays there/.test(o.label)));
  p.automation.sets.giveNeedsTrick = true;
  assert.match(checkAction(p, st, { type: 'move', card: lone, to: `${b}.day`, actor: a }), /does not complete a set/);
  p.automation.sets.giveNeedsTrick = false;
  // Swap with a face-up Day card: it takes the card's place.
  const market = st.zones.dayrow.cards[1];
  apply(p, st, { type: 'swap', card: lone, with: market, actor: a });
  assert.equal(st.zones.dayrow.cards[1], lone);
  assert.equal(st.cards[market].zone, `${a}.hand`);
  assert.equal(activePlayer(st).id, b, 'two actions used: the turn passes');
  // Day tricks score double and count straight away; finished tricks are safe.
  const w2 = card('Werewolf', `${b}.hand`);
  const v2 = card('Villager', `${b}.hand`);
  apply(p, st, { type: 'move', card: w2, to: 'day', actor: b });
  apply(p, st, { type: 'move', card: v2, to: 'day', actor: b });
  assert.equal(st.players[1].counters.score, 6);
  const v3 = card('Villager', 'p3.hand');
  // An unstacked trick can still be used: p3 completes a Revenge with B's Werewolf.
  assert.ok(legalMoves(p, st, 'p3').options.some((o) => o.kind === 'give' && o.card === v3 && o.victim === b), 'unstacked cards can be taken');
  // Hand limit: discard down to 6 before the turn passes.
  for (let i = 0; i < 6; i++) card('Villager', 'p3.hand');
  apply(p, st, { type: 'draw', actor: 'p3' });
  apply(p, st, { type: 'draw', actor: 'p3' });
  assert.equal(activePlayer(st).id, 'p3');
  assert.ok(legalMoves(p, st, 'p3').discarding);
  assert.match(checkAction(p, st, { type: 'draw', actor: 'p3' }), /Discard/);
  while (legalMoves(p, st, 'p3').discarding) apply(p, st, { type: 'move', card: st.zones['p3.hand'].cards[0], to: 'discard', actor: 'p3' });
  assert.equal(st.zones['p3.hand'].cards.length, 6);
  assert.equal(activePlayer(st).id, a);
});

test('set collection: whole bot games keep every card and end with equal turns', () => {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.endWhenEmpty = 'round'; // finish the round
  for (const n of [3, 4]) {
    for (let seed = 1; seed <= 6; seed++) {
      const st = createGame(p, { players: players4.slice(0, n), seed });
      const turns = Object.fromEntries(st.players.map((x) => [x.id, 0]));
      let guard = 0;
      while (st.status === 'playing' && guard++ < 2000) {
        const pid = activePlayer(st).id;
        const turn = st.turn.number;
        for (const a of setsBotTurn(p, st, pid)) {
          assert.equal(checkAction(p, st, { ...a, actor: pid }), null, JSON.stringify(a));
          apply(p, st, { ...a, actor: pid });
          if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
        }
        if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) continue;
        turns[pid]++;
      }
      assert.equal(st.status, 'ended');
      assert.equal(Object.values(st.zones).reduce((s, z) => s + z.cards.length, 0), n === 3 ? 106 - 10 : 106, '3 players leave 10 cards out');
      assert.equal(st.zones.nightpile.cards.length, 0);
      assert.equal(new Set(Object.values(turns)).size, 1, `equal turns: ${JSON.stringify(turns)}`);
      for (const x of st.players) assert.equal(x.counters.score, setsBreakdown(p, st, x.id).total);
      assert.ok(st.result.winners.length >= 1);
    }
  }
});

test('set collection: stacking protects a trick and fixes how it scores', () => {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.arrange = 'manual';
  const st = createGame(p, { players: players4.slice(0, 3), seed: 9 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && !c.zone.includes('.day') && c.zone !== zone && !c.zone.includes('.hand')).uid;
    const from = st.zones[st.cards[u].zone].cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  // p1 plays a Werewolf and then a Villager with "stack": the Revenge is stacked and safe.
  const w = put('Werewolf', 'p1.hand');
  const v = put('Villager', 'p1.hand');
  apply(p, st, { type: 'move', card: w, to: 'day', actor: 'p1' });
  const lm = legalMoves(p, st, 'p1');
  assert.ok(lm.options.some((o) => o.kind === 'play' && o.card === v && o.stack && o.gain === 6));
  apply(p, st, { type: 'move', card: v, to: 'day', stack: true, actor: 'p1' });
  assert.deepEqual(st.stacks['p1.day'], [[v, w]]);
  assert.equal(st.players[0].counters.score, 6);
  // A Villager from p2 no longer completes anything with p1's cards: it could only be given.
  const v2 = put('Villager', 'p2.hand');
  assert.ok(!legalMoves(p, st, 'p2').options.some((o) => o.kind === 'give' && o.card === v2 && o.victim === 'p1' && o.combo));
  p.automation.sets.giveNeedsTrick = true;
  assert.match(checkAction(p, st, { type: 'move', card: v2, to: 'p1.day', actor: 'p2' }), /stacked sets are safe/);
  p.automation.sets.giveNeedsTrick = false;
  // Stacking is free and checked: p2 lays a Defender and a Witch unstacked...
  const d = put('Defender', 'p2.day');
  const wi = put('Witch', 'p2.day');
  const lm2 = legalMoves(p, st, 'p2');
  const opt = lm2.options.find((o) => o.kind === 'stack');
  assert.ok(opt, 'a stack option for the unstacked Guard');
  assert.match(checkAction(p, st, { type: 'stack', cards: [d], actor: 'p2' }), /is not a set/);
  const before = st.hand.actionsUsed;
  apply(p, st, { ...opt.action, actor: 'p2' });
  assert.equal(st.hand.actionsUsed, before, 'stacking does not use an action');
  assert.equal(st.players[1].counters.score, 12, 'Guard with a Witch: Defender worth 3, (3 + 3) x 2');
  assert.match(checkAction(p, st, { type: 'stack', cards: [d, wi], actor: 'p2' }), /already in a stack/);
  // A stacked Guard keeps its Defender even if a better arrangement would use it elsewhere.
  put('Cupid', 'p2.day');
  put('Vampire', 'p2.day');
  assert.equal(zoneTricks(p, st, 'p2.day').total, 6, 'the Cupid has only the Vampire: no Lovers');
});

test('set collection: Day tricks group themselves; steals can use several cards', () => {
  const p = normalizeProject(werewolfProject());
  assert.equal(p.automation.sets.arrange, 'auto');
  const st = createGame(p, { players: players4.slice(0, 3), seed: 21 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  // A Dinner, then a Seer, a Witch and a Vampire: they regroup into a Vision, leaving only the Villager alone.
  put('Werewolf', 'p2.day'); put('Villager', 'p2.day');
  assert.deepEqual(zoneTricks(p, st, 'p2.day').tricks.map((t) => t.label), ['Dinner']);
  put('Seer', 'p2.day'); put('Witch', 'p2.day'); put('Vampire', 'p2.day');
  let t = zoneTricks(p, st, 'p2.day');
  assert.deepEqual(t.tricks.map((x) => x.label), ['Vision']);
  assert.deepEqual(t.lone.map((u) => st.cards[u].defId), ['villager']);
  // Fewest lone cards, and the least valuable left alone: Werewolf + 2 Villagers -> Revenge, lone Villager.
  put('Werewolf', 'p3.day'); put('Villager', 'p3.day'); put('Villager', 'p3.day');
  t = zoneTricks(p, st, 'p3.day');
  assert.equal(t.lone.length, 1);
  assert.equal(st.cards[t.lone[0]].defId, 'villager');
  // p1 holds two Villagers; p3 now has a Vampire and the lone Villager: two cards complete a Bloodlust.
  const vamp = put('Vampire', 'p3.day');
  t = zoneTricks(p, st, 'p3.day');
  assert.equal(t.lone.length, 2, 'Vampire + lone Villager');
  const a = put('Villager', 'p1.hand');
  const b = put('Villager', 'p1.hand');
  const lm = legalMoves(p, st, 'p1');
  const steal = lm.options.find((o) => o.kind === 'steal' && o.victim === 'p3');
  assert.ok(steal, 'a two-card steal is offered');
  assert.deepEqual(steal.cards.map((u) => st.cards[u].defId), ['villager', 'villager']);
  assert.ok(a && b);
  apply(p, st, { ...steal.action, actor: 'p1' });
  assert.equal(st.cards[vamp].zone, 'p1.night');
  assert.equal(st.zones['p1.night'].cards.length, 4, 'Vampire + 3 Villagers taken');
  assert.equal(activePlayer(st).id, 'p2', 'two cards = two actions: the turn passed');
  assert.match(checkAction(p, st, { type: 'steal', cards: [put('Seer', 'p2.hand')], to: 'p3.day', actor: 'p2' }), /do not complete a set/);
  // A steal must use at least one of the other player's cards: a Hunter and a Werewolf of your own are not a steal.
  put('Werewolf', 'p3.day');
  const own = [put('Hunter', 'p2.hand'), put('Werewolf', 'p2.hand')];
  assert.match(checkAction(p, st, { type: 'steal', cards: own, to: 'p3.day', actor: 'p2' }), /do not complete a set/);
  assert.ok(!legalMoves(p, st, 'p2').options.some((o) => o.kind === 'steal' && o.cards.length === 2 && o.cards.every((u) => own.includes(u))));
});

test('Weirdwolves: named sets, and "sets" (not "tricks") in what players read', () => {
  const p = normalizeProject(werewolfProject());
  assert.equal(p.name, 'Werewolves: Spirits');
  const labels = p.automation.sets.combos.map((c) => c.label);
  // (A second Dinner and Magic: with the Wolfhound standing in for the Villager;
  // an Executed set: 4 Villagers and the Tanner.)
  // (Influence twice: with Villagers or Werewolves; Robbery only ever made by the Robber.)
  assert.deepEqual(labels.slice().sort(), ['Bloodlust', 'Defend', 'Dinner', 'Dinner', 'Executed', 'Execution', 'Feast', 'Influence', 'Influence', 'Lovers', 'Magic', 'Magic', 'Revenge', 'Robbery', 'Sisters', 'Vision', 'Wolfpack']);
  assert.equal(p.automation.sets.combos.find((c) => c.label === 'Feast').id, 'banquet', 'the Cannibal\'s set (ids stay as they were)');
  assert.equal(p.automation.sets.combos.find((c) => c.label === 'Revenge').pattern, 'hunter + werewolf/wolfhound');
  const text = [describeAutomation(p).join(' '), Object.values(p.rules).join(' '), p.zones.map((z) => z.name).join(' '), p.cards.map((c) => c.rules).join(' ')].join(' ');
  assert.doesNotMatch(text, /\btricks?\b/i);
  // The old set names are gone (the Cannibal's set is now the Feast; the Vampire's is Bloodlust).
  const all = JSON.stringify([p.rules, p.cards.map((c) => c.rules), p.automation.sets.powers.list, p.variants]);
  assert.doesNotMatch(all, /\b(Mob|Pack|Hunt|Potions|Banquet)\b|Feast: a Vampire|Vampire \+ 3 Villagers\) \+4; Feast/);
  const st = createGame(p, { players: players4.slice(0, 3), seed: 4 });
  const lm = legalMoves(p, st, activePlayer(st).id);
  assert.doesNotMatch([lm.summary, ...lm.options.map((o) => o.label)].join(' '), /\btricks?\b/i);
});

test('set collection rule options: sets that lock, a per-turn zone limit, sets that move, the village vote', () => {
  const p = normalizeProject(werewolfProject());
  const S = p.automation.sets;
  S.arrange = 'lock';
  S.zoneLimits = { day: 1 };
  S.combos.find((c) => c.id === 'lovers').moveTo = 'night';
  S.vote = 'night';
  const st = createGame(p, { players: players4.slice(0, 3), seed: 5 });
  // Any card of that kind not yet in someone's sets (the deck, the middle or a hand).
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && !/\.(day|night)$/.test(c.zone) && c.zone !== zone).uid;
    const from = st.zones[st.cards[u].zone].cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  const turnOf = (pid) => { while (activePlayer(st).id !== pid) apply(p, st, { type: 'endTurn', actor: activePlayer(st).id }); };
  turnOf('p1');
  // One card a turn to the Day sets.
  const w = put('Werewolf', 'p1.hand');
  const v = put('Villager', 'p1.hand');
  apply(p, st, { type: 'move', card: w, to: 'day', actor: 'p1' });
  assert.ok(!legalMoves(p, st, 'p1').options.some((o) => o.kind === 'play' && o.to === 'p1.day'), 'no second Day play');
  assert.match(checkAction(p, st, { type: 'move', card: v, to: 'day', actor: 'p1' }), /only 1 card a turn/);
  apply(p, st, { type: 'move', card: v, to: 'night', actor: 'p1' });
  // Next turn the Villager completes a Dinner, which locks.
  turnOf('p1');
  const v2 = put('Villager', 'p1.hand');
  apply(p, st, { type: 'move', card: v2, to: 'day', actor: 'p1' });
  assert.deepEqual(st.stacks['p1.day'].map((g) => g.length), [2]);
  // A locked set is not regrouped: a Seer, Witch and Hunter added later cannot take the Werewolf into a Vision.
  for (const n of ['Seer', 'Witch', 'Hunter']) put(n, 'p1.day');
  const t = zoneTricks(p, st, 'p1.day');
  assert.ok(t.tricks.some((x) => x.label === 'Dinner' && x.stacked));
  assert.equal(t.lone.length, 3);
  // Lovers "go to sleep": made in the Day, they move to the Night sets.
  apply(p, st, { type: 'endTurn', actor: 'p1' });
  const cupid = put('Cupid', 'p2.hand');
  put('Sister', 'p2.day'); put('Hunter', 'p2.day');
  apply(p, st, { type: 'move', card: cupid, to: 'day', actor: 'p2' });
  assert.equal(st.cards[cupid].zone, 'p2.night');
  assert.equal(st.zones['p2.day'].cards.length, 0);
  assert.ok(st.log.some((e) => e.type === 'nightfall' && /Lovers/.test(e.text)));
  // The village vote at the end of the round: p1 leads the Day, so their Dinner moves to their Night.
  apply(p, st, { type: 'endTurn', actor: 'p2' });
  apply(p, st, { type: 'endTurn', actor: 'p3' });
  assert.equal(activePlayer(st).id, 'p1');
  assert.equal(st.cards[w].zone, 'p1.night');
  assert.ok(st.log.some((e) => e.type === 'nightfall' && e.data?.vote));
});

test('set collection: a set limit moves a set of the player\'s choice to the Night at the end of their turn', () => {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.setLimits = { day: 3 };
  const st = createGame(p, { players: players4.slice(0, 3), seed: 8 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  put('Sister', 'p1.day'); put('Sister', 'p1.day');
  put('Hunter', 'p1.day'); put('Werewolf', 'p1.day');
  put('Werewolf', 'p1.day'); put('Villager', 'p1.day');
  const w = put('Werewolf', 'p1.hand');
  const v = put('Villager', 'p1.hand');
  apply(p, st, { type: 'move', card: w, to: 'day', actor: 'p1' });
  apply(p, st, { type: 'move', card: v, to: 'day', actor: 'p1' });
  assert.equal(zoneTricks(p, st, 'p1.day').tricks.length, 4);
  assert.equal(activePlayer(st).id, 'p1', 'the turn waits for a set to move');
  const lm = legalMoves(p, st, 'p1');
  assert.deepEqual(lm.options.map((o) => o.kind), ['retire', 'retire', 'retire', 'retire']);
  assert.match(checkAction(p, st, { type: 'endTurn', actor: 'p1' }), /Move one of your sets/);
  const sisters = lm.options.find((o) => o.combo === 'Sisters');
  apply(p, st, { ...sisters.action, actor: 'p1' });
  assert.equal(zoneTricks(p, st, 'p1.day').tricks.length, 3);
  assert.equal(zoneTricks(p, st, 'p1.night').tricks.find((t) => t.label === 'Sisters').points, 6);
  assert.equal(activePlayer(st).id, 'p2');
});

test('set collection: cards that always score, and Day cards swapped into the Day or taken into the Night', () => {
  const p = normalizeProject(applyVariants(werewolfProject(), { opening: 1 })); // all 4 face up
  const S = p.automation.sets;
  S.cardsScore = true;
  S.swap = true;
  S.swapTo = ['day'];
  S.takeTo = ['night'];
  for (const c of S.combos) c.points = { hunt: '1', guard: '2' }[c.id] || '3';
  S.marketRamp = false;
  const st = createGame(p, { players: players4.slice(0, 3), seed: 4 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  // A lone Werewolf scores its 2; with a Villager it is a Dinner: 2 + 1 + bonus 1.
  put('Werewolf', 'p2.day');
  assert.equal(zoneTricks(p, st, 'p2.day').total, 2);
  put('Villager', 'p2.day');
  assert.equal(zoneTricks(p, st, 'p2.day').total, 4);
  // A Defender is worth the best card in its set, and nothing alone.
  put('Defender', 'p3.night');
  assert.equal(zoneTricks(p, st, 'p3.night').total, 0);
  put('Witch', 'p3.night');
  assert.equal(zoneTricks(p, st, 'p3.night').total, 3 + 3 + 2);
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const market = st.zones.dayrow.cards.slice();
  const mine = put('Seer', 'p1.hand');
  // Swap straight into the Day: one action, the hand card takes its place in the Day cards.
  const lm = legalMoves(p, st, 'p1');
  assert.ok(lm.options.some((o) => o.kind === 'swap' && o.to === 'p1.day'));
  assert.ok(lm.options.some((o) => o.kind === 'take' && o.to === 'p1.night'));
  assert.ok(!lm.options.some((o) => o.kind === 'take' && o.to === 'p1.day'), 'no take into the Day');
  apply(p, st, { type: 'swap', card: mine, with: market[0], to: 'day', actor: 'p1' });
  assert.equal(st.cards[market[0]].zone, 'p1.day');
  assert.equal(st.cards[mine].zone, 'dayrow');
  assert.equal(st.hand.actionsUsed, 1);
  // Take into the Night: no swap, refilled from the Night pile.
  const pile = st.zones.nightpile.cards.length;
  apply(p, st, { type: 'take', with: market[1], to: 'night', actor: 'p1' });
  assert.equal(st.cards[market[1]].zone, 'p1.night');
  assert.equal(st.zones.dayrow.cards.length, 4);
  assert.equal(st.zones.nightpile.cards.length, pile - 1);
  assert.equal(activePlayer(st).id, 'p2', 'two actions used');
  assert.match(checkAction(p, st, { type: 'take', with: st.zones.dayrow.cards[0], to: 'day', actor: 'p2' }), /only into your Night sets/);
});

test('set collection: picking only from the face-up cards (no blind draws, no swaps)', () => {
  const p = normalizeProject(werewolfProject());
  Object.assign(p.automation.sets, { draw: false, swap: false, takeTo: ['hand', 'night'], marketRamp: false });
  const st = createGame(p, { players: players4.slice(0, 3), seed: 6 });
  const pid = activePlayer(st).id;
  const lm = legalMoves(p, st, pid);
  assert.ok(!lm.canDraw && !lm.options.some((o) => o.kind === 'draw' || o.kind === 'swap'));
  assert.equal(lm.options.filter((o) => o.kind === 'take').length, 8, '4 Day cards x (hand, Night)');
  assert.match(checkAction(p, st, { type: 'draw', actor: pid }), /face-up cards instead/);
  const [a, b] = st.zones.dayrow.cards;
  const pile = st.zones.nightpile.cards.length;
  apply(p, st, { type: 'take', with: a, to: 'hand', actor: pid });
  assert.equal(st.cards[a].zone, `${pid}.hand`);
  apply(p, st, { type: 'take', with: b, to: 'night', actor: pid });
  assert.equal(st.cards[b].zone, `${pid}.night`);
  assert.equal(st.zones.dayrow.cards.length, 4);
  assert.equal(st.zones.nightpile.cards.length, pile - 2);
  assert.notEqual(activePlayer(st).id, pid, 'one action each');
});

test('set collection: stack them yourself - rearrange your sets, or play a card straight into one', () => {
  const p = normalizeProject(applyVariants(werewolfProject(), { arrange: 1 }));
  const st = createGame(p, { players: players4.slice(0, 3), seed: 12 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const w = put('Werewolf', 'p1.day');
  const v = put('Villager', 'p1.day');
  const hu = put('Hunter', 'p1.day');
  apply(p, st, { type: 'arrange', zone: 'day', groups: [[w, v]], actor: 'p1' });
  assert.deepEqual(zoneTricks(p, st, 'p1.day').stacks.map((t) => t.label), ['Dinner']);
  // The Hunter takes the Villager's place: a Revenge, and the Villager is left alone. It is free.
  const used = st.hand.actionsUsed;
  apply(p, st, { type: 'arrange', zone: 'p1.day', groups: [[w, hu]], actor: 'p1' });
  assert.equal(st.hand.actionsUsed, used);
  const t = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(t.stacks.map((x) => x.label), ['Revenge']);
  assert.deepEqual(t.lone, [v]);
  assert.match(checkAction(p, st, { type: 'arrange', zone: 'p1.day', groups: [[w, v, hu]], actor: 'p1' }), /is not a set/);
  assert.match(checkAction(p, st, { type: 'arrange', zone: 'p1.day', groups: [[w, hu], [hu, v]], actor: 'p1' }), /only one set/);
  assert.match(checkAction(p, st, { type: 'arrange', zone: 'p2.day', groups: [], actor: 'p1' }), /your own/);
  // A card from the hand played straight into a set: a second Werewolf with the lone Villager.
  const w2 = put('Werewolf', 'p1.hand');
  apply(p, st, { type: 'move', card: w2, to: 'day', groups: [[w, hu], [w2, v]], actor: 'p1' });
  assert.deepEqual(zoneTricks(p, st, 'p1.day').stacks.map((x) => x.label).sort(), ['Dinner', 'Revenge']);
  // An impossible arrangement puts the card back in the hand.
  const s1 = put('Sister', 'p1.hand');
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  assert.throws(() => apply(p, st, { type: 'move', card: s1, to: 'day', groups: [[s1, v]], actor: 'p1' }), /is not a set/);
  assert.equal(st.cards[s1].zone, 'p1.hand');
  // Not when sets lock as they form.
  const q = normalizeProject(werewolfProject());
  q.automation.sets.arrange = 'lock';
  const st2 = createGame(q, { players: players4.slice(0, 3), seed: 1 });
  assert.match(checkAction(q, st2, { type: 'arrange', zone: 'day', groups: [], actor: activePlayer(st2).id }), /not arranged by hand/);
});

test('Weirdwolves: a card put into another player\'s Day takes the set it completes, or stays there as theirs', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4.slice(0, 3), seed: 14 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  // p2 has a lone Vampire and a lone Villager; a Bloodlust needs 2 more Villagers.
  const vamp = put('Vampire', 'p2.day');
  put('Villager', 'p2.day');
  const a = put('Villager', 'p1.hand');
  const b = put('Villager', 'p1.day'); // one of p1's own lone Day cards
  const lm = legalMoves(p, st, 'p1');
  const gift = lm.options.find((o) => o.kind === 'give' && o.card === a && o.victim === 'p2');
  assert.ok(gift && !gift.combo, 'the first Villager completes nothing: a gift');
  apply(p, st, gift.action);
  assert.equal(st.cards[a].zone, 'p2.day', 'it stays there as their lone card');
  // The second (from p1's own Day) completes the Bloodlust: the set goes to p1's Night.
  const take = legalMoves(p, st, 'p1').options.find((o) => o.kind === 'give' && o.card === b && o.victim === 'p2');
  assert.equal(take.combo, 'Bloodlust');
  assert.equal(take.taking.length, 3);
  apply(p, st, take.action);
  assert.equal(st.cards[vamp].zone, 'p1.night');
  assert.equal(st.zones['p1.night'].cards.length, 4);
  // Only lone cards can leave your own Day, and only into another player's Day.
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const w = put('Werewolf', 'p1.day');
  const v = put('Villager', 'p1.day');
  assert.match(checkAction(p, st, { type: 'move', card: w, to: 'p2.day', actor: 'p1' }), /./, 'a card in a set (the Dinner) cannot be moved');
  assert.ok(v);
  const s1 = put('Sister', 'p1.day');
  assert.throws(() => apply(p, st, { type: 'move', card: s1, to: 'night', actor: 'p1' }), /only go into another player/);
});


test('set collection: grouped automatically, but sets arranged by hand stay as they are', () => {
  const p = normalizeProject(werewolfProject());
  assert.equal(p.automation.sets.arrange, 'auto');
  const st = createGame(p, { players: players4.slice(0, 3), seed: 15 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  // A Vampire and 4 Villagers: grouped automatically, a Bloodlust and a lone Villager (the least valuable).
  const vamp = put('Vampire', 'p1.day');
  const vs = [1, 2, 3, 4].map(() => put('Villager', 'p1.day'));
  let t = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(t.tricks.map((x) => x.label), ['Bloodlust']);
  assert.equal(st.cards[t.lone[0]].defId, 'villager');
  // The player would rather leave the Vampire alone (it needs 3 Villagers to take): no set for it.
  apply(p, st, { type: 'arrange', zone: 'p1.day', groups: [], actor: 'p1' });
  t = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(t.tricks.map((x) => x.label), ['Bloodlust'], 'with nothing pinned it is grouped automatically again');
  // Pin the Execution instead: the Vampire stays alone.
  apply(p, st, { type: 'arrange', zone: 'p1.day', groups: [vs], actor: 'p1' });
  t = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(t.tricks.map((x) => x.label), ['Execution']);
  assert.ok(t.tricks[0].pinned);
  assert.deepEqual(t.lone, [vamp]);
  // A new card that would not leave fewer cards alone keeps the arranged Execution.
  put('Sister', 'p1.day');
  t = zoneTricks(p, st, 'p1.day');
  assert.ok(t.tricks.some((x) => x.label === 'Execution' && x.pinned));
  assert.equal(t.lone.length, 2);
});

test('set collection: a set arranged by hand gives way when cards played make a better grouping', () => {
  for (const spirit of [null, 'power']) {
    const base = normalizeProject(werewolfProject());
    const pick = spirit ? base.variants.find((v) => v.id === 'spirits').choices.findIndex((c) => /Power Spirit/.test(c.label)) : 0;
    const p = applyVariants(base, { spirits: pick });
    const st = createGame(p, { players: players4.slice(0, 3), seed: 17 });
    const put = (d, zone) => {
      // From the deck, or (with fewer cards for 3 players) another player's hand.
      const c = Object.values(st.cards).find((x) => x.defId === d && x.zone === 'nightpile')
        || Object.values(st.cards).find((x) => x.defId === d && /^p[23]\.hand$/.test(x.zone));
      const u = c.uid;
      st.zones[c.zone].cards.splice(st.zones[c.zone].cards.indexOf(u), 1);
      st.zones[zone].cards.push(u);
      st.cards[u].zone = zone;
      return u;
    };
    const labels = () => zoneTricks(p, st, 'p1.day').tricks.map((t) => t.label).sort();
    while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
    // Magic made by dropping the Witch onto a Dinner: arranged by hand.
    const potions = ['witch', 'villager', 'werewolf'].map((d) => put(d, 'p1.day'));
    apply(p, st, { type: 'arrange', zone: 'p1.day', groups: [potions], actor: 'p1' });
    assert.ok(zoneTricks(p, st, 'p1.day').tricks[0].pinned);
    // A Seer, then an Alpha Wolf: the Witch and Werewolf go into a Vision (more cards safe, more points).
    apply(p, st, { type: 'move', card: put('seer', 'p1.hand'), to: 'day', actor: 'p1' });
    assert.deepEqual(labels(), ['Magic'], `${spirit}: the Seer alone makes nothing better`);
    apply(p, st, { type: 'move', card: put('alpha-wolf', 'p1.hand'), to: 'day', actor: 'p1' });
    assert.deepEqual(labels(), ['Vision'], `${spirit}: Seer + Alpha Wolf + Witch + Werewolf`);
    assert.deepEqual(zoneTricks(p, st, 'p1.day').lone.map((u) => st.cards[u].defId), ['villager']);
  }
});

test('set collection: sets regroup only on their owner\'s turn; sets arranged by hand stay', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4.slice(0, 3), seed: 16 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  const labels = (zid) => zoneTricks(p, st, zid).tricks.map((t) => t.label).sort();
  const lone = (zid) => zoneTricks(p, st, zid).lone.map((u) => st.cards[u].defId).sort();
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  ['Werewolf', 'Villager', 'Werewolf', 'Villager', 'Werewolf'].forEach((n) => put(n, 'p1.day'));
  apply(p, st, { type: 'move', card: put('Villager', 'p1.hand'), to: 'day', actor: 'p1' });
  assert.deepEqual(labels('p1.day'), ['Dinner', 'Dinner', 'Dinner']);
  // A Vampire alone does not break them up (Bloodlust + 3 lone Werewolves would be worse).
  apply(p, st, { type: 'move', card: put('Vampire', 'p1.hand'), to: 'day', actor: 'p1' });
  assert.deepEqual(labels('p1.day'), ['Dinner', 'Dinner', 'Dinner']);
  assert.equal(activePlayer(st).id, 'p2', 'two actions: the turn has passed');
  // On another player's turn the sets stay as they are: Villagers put in to
  // take the lone Vampire do not pull Villagers out of the Dinners to protect it.
  apply(p, st, { type: 'move', card: put('Villager', 'p2.hand'), to: 'p1.day', actor: 'p2' });
  assert.deepEqual(labels('p1.day'), ['Dinner', 'Dinner', 'Dinner']);
  assert.deepEqual(lone('p1.day'), ['vampire', 'villager']);
  apply(p, st, { type: 'move', card: put('Villager', 'p2.hand'), to: 'p1.day', actor: 'p2' });
  assert.deepEqual(lone('p1.day'), ['vampire', 'villager', 'villager']);
  apply(p, st, { type: 'move', card: put('Villager', 'p3.hand'), to: 'p1.day', actor: 'p3' });
  assert.deepEqual(labels('p1.day'), ['Dinner', 'Dinner', 'Dinner']);
  assert.deepEqual(lone('p1.day'), []);
  assert.deepEqual(zoneTricks(p, st, 'p3.night').tricks.map((t) => t.label), ['Bloodlust'], 'the Bloodlust is taken');
  apply(p, st, { type: 'endTurn', actor: 'p3' });
  // Back on p1's turn: an Alpha Wolf and a Vampire with the Dinners regroup as a Bloodlust and a Wolfpack.
  put('Vampire', 'p1.day');
  apply(p, st, { type: 'move', card: put('Alpha Wolf', 'p1.hand'), to: 'day', actor: 'p1' });
  assert.deepEqual(labels('p1.day'), ['Bloodlust', 'Wolfpack']);
  assert.equal(zoneTricks(p, st, 'p1.day').lone.length, 0);
  // Arranged by hand: three Dinners again, the Vampire and the Alpha Wolf alone. That stays.
  const day = st.zones['p1.day'].cards;
  const of = (d) => day.filter((u) => st.cards[u].defId === d);
  const dinners = [0, 1, 2].map((i) => [of('werewolf')[i], of('villager')[i]]);
  apply(p, st, { type: 'arrange', zone: 'p1.day', groups: dinners, actor: 'p1' });
  assert.deepEqual(labels('p1.day'), ['Dinner', 'Dinner', 'Dinner']);
  assert.deepEqual(lone('p1.day'), ['alpha-wolf', 'vampire']);
});

test('set collection: automatic grouping weighs a bigger set against what its lone cards risk', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4.slice(0, 3), seed: 16 });
  const put = (name, zone) => {
    const u = Object.values(st.cards).find((c) => p.cards.find((d) => d.id === c.defId).name === name && c.zone === 'nightpile').uid;
    const from = st.zones.nightpile.cards;
    from.splice(from.indexOf(u), 1);
    st.zones[zone].cards.push(u);
    st.cards[u].zone = zone;
    return u;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  // 3 Werewolves, 3 Villagers and an Alpha Wolf: a Wolfpack (24 in Day) with three
  // cheap Villagers alone beats three Dinners (18) with the Alpha Wolf alone.
  ['Werewolf', 'Villager', 'Werewolf', 'Villager', 'Werewolf', 'Villager'].forEach((n) => put(n, 'p1.day'));
  apply(p, st, { type: 'move', card: put('Alpha Wolf', 'p1.hand'), to: 'day', actor: 'p1' });
  const r = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(r.tricks.map((t) => t.label), ['Wolfpack']);
  assert.deepEqual(r.lone.map((u) => st.cards[u].defId), ['villager', 'villager', 'villager']);
});

// ------------------------------------------------------------------ player powers (Weirdwolves spirits)
import { cardDef, isVisibleTo, playerPower, setsCompiled } from '../../static/js/engine.js';
import { matchGroup } from '../../static/js/sets.js';

test('sets: ranges ("1 or more", "0-1"), values inside a set and bonuses', () => {
  const p = normalizeProject(werewolfProject());
  const S = p.automation.sets;
  assert.deepEqual(parsePattern('cannibal + 1 or more villagers', p.cards).slots.map((s) => [s.min, s.max]), [[1, 1], [1, 20]]);
  assert.deepEqual(parsePattern('alpha wolf + 0-1 villager', p.cards).slots.map((s) => [s.min, s.max]), [[1, 1], [0, 1]]);
  const C = compileSets(p, S, { power: { combos: { pack: { pattern: 'alpha wolf + 1 or more werewolves + 0-1 villager', values: { villager: 2 } } } } });
  assert.equal(matchGroup(C, ['alpha-wolf', 'werewolf']).points, 8);
  assert.equal(matchGroup(C, ['alpha-wolf', 'werewolf', 'villager']).points, 10, 'the Villager scores as a Werewolf');
  assert.equal(matchGroup(C, ['alpha-wolf', 'werewolf', 'villager', 'villager']), null, 'only one Villager');
  assert.equal(matchGroup(C, ['alpha-wolf', 'villager']), null, 'at least one Werewolf');
  assert.equal(matchGroup(compileSets(p, S), ['alpha-wolf', 'werewolf']), null, 'without the power a Wolfpack needs 3');
  // A bonus after the multiplier: +1 on a doubled Dinner is 7, not 8.
  const day = compileSets(p, S, { power: { bonus: [{ card: 'villager', points: 1, afterMultiplier: true }] }, multiplier: 2 });
  assert.equal(bestTricks(day, ['werewolf', 'villager']).total * 2, 7);
  assert.equal(day.flatOf(['werewolf', 'villager']), 1);
  // Per card: +1 for each Villager in the set.
  const per = compileSets(p, S, { power: { bonus: [{ card: 'villager', points: 1, perCard: true }] } });
  assert.equal(matchGroup(per, ['villager', 'villager', 'villager', 'villager']).points, 8);
  assert.equal(matchGroup(per, ['werewolf', 'villager']).points, 4);
});

test('Weirdwolves spirits: who has which, extra cards, starting cards', () => {
  const base = normalizeProject(werewolfProject());
  const off = createGame(applyVariants(base, {}), { players: players4, seed: 3 });
  assert.equal(off.powers, undefined);
  assert.equal(Object.keys(off.cards).length, 106);
  const ids = base.automation.sets.powers.list.map((x) => x.id);
  const pick = base.variants.find((v) => v.id === 'spirits').choices.findIndex((c) => /Trust Spirit/.test(c.label));
  for (let seed = 1; seed <= 8; seed++) {
    const p = applyVariants(base, { spirits: pick });
    const st = createGame(p, { players: players4, seed });
    assert.equal(st.powers.p1, 'trust', 'your choice');
    assert.equal(new Set(Object.values(st.powers)).size, 4, 'all different');
    assert.ok(Object.values(st.powers).every((id) => ids.includes(id)));
    const extra = Object.keys(st.powers).reduce((a, pid) => a + Object.values(playerPower(p, st, pid).deck || {}).reduce((x, y) => x + y, 0), 0);
    // Starting cards are extra cards, not taken from the deck.
    const starts = Object.keys(st.powers).reduce((a, pid) => a + (playerPower(p, st, pid).start || []).length, 0);
    assert.equal(Object.keys(st.cards).length, 106 + extra + starts);
    assert.equal(st.zones.nightpile.cards.length + st.zones.dayrow.cards.length, 106 + extra - 12, 'the deck keeps all its cards');
    const hand = st.zones['p1.hand'].cards.map((u) => st.cards[u].defId);
    assert.equal(hand.length, 5, 'the Trust Spirit starts with a Cupid and a Sister as well');
    assert.ok(hand.includes('cupid') && hand.includes('sister'));
    for (const o of ['p2', 'p3', 'p4']) assert.equal(st.zones[`${o}.hand`].cards.length, 3 + (playerPower(p, st, o).start || []).length);
  }
});

test('Weirdwolves spirits: each player\'s sets follow their own power, and a thief uses theirs', () => {
  const base = normalizeProject(werewolfProject());
  const p = applyVariants(base, { spirits: 1 });
  const st = createGame(p, { players: players4, seed: 11 });
  st.powers = { p1: 'courage', p2: 'moon', p3: 'trust', p4: 'fortune' };
  // Any card of that kind not yet in someone's sets (the deck, face-up cards or a hand).
  const put = (def, zone) => {
    const c = Object.values(st.cards).find((x) => x.defId === def && !/\.(day|night)$/.test(x.zone) && x.zone !== zone);
    const z = st.zones[c.zone].cards;
    z.splice(z.indexOf(c.uid), 1);
    st.zones[zone].cards.push(c.uid);
    c.zone = zone;
    c.faceUp = !zone.endsWith('.night');
    return c.uid;
  };
  put('hunter', 'p1.day'); put('alpha-wolf', 'p1.day'); put('werewolf', 'p1.night'); put('villager', 'p1.night');
  put('alpha-wolf', 'p2.night'); put('werewolf', 'p2.night'); put('werewolf', 'p2.night'); put('villager', 'p2.night');
  put('werewolf', 'p2.day'); put('villager', 'p2.day');
  put('sister', 'p3.night'); put('sister', 'p3.night'); put('cupid', 'p3.night'); put('werewolf', 'p3.night'); put('villager', 'p3.night');
  put('seer', 'p4.night'); put('defender', 'p4.night'); put('cannibal', 'p4.night'); put('villager', 'p4.night');
  const total = (pid) => setsBreakdown(p, st, pid).total;
  assert.equal(total('p1'), 18 + 4, 'Courage: Hunter + Alpha Wolf is a Revenge (8, Hunter +1, doubled); a Dinner with its Villager +1 (4)');
  assert.equal(total('p2'), 16 + 10, 'Wolf: a Wolfpack with a Villager for one Werewolf (6 + 4 + 4 + 2); Dinner, its Werewolf +2, doubled');
  assert.equal(matchGroup(setsCompiled(p, st, 'p2.night'), ['alpha-wolf', 'werewolf', 'villager', 'villager']), null, 'Wolf: only one Villager in a Wolfpack');
  assert.equal(matchGroup(setsCompiled(p, st, 'p2.night'), ['alpha-wolf', 'werewolf', 'werewolf', 'werewolf']).points, 18, 'Wolf: a full Wolfpack, +2 a Werewolf');
  assert.equal(total('p3'), 8 + 4, 'Trust: Sisters 3+1 each; Lovers with Cupid 0 +1');
  assert.equal(total('p4'), 20, 'Foresight: a Vision with a Defender (wild: worth the Cannibal, 9) and a Cannibal');
  // The same cards make no set, or score normally, without that power.
  assert.equal(matchGroup(setsCompiled(p, st, 'p2.night'), ['hunter', 'alpha-wolf']), null);
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['werewolf', 'villager']).points, 4);
  assert.equal(matchGroup(setsCompiled(p, st, 'p3.night'), ['werewolf', 'villager']).points, 3);
  // Courage: a Hunter can hunt an Alpha Wolf, but not a Vampire.
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['hunter', 'alpha-wolf']).points, 9);
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['hunter', 'vampire']), null);
  assert.equal(matchGroup(setsCompiled(p, st, 'p2.night'), ['hunter', 'alpha-wolf']), null);
  // Courage: a Defender scores as usual (no +1); Hunger: Werewolves can be eaten.
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['defender', 'sister']).points, 6);
  st.powers.p3 = 'hunger';
  assert.equal(matchGroup(setsCompiled(p, st, 'p3.night'), ['vampire', 'werewolf', 'villager']).points, 8);
  assert.equal(matchGroup(setsCompiled(p, st, 'p2.night'), ['vampire', 'werewolf', 'villager']), null);
  st.powers.p3 = 'trust';
  // p3 (Trust) has a lone Alpha Wolf in Day; p1 (Courage) can take it with a Hunter.
  const lone = st.zones['p2.night'].cards.find((u) => st.cards[u].defId === 'alpha-wolf');
  st.zones['p2.night'].cards.splice(st.zones['p2.night'].cards.indexOf(lone), 1);
  st.zones['p3.day'].cards.push(lone);
  Object.assign(st.cards[lone], { zone: 'p3.day', faceUp: true });
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const h = st.zones['p1.hand'].cards.find((u) => st.cards[u].defId === 'hunter') || put('hunter', 'p1.hand');
  const take = legalMoves(p, st, 'p1').options.find((o) => o.kind === 'give' && o.card === h && o.victim === 'p3');
  assert.equal(take.combo, 'Revenge');
  apply(p, st, take.action);
  assert.equal(st.cards[lone].zone, 'p1.night');
});

test('Weirdwolves spirits: the Foresight Spirit sees and can take the top card of the deck', () => {
  const base = normalizeProject(werewolfProject());
  const p = applyVariants(base, { spirits: 1 });
  const st = createGame(p, { players: players4, seed: 4 });
  st.powers = { p1: 'courage', p2: 'fortune', p3: 'trust', p4: 'moon' };
  while (activePlayer(st).id !== 'p2') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const deck = st.zones.nightpile.cards;
  const top = deck[deck.length - 1];
  assert.ok(isVisibleTo(p, st, top, 'p2'));
  assert.ok(!isVisibleTo(p, st, top, 'p1'));
  assert.ok(!legalMoves(p, st, 'p1').options?.some((o) => o.with === top));
  const take = legalMoves(p, st, 'p2').options.find((o) => o.kind === 'take' && o.with === top && o.to === 'p2.hand');
  assert.ok(take && take.reserve);
  const n = deck.length;
  const face = st.zones.dayrow.cards.slice();
  apply(p, st, { ...take.action, actor: 'p2' });
  assert.equal(st.cards[top].zone, 'p2.hand');
  assert.equal(st.zones.nightpile.cards.length, n - 1, 'no refill needed');
  assert.deepEqual(st.zones.dayrow.cards, face, 'the face-up cards stay as they were');
  assert.ok(!st.log.at(-1).publicText.includes(cardDef(p, st, top).name), 'others are not told which card it was');
  // Once a turn (reserve: 'once'): the next top card is seen but cannot be taken this turn.
  p.automation.sets.powers.list.find((x) => x.id === 'fortune').reserve = 'once';
  const next = deck[deck.length - 1];
  assert.ok(isVisibleTo(p, st, next, 'p2'), 'still sees the new top card');
  assert.ok(!legalMoves(p, st, 'p2').options.some((o) => o.with === next), 'but cannot take a second one this turn');
  assert.match(checkAction(p, st, { type: 'take', with: next, to: 'p2.hand', actor: 'p2' }) || '', /face-up/);
});

test('Weirdwolves spirits: the Panic Spirit takes 3 actions but cannot make Vision or Lovers', () => {
  const base = normalizeProject(werewolfProject());
  const p = applyVariants(base, { spirits: 1, discards: 2 }); // hold 6
  // A deal where p1's random spirit gave them no starting cards (a plain hand of 3).
  let st;
  for (let seed = 6; !st || p.automation.sets.powers.list.find((x) => x.id === st.powers.p1)?.start; seed++) st = createGame(p, { players: players4, seed });
  st.powers = { p1: 'panic', p2: 'trust', p3: 'moon', p4: 'hunger' };
  assert.ok(matchGroup(setsCompiled(p, st, 'p1.night'), ['defender', 'sister']), 'Defend is fine');
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['cupid', 'witch', 'sister']), null, 'no Lovers');
  assert.equal(matchGroup(setsCompiled(p, st, 'p1.night'), ['seer', 'witch', 'werewolf', 'vampire']), null, 'no Vision');
  assert.ok(matchGroup(setsCompiled(p, st, 'p2.night'), ['cupid', 'witch', 'sister']), 'others still can');
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  assert.equal(legalMoves(p, st, 'p1').actionsPerTurn, 3);
  for (let i = 0; i < 3; i++) {
    assert.equal(activePlayer(st).id, 'p1', `still p1's turn before action ${i + 1}`);
    const take = legalMoves(p, st, 'p1').options.find((o) => o.kind === 'take' && o.to === 'p1.hand');
    apply(p, st, { ...take.action, actor: 'p1' });
  }
  assert.equal(st.zones['p1.hand'].cards.length, 6, 'three cards picked up');
  assert.notEqual(activePlayer(st).id, 'p1', 'the turn ends after the third action');
  assert.equal(legalMoves(p, st, activePlayer(st).id).actionsPerTurn, 2);
});

test('Weirdwolves spirits: the Power Spirit scores +2 per moon card; its pairs keep cards safe but score nothing', () => {
  const base = normalizeProject(werewolfProject());
  const pick = base.variants.find((v) => v.id === 'spirits').choices.findIndex((c) => /Power Spirit/.test(c.label));
  const p = applyVariants(base, { spirits: pick });
  const st = createGame(p, { players: players4, seed: 4 });
  assert.equal(st.powers.p1, 'power');
  const mine = (z) => st.zones[`p1.${z}`].cards.map((u) => st.cards[u].defId);
  assert.ok(mine('hand').includes('witch'), 'starts with a Witch');
  const C = setsCompiled(p, st, 'p1.night');
  const pts = (ids) => bestTricks(C, ids).total;
  assert.equal(pts(['seer', 'werewolf', 'witch', 'vampire']), 1 + 2 + 3 + 5 + 2 * 4, 'Vision: +2 for each moon card');
  assert.equal(pts(['witch', 'villager', 'werewolf']), 6 + 4, 'Magic');
  assert.equal(pts(['cupid', 'villager', 'sister']), 4, 'Lovers without moon cards: no bonus');
  for (const pair of [['werewolf', 'villager'], ['hunter', 'werewolf'], ['sister', 'sister'], ['defender', 'witch']]) {
    assert.equal(pts(pair), 0, `${pair} scores nothing`);
    const m = matchGroup(C, pair);
    assert.ok(m && m.points === 0, `${pair} is still a set`);
  }
  assert.equal(pts(['werewolf', 'villager', 'witch']), 10, 'a Dinner and a Witch make Magic');
  st.powers.p2 = 'trust';
  assert.equal(bestTricks(setsCompiled(p, st, 'p2.night'), ['werewolf', 'villager']).total, 3, 'other spirits score Dinner as usual');
  // In the Day a Dinner is safe: no lone cards for others to take.
  for (const d of ['werewolf', 'villager']) {
    const c = Object.values(st.cards).find((x) => x.defId === d && x.zone === 'nightpile');
    st.zones.nightpile.cards.splice(st.zones.nightpile.cards.indexOf(c.uid), 1);
    st.zones['p1.day'].cards.push(c.uid);
    Object.assign(c, { zone: 'p1.day', faceUp: true });
  }
  const day = zoneTricks(p, st, 'p1.day');
  assert.deepEqual([day.lone.length, day.tricks.map((t) => t.id), day.total], [0, ['hunt'], 0]);
});

test('Weirdwolves spirits: whole bot games with spirits keep every card and end', () => {
  const base = normalizeProject(werewolfProject());
  for (let seed = 1; seed <= 3; seed++) {
    const p = applyVariants(base, { spirits: 1 });
    const st = createGame(p, { players: players4, seed });
    const n = Object.keys(st.cards).length;
    let guard = 0;
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      for (const a of setsBotTurn(p, st, pid)) {
        assert.equal(checkAction(p, st, { ...a, actor: pid }), null, JSON.stringify(a));
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
    }
    assert.equal(st.status, 'ended');
    assert.equal(Object.values(st.zones).reduce((s, z) => s + z.cards.length, 0), n);
    for (const x of st.players) assert.equal(x.counters.score, setsBreakdown(p, st, x.id).total);
  }
});

// ------------------------------------------------------------------ the spoiler bot
test('Weirdwolves spoiler bot: holds Cupid for a steal, builds Dinners for Alpha + Vampire, banks Sisters early', () => {
  const p = normalizeProject(werewolfProject());
  const scene = (setup) => {
    const st = createGame(p, { players: players4, seed: 3 });
    for (const z of ['p1.hand', 'p2.hand', 'p3.hand', 'p4.hand', 'dayrow']) {
      for (const u of st.zones[z].cards.splice(0)) { st.zones.nightpile.cards.unshift(u); Object.assign(st.cards[u], { zone: 'nightpile', faceUp: false }); }
    }
    const put = (def, zone) => {
      const c = Object.values(st.cards).find((x) => x.defId === def && x.zone === 'nightpile');
      const z = st.zones.nightpile.cards;
      z.splice(z.indexOf(c.uid), 1);
      st.zones[zone].cards.push(c.uid);
      Object.assign(c, { zone, faceUp: !/\.(night|hand)$/.test(zone) });
    };
    setup(put);
    return st;
  };
  const step = (st, a) => (a.type === 'steal' ? `steal:${a.cards.map((u) => st.cards[u].defId).sort().join('+')}:${a.to}` : `${a.type}:${st.cards[a.card || a.with]?.defId}:${a.to || ''}`);
  const filler = (put) => ['villager', 'villager', 'werewolf', 'hunter'].forEach((d) => put(d, 'dayrow'));
  // Another player's lone Alpha Wolf: Cupid (and a Villager) take it as Lovers.
  let st = scene((put) => { filler(put); ['cupid', 'villager', 'seer'].forEach((d) => put(d, 'p1.hand')); put('alpha-wolf', 'p2.day'); });
  let acts = setsBotTurn(p, st, 'p1', 'spoiler').map((a) => step(st, a));
  assert.ok(acts.includes('move:cupid:p2.day') || acts.some((x) => /^steal:cupid\+/.test(x) && x.endsWith(':p2.day')), acts.join(' '));
  // Alpha Wolf and Vampire in hand: play Werewolf + Villager pairs to Day, hold the two.
  st = scene((put) => { filler(put); ['alpha-wolf', 'vampire', 'werewolf', 'villager', 'werewolf', 'villager'].forEach((d) => put(d, 'p1.hand')); });
  acts = setsBotTurn(p, st, 'p1', 'spoiler').map((a) => step(st, a));
  assert.deepEqual(acts.sort(), ['move:villager:p1.day', 'move:werewolf:p1.day']);
  // Three Dinners down: both together make a Wolfpack and a Bloodlust, all safe.
  st = scene((put) => { filler(put); ['werewolf', 'villager', 'werewolf', 'villager', 'werewolf', 'villager'].forEach((d) => put(d, 'p1.day')); ['alpha-wolf', 'vampire', 'seer'].forEach((d) => put(d, 'p1.hand')); });
  for (const a of setsBotTurn(p, st, 'p1', 'spoiler')) apply(p, st, { ...a, actor: 'p1' });
  const r = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(r.tricks.map((t) => t.label).sort(), ['Bloodlust', 'Wolfpack']);
  assert.equal(r.loose.length, 0);
  // A Sister face up early in the game goes straight to Night.
  st = scene((put) => { ['sister', 'villager', 'werewolf', 'seer'].forEach((d) => put(d, 'dayrow')); ['cupid', 'witch', 'hunter'].forEach((d) => put(d, 'p1.hand')); });
  acts = setsBotTurn(p, st, 'p1', 'spoiler').map((a) => step(st, a));
  assert.ok(acts.includes('take:sister:p1.night'), acts.join(' '));
  // A Cupid and two valuable cards: the Cupid goes into a Day set now (it stays
  // safe). With the Cannibal worth 9 the bot may bank it in Lovers at once, at
  // the cost of leaving a lone Villager at most.
  st = scene((put) => { filler(put); ['werewolf', 'villager'].forEach((d) => put(d, 'p1.day')); ['cupid', 'alpha-wolf', 'cannibal'].forEach((d) => put(d, 'p1.hand')); });
  for (const a of setsBotTurn(p, st, 'p1', 'spoiler')) apply(p, st, { ...a, actor: 'p1' });
  const park = zoneTricks(p, st, 'p1.day');
  assert.ok(park.tricks.some((t) => t.cards.some((u) => st.cards[u].defId === 'cupid')), 'Cupid parked in a set');
  assert.ok(park.loose.every((u) => st.cards[u].defId === 'villager') && park.loose.length <= 1, 'at most a Villager left exposed');
  // Too many cards: a Villager or a Vampire goes, never the Cannibal or the Alpha Wolf.
  for (const style of ['spoiler', 'standard']) {
    st = scene((put) => { ['defender', 'villager', 'hunter', 'werewolf'].forEach((d) => put(d, 'dayrow')); ['cannibal', 'alpha-wolf', 'villager', 'vampire', 'witch', 'sister', 'hunter', 'werewolf'].forEach((d) => put(d, 'p1.hand')); });
    for (const a of setsBotTurn(p, st, 'p1', style)) apply(p, st, { ...a, actor: 'p1' });
    const gone = st.zones.discard.cards.map((u) => st.cards[u].defId);
    assert.ok(!gone.includes('cannibal') && !gone.includes('alpha-wolf'), `${style} discarded ${gone}`);
  }
  // The quick bot is unchanged: it does not hold out for the Wolfpack and Bloodlust.
  st = scene((put) => { filler(put); ['alpha-wolf', 'vampire', 'werewolf', 'villager', 'werewolf', 'villager'].forEach((d) => put(d, 'p1.hand')); });
  acts = setsBotTurn(p, st, 'p1').map((a) => step(st, a));
  assert.notDeepEqual(acts.sort(), ['move:villager:p1.day', 'move:werewolf:p1.day']);
});

test('Weirdwolves: when the deck runs out, everyone gets exactly one last full turn', () => {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.endWhenEmpty = 'lastTurn'; // the "Everyone gets one last turn" option
  for (let seed = 1; seed <= 4; seed++) {
    const st = createGame(p, { players: players4, seed });
    let emptiedBy = null;
    const after = {}; // turns each player started after the deck ran out
    let guard = 0;
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      const turn = st.turn.number;
      if (emptiedBy) {
        after[pid] = (after[pid] || 0) + 1;
        assert.ok(legalMoves(p, st, pid).lastTurn, 'marked as the last turn');
      } else assert.ok(!legalMoves(p, st, pid).lastTurn);
      for (const a of setsBotTurn(p, st, pid)) {
        apply(p, st, { ...a, actor: pid });
        if (!emptiedBy && st.hand.lastSeat != null) emptiedBy = pid;
        if (st.status !== 'playing' || activePlayer(st).id !== pid || st.turn.number !== turn) break;
      }
      if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) apply(p, st, { type: 'endTurn', actor: pid });
    }
    assert.equal(st.status, 'ended');
    assert.ok(emptiedBy);
    assert.deepEqual(Object.values(after).sort(), [1, 1, 1, 1], `one turn each after the deck ran out: ${JSON.stringify(after)}`);
    assert.ok(st.log.some((l) => l.type === 'final' && /one last turn/.test(l.text)));
  }
});

test('Weirdwolves: by default the game ends after the turn the deck runs out; a player is warned when their turn may be their last', () => {
  assert.equal(normalizeProject(werewolfProject()).automation.sets.endWhenEmpty, 'now');
  for (const mode of ['now', 'round']) {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.endWhenEmpty = mode;
  let warned = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const st = createGame(p, { players: players4, seed });
    const turns = []; // [pid, risk at the start of the turn, deck already empty]
    let guard = 0;
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      const turn = st.turn.number;
      const lm = legalMoves(p, st, pid);
      turns.push([pid, lm.lastTurnRisk, lm.lastTurn]);
      for (const a of setsBotTurn(p, st, pid)) {
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid || st.turn.number !== turn) break;
      }
      if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) apply(p, st, { type: 'endTurn', actor: pid });
    }
    assert.equal(st.status, 'ended');
    const count = {};
    turns.forEach(([pid]) => { count[pid] = (count[pid] || 0) + 1; });
    if (mode === 'round') assert.equal(new Set(Object.values(count)).size, 1, `equal turns: ${JSON.stringify(count)}`);
    else assert.ok(Math.max(...Object.values(count)) - Math.min(...Object.values(count)) <= 1, 'at most one turn apart');
    // Each player's final turn was either known (deck empty) or warned about;
    // a turn with no warning was never anyone's last.
    for (const pid of Object.keys(count)) {
      const mine = turns.filter((t) => t[0] === pid);
      const [, risk, known] = mine[mine.length - 1];
      assert.ok(known || risk, `${pid}'s last turn came without a warning (${mode}, seed ${seed})`);
      if (!known && risk) warned++;
    }
  }
  assert.ok(warned > 0, `the warning was needed at least once (${mode})`);
  }
});

// ------------------------------------------------------------------ seats: no spirit for some, random moves
import { randomSetsTurn } from '../../static/js/ai.js';

test('spirits seat by seat: a chosen one, a random one, or none', () => {
  const p = normalizeProject(werewolfProject());
  p.automation.sets.powers = { ...p.automation.sets.powers, mode: 'random', fixed: { p1: 'none', p2: 'trust', p4: 'none' } };
  for (let seed = 1; seed <= 6; seed++) {
    const st = createGame(p, { players: players4, seed });
    assert.equal(st.powers.p1, undefined);
    assert.equal(st.powers.p2, 'trust');
    assert.ok(st.powers.p3 && st.powers.p3 !== 'trust', 'p3 gets a random one');
    assert.equal(st.powers.p4, undefined);
    assert.equal(playerPower(p, st, 'p1'), null);
    assert.equal(st.zones['p1.hand'].cards.length, 3, 'no starting cards without a spirit');
  }
});

test('the Random AI plays whole set-collection games with legal moves', () => {
  const p = normalizeProject(werewolfProject());
  for (let seed = 1; seed <= 3; seed++) {
    const st = createGame(p, { players: players4, seed });
    let guard = 0;
    while (st.status === 'playing' && guard++ < 3000) {
      const pid = activePlayer(st).id;
      const turn = st.turn.number;
      for (const a of randomSetsTurn(p, st, pid)) {
        assert.equal(checkAction(p, st, { ...a, actor: pid }), null, JSON.stringify(a));
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
      if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) apply(p, st, { type: 'endTurn', actor: pid });
    }
    assert.equal(st.status, 'ended');
    assert.equal(Object.values(st.zones).reduce((s, z) => s + z.cards.length, 0), 106);
  }
});

test('Werewolves: fewer players leave cards out; starting cards from the deck as an option', () => {
  const p = normalizeProject(werewolfProject());
  const count = (st, d) => Object.values(st.cards).filter((c) => c.defId === d).length;
  const four = createGame(p, { players: players4, seed: 2 });
  const three = createGame(p, { players: players4.slice(0, 3), seed: 2 });
  const two = createGame(p, { players: players4.slice(0, 2), seed: 2 });
  assert.equal(Object.keys(four.cards).length, 106);
  assert.equal(Object.keys(three.cards).length, 96, '10 Day characters out (a Wolfhound, a Tanner and a Sheriff among them)');
  assert.equal(count(three, 'villager'), 34);
  assert.equal(count(three, 'werewolf'), 22);
  assert.equal(count(three, 'cupid'), 2);
  assert.equal(Object.keys(two.cards).length, 85, '21 out (2 Wolfhounds, the Piper, 2 Tanners, a Robber and a Sheriff among them)');
  assert.equal(count(two, 'werewolf'), 19);
  assert.equal(count(two, 'cannibal'), 1);
  assert.match(p.rules.setup, /With 3 players/);
  // The old rule: a spirit's starting cards come out of the deck.
  const q = applyVariants(p, { spirits: 1 });
  q.automation.sets.powers.startExtra = false;
  q.automation.sets.powers.fixed = { p1: 'hunger' };
  const st = createGame(q, { players: players4, seed: 4 });
  assert.equal(Object.keys(st.cards).length, 106);
  assert.ok(['cannibal', 'vampire'].every((d) => st.zones['p1.hand'].cards.some((u) => st.cards[u].defId === d)));
  // minPlayers: a spirit left out of smaller games.
  const r = applyVariants(p, { spirits: 1 });
  assert.equal(r.automation.sets.powers.list.find((x) => x.id === 'fortune').minPlayers, 3);
  for (let seed = 1; seed <= 12; seed++) {
    const g = createGame(r, { players: players4.slice(0, 2), seed });
    assert.ok(!Object.values(g.powers).includes('fortune'), 'no Foresight with 2 players');
  }
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) Object.values(createGame(r, { players: players4.slice(0, 3), seed }).powers).forEach((x) => seen.add(x));
  assert.ok(seen.has('fortune'), 'Foresight still dealt with 3 players');
});

test('a set bot never passes a whole turn while the deck has cards', () => {
  const p = applyVariants(normalizeProject(werewolfProject()), { spirits: 0 });
  const st = createGame(p, { players: players4.slice(0, 2), seed: 9 });
  // Fill both hands to the limit with cards that make nothing much.
  for (const pid of ['p1', 'p2']) {
    const hand = st.zones[`${pid}.hand`];
    while (hand.cards.length < 5) {
      const u = st.zones.nightpile.cards.pop();
      st.cards[u].zone = hand.id; hand.cards.push(u);
    }
  }
  for (let t = 0; t < 6; t++) {
    const pid = activePlayer(st).id;
    const acts = setsBotTurn(p, st, pid);
    assert.ok(acts.length && acts[0].type !== 'endTurn', `turn ${t}: ${JSON.stringify(acts)}`);
    for (const a of acts) { apply(p, st, { ...a, actor: pid }); if (activePlayer(st).id !== pid) break; }
    if (activePlayer(st).id === pid) apply(p, st, { type: 'endTurn', actor: pid });
  }
});

test('bots never give a card away: a card put into another player\'s Day takes a set, or the next action does (passing on a Tanner is fine)', () => {
  const p = normalizeProject(werewolfProject());
  for (const style of ['standard', 'spoiler', 'random']) {
    for (let seed = 1; seed <= 3; seed++) {
      const st = createGame(p, { players: players4, seed });
      let guard = 0;
      while (st.status === 'playing' && guard++ < 3000) {
        const pid = activePlayer(st).id;
        const turn = st.turn.number;
        const acts = style === 'random' ? randomSetsTurn(p, st, pid) : setsBotTurn(p, st, pid, style);
        let pendingGift = null;
        for (const a of acts) {
          const n0 = st.log.length;
          apply(p, st, { ...a, actor: pid });
          const fresh = st.log.slice(n0).map((l) => l.type);
          if (pendingGift) assert.ok(fresh.includes('steal'), `${style}: a gift (${pendingGift}) not followed by taking the set`);
          // (Passing on a Tanner, which costs its holder points, is not a gift.)
          const pass = !!p.automation.sets.penalty?.[st.cards[a.card]?.defId];
          pendingGift = fresh.includes('give') && !pass ? `seed ${seed} turn ${turn}` : null;
          if (style === 'random') assert.ok(!pendingGift, 'the Random AI makes no gifts');
          if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
        }
        assert.equal(pendingGift, null, `${style}: a gift as the last action (${pendingGift})`);
        if (st.status === 'playing' && activePlayer(st).id === pid && st.turn.number === turn) apply(p, st, { type: 'endTurn', actor: pid });
      }
    }
  }
});

import { werewolfProject as wwProject, WEREWOLF_SPIRITS as wwSpirits } from '../../static/js/model.js';
import { setsCompiled as wwCompiled, setsCfg as wwCfg } from '../../static/js/engine.js';
import { compileSets as wwCompile } from '../../static/js/sets.js';

test('a Defender copies the best other card in any set', () => {
  const p = wwProject();
  const C = wwCompiled(p, null, null);
  const pts = (Cx, id, ids) => Cx.pointsOf(Cx.combos.find((c) => c.id === id), ids);
  assert.equal(pts(C, 'guard', ['defender', 'witch']), 6);
  assert.equal(pts(C, 'lovers', ['cupid', 'defender', 'witch']), 6);
  assert.equal(pts(C, 'lovers', ['cupid', 'defender', 'werewolf']), 4);
  assert.equal(pts(C, 'lovers', ['cupid', 'defender', 'vampire']), 10);
  const F = wwCompile(p, wwCfg(p), { power: wwSpirits.find((x) => x.id === 'fortune') });
  assert.equal(pts(F, 'vision', ['seer', 'defender', 'werewolf', 'vampire']), 1 + 5 + 2 + 5);
});

test('Weirdwolves: four cards start face down; one more is turned face up each turn of the first round', () => {
  const p = normalizeProject(applyVariants(werewolfProject(), { opening: 0 })); // the ramp
  const st = createGame(p, { players: players4, seed: 7 });
  const row = () => st.zones.dayrow.cards;
  const up = () => row().filter((u) => st.cards[u].faceUp).length;
  assert.equal(row().length, 4, 'all four slots are dealt');
  assert.equal(up(), 1, 'the first player sees one card');
  const pid = activePlayer(st).id;
  const takes = legalMoves(p, st, pid).options.filter((o) => o.kind === 'take');
  assert.ok(takes.some((o) => o.blind), 'a face-down card can be taken blind');
  // A blind take: the others are not told what it was, and the refill stays face down.
  const hidden = row().find((u) => !st.cards[u].faceUp);
  apply(p, st, { type: 'take', with: hidden, to: 'hand', actor: pid });
  assert.equal(row().length, 4);
  assert.equal(up(), 1, 'a face-down card taken is replaced face down');
  const entry = st.log.at(-1);
  assert.match(entry.publicText || '', /face-down card/);
  assert.notEqual(entry.text, entry.publicText, 'the taker is told what it was');
  // A face-up take is replaced face up.
  apply(p, st, { type: 'take', with: row().find((u) => st.cards[u].faceUp), to: 'night', actor: pid });
  const refill = st.log.findLast((x) => x.type === 'take').data.refill;
  assert.ok(st.cards[refill].faceUp, 'a face-up card taken is replaced face up');
  for (const n of [2, 3, 4, 4]) {
    assert.equal(up(), n);
    assert.equal(row().length, 4);
    apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  }
  assert.equal(up(), 4);
  const all = normalizeProject(applyVariants(werewolfProject(), { opening: 1 }));
  const g = createGame(all, { players: players4, seed: 7 });
  assert.equal(g.zones.dayrow.cards.filter((u) => g.cards[u].faceUp).length, 4, 'the option: all 4 face up from the start');
});

test('Weirdwolves option: discards go on top of a face-up card; taking it uncovers the one under, or takes both', () => {
  for (const mode of ['reveal', 'all']) {
    const p = normalizeProject(applyVariants(werewolfProject(), { opening: 1 })); // all 4 face up
    Object.assign(p.automation.sets, { marketRamp: false, handLimit: 3, marketDiscard: mode });
    const st = createGame(p, { players: players4, seed: 9 });
    const pid = activePlayer(st).id;
    for (let i = 0; i < 2; i++) apply(p, st, { type: 'take', with: st.zones.dayrow.cards[0], to: 'hand', actor: pid });
    assert.ok(st.hand.discarding);
    const lm = legalMoves(p, st, pid);
    assert.equal(lm.options.filter((o) => o.kind === 'discard').length, 5 * 4, 'each hand card onto each face-up card');
    const [x, y] = st.zones[`${pid}.hand`].cards;
    const m = st.zones.dayrow.cards[2];
    assert.throws(() => apply(p, st, { type: 'move', card: x, to: 'discard', actor: pid }), /top of one of the face-up cards/);
    apply(p, st, { type: 'move', card: x, to: 'dayrow', onto: m, actor: pid });
    assert.equal(st.zones.dayrow.cards[2], x, 'it takes the covered card\'s place');
    assert.equal(st.cards[m].zone, 'discard');
    assert.deepEqual(st.hand.piles[x], [m]);
    apply(p, st, { type: 'move', card: y, to: 'dayrow', onto: x, actor: pid });
    assert.deepEqual(st.hand.piles[y], [m, x], 'piles grow');
    assert.notEqual(activePlayer(st).id, pid, 'the turn ends once down to the limit');
    const next = activePlayer(st).id;
    const deck = st.zones.nightpile.cards.length;
    if (mode === 'all') {
      const opts = legalMoves(p, st, next).options.filter((o) => o.kind === 'take' && o.with === y);
      assert.equal(opts.length, 2 * 4, 'the top card and each card under it go to the hand or Night');
    }
    apply(p, st, { type: 'take', with: y, to: 'night', under: { [x]: 'hand' }, actor: next });
    assert.equal(st.cards[y].zone, `${next}.night`);
    if (mode === 'reveal') {
      assert.equal(st.zones.dayrow.cards[2], x, 'the card under it is face up again');
      assert.ok(st.cards[x].faceUp);
      assert.deepEqual(st.hand.piles[x], [m]);
      assert.equal(st.zones.nightpile.cards.length, deck, 'no refill');
    } else {
      assert.equal(st.cards[x].zone, `${next}.hand`, 'as chosen');
      assert.equal(st.cards[m].zone, `${next}.night`, 'by default where the top card goes');
      assert.equal(st.zones.dayrow.cards.length, 4);
      assert.equal(st.zones.nightpile.cards.length, deck - 1, 'the gap is refilled');
      assert.ok(!st.hand.piles[y]);
    }
  }
});

test('Weirdwolves spirits: the Sun Spirit - sun cards +2; a set with a moon card (Vision too) keeps its cards but scores nothing', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 1 });
  st.powers = { p1: 'sun', p2: 'trust', p3: 'moon', p4: 'hunger' };
  const C = setsCompiled(p, st, 'p1.day');
  const vision = matchGroup(C, ['seer', 'witch', 'werewolf', 'vampire']);
  assert.equal(vision?.label, 'Vision', 'still a set, so its cards are safe');
  assert.equal(vision.points, 0);
  assert.equal(matchGroup(C, ['seer', 'villager', 'sister', 'cannibal']), null, 'no Vision of sun cards');
  assert.equal(matchGroup(C, ['villager', 'villager', 'villager', 'villager']).points, 12, 'Execution 4, +2 for each Villager');
  const trust = setsCompiled(p, st, 'p2.day');
  const wh = ['villager', 'villager', 'villager', 'wolfhound'];
  assert.equal(matchGroup(C, wh)?.label, 'Execution', 'the Wolfhound still counts towards a set');
  assert.equal(matchGroup(C, wh).points - matchGroup(trust, wh).points, 6, '+2 for each Villager, nothing for the Wolfhound');
});

test('Weirdwolves spirits: the Hunger Spirit - Feast and Bloodlust need 1 fewer or the usual number', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 1 });
  st.powers = { p1: 'hunger', p2: 'trust', p3: 'moon', p4: 'sun' };
  const C = setsCompiled(p, st, 'p1.day');
  const theirs = setsCompiled(p, st, 'p2.day');
  for (const n of [4, 5]) assert.equal(matchGroup(C, ['cannibal', ...Array(n).fill('werewolf')])?.label, 'Feast', `a Cannibal eats ${n}`);
  for (const n of [2, 3]) assert.equal(matchGroup(C, ['vampire', ...Array(n).fill('villager')])?.label, 'Bloodlust', `a Vampire eats ${n}`);
  assert.equal(matchGroup(C, ['cannibal', 'villager', 'villager', 'villager']), null, 'not 2 fewer');
  assert.equal(matchGroup(theirs, ['vampire', 'villager', 'villager']), null, 'others still need the usual number');
});

test('Weirdwolves spirits: the Shield Spirit - Defenders +2 and no Lovers', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 1 });
  st.powers = { p1: 'guardian', p2: 'trust', p3: 'moon', p4: 'hunger' };
  const mine = setsCompiled(p, st, 'p1.day');
  const theirs = setsCompiled(p, st, 'p3.day');
  assert.equal(matchGroup(mine, ['defender', 'villager']).points - matchGroup(theirs, ['defender', 'villager']).points, 2, 'a Defend scores 2 more');
  assert.equal(matchGroup(mine, ['cupid', 'witch', 'sister']), null, 'no Lovers');
  assert.ok(matchGroup(theirs, ['cupid', 'witch', 'sister']), 'others still can');
});

test('Weirdwolves: a card taken from the middle is replaced in its own slot; the others stay put', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 5 });
  for (const slot of [0, 3, 1, 2]) {
    const pid = activePlayer(st).id;
    const before = st.zones.dayrow.cards.slice();
    const top = st.zones.nightpile.cards.at(-1);
    apply(p, st, { type: 'take', with: before[slot], to: 'hand', actor: pid });
    const after = st.zones.dayrow.cards;
    assert.equal(after[slot], top, `slot ${slot} gets the new card`);
    assert.deepEqual(after.filter((_, i) => i !== slot), before.filter((_, i) => i !== slot), 'the other cards do not move');
  }
});

test('Weirdwolves: a covered card taken with under: later - the cards under it are placed one by one', () => {
  const p = normalizeProject(werewolfProject());
  Object.assign(p.automation.sets, { marketRamp: false, handLimit: 3, marketDiscard: 'all' });
  const st = createGame(p, { players: players4, seed: 9 });
  const pid = activePlayer(st).id;
  for (let i = 0; i < 2; i++) apply(p, st, { type: 'take', with: st.zones.dayrow.cards[0], to: 'hand', actor: pid });
  const [x, y] = st.zones[`${pid}.hand`].cards;
  const m = st.zones.dayrow.cards.find((u) => st.cards[u].faceUp);
  const slot = st.zones.dayrow.cards.indexOf(m);
  apply(p, st, { type: 'move', card: x, to: 'dayrow', onto: m, actor: pid });
  apply(p, st, { type: 'move', card: y, to: 'dayrow', onto: x, actor: pid });
  const next = activePlayer(st).id;
  const deck = st.zones.nightpile.cards.length;
  const top = st.zones.nightpile.cards.at(-1);
  assert.equal(checkAction(p, st, { type: 'take', with: y, to: 'hand', under: 'later', actor: next }), null);
  apply(p, st, { type: 'take', with: y, to: 'hand', under: 'later', actor: next });
  assert.equal(st.cards[y].zone, `${next}.hand`, 'the top card is taken straight away');
  assert.deepEqual(st.hand.placing.cards, [x, m], 'the cards under it wait, top first');
  assert.equal(st.zones.dayrow.cards.length, 3, 'the gap is not refilled yet');
  assert.equal(st.hand.actionsUsed, 0, 'the action counts once they are placed');
  const lm = legalMoves(p, st, next);
  assert.deepEqual(lm.placing, [x, m]);
  assert.deepEqual([...new Set(lm.options.map((o) => o.kind))], ['place'], 'nothing else until they are placed');
  assert.equal(lm.options.length, 2 * 2, 'each into the hand or Night');
  assert.match(checkAction(p, st, { type: 'endTurn', actor: next }), /First put the cards/);
  assert.throws(() => apply(p, st, { type: 'endTurn', actor: next }), /First put the cards/);
  assert.throws(() => apply(p, st, { type: 'placeUnder', card: x, to: 'day', actor: next }), /Hand or Night/);
  apply(p, st, { type: 'placeUnder', card: m, to: 'night', actor: next });
  assert.equal(st.cards[m].zone, `${next}.night`);
  assert.deepEqual(st.hand.placing.cards, [x]);
  apply(p, st, { type: 'placeUnder', card: x, to: 'hand', actor: next });
  assert.equal(st.cards[x].zone, `${next}.hand`);
  assert.equal(st.hand.placing, null);
  assert.equal(st.zones.dayrow.cards.length, 4, 'then the gap is refilled');
  assert.equal(st.zones.dayrow.cards[slot], top, 'the new card is in the slot the pile was in');
  assert.equal(st.zones.nightpile.cards.length, deck - 1);
  assert.equal(st.hand.actionsUsed, 1, 'one action in all');
  assert.ok(!st.hand.piles[y]);
  assert.match(checkAction(p, st, { type: 'placeUnder', card: x, to: 'hand', actor: next }), /no cards from under/);
});

test('Weirdwolves option: bots play whole games discarding onto the face-up cards', () => {
  const discards = {};
  for (const mode of ['reveal', 'all']) for (const seed of [3, 4, 5]) {
    const p = normalizeProject(werewolfProject());
    Object.assign(p.automation.sets, { handLimit: 5, marketDiscard: mode });
    const st = createGame(p, { players: players4, seed });
    const total = Object.keys(st.cards).length;
    let guard = 0;
    while (st.status === 'playing' && guard++ < 400) {
      const pid = activePlayer(st).id;
      for (const a of setsBotTurn(p, st, pid, 'standard')) {
        apply(p, st, { ...a, actor: pid });
        if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
      }
    }
    assert.equal(st.status, 'ended');
    assert.equal(Object.values(st.zones).reduce((n, z) => n + z.cards.length, 0), total, 'no card lost');
    if (seed === 3) discards[mode] = 0;
    discards[mode] += st.log.filter((e) => e.type === 'discard' && e.data?.onto).length;
    const under = Object.values(st.hand.piles || {}).flat();
    assert.ok(under.every((u) => st.cards[u].zone === 'discard'));
  }
  assert.ok(discards.reveal > 0 && discards.all > 0, `discards onto face-up cards: ${JSON.stringify(discards)}`);
});

test('Weirdwolves: the bold bot plays whole games with legal moves', () => {
  const p = normalizeProject(applyVariants(werewolfProject(), { spirits: 1 }));
  Object.assign(p.automation.sets, { handLimit: 5, marketDiscard: 'all' });
  const st = createGame(p, { players: players4, seed: 12 });
  let guard = 0;
  while (st.status === 'playing' && guard++ < 400) {
    const pid = activePlayer(st).id;
    for (const a of setsBotTurn(p, st, pid, pid === 'p1' ? 'bold' : 'spoiler')) {
      apply(p, st, { ...a, actor: pid });
      if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
    }
  }
  assert.equal(st.status, 'ended');
});

// ------------------------------------------------------------------ dropping a card onto another (drag and drop)
import { dropGroups } from '../../static/js/engine.js';

function hungerDay(seed = 17) {
  const base = normalizeProject(werewolfProject());
  const pick = base.variants.find((v) => v.id === 'spirits').choices.findIndex((c) => /Hunger Spirit/.test(c.label));
  const p = applyVariants(base, { spirits: pick });
  const st = createGame(p, { players: ['A', 'B', 'C'].map((name) => ({ name, controller: 'ai-random' })), seed });
  const take = (d) => {
    let c = Object.values(st.cards).find((k) => k.defId === d && k.zone === 'p1.hand') || Object.values(st.cards).find((k) => k.defId === d && !k.zone.startsWith('p1.'));
    if (!c) { // all of them used up (fewer in a 3-player deck): a spare one
      const u = `x${Object.keys(st.cards).length + 1}`;
      c = st.cards[u] = { uid: u, defId: d, zone: 'p1.hand', faceUp: true };
      st.zones['p1.hand'].cards.push(u);
    }
    const z = st.zones[c.zone].cards;
    if (c.zone !== 'p1.hand') { z.splice(z.indexOf(c.uid), 1); st.zones['p1.hand'].cards.push(c.uid); c.zone = 'p1.hand'; }
    return c.uid;
  };
  const toP1 = () => { while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id }); };
  const lay = (defs) => {
    toP1();
    for (const d of defs) apply(p, st, { type: 'move', card: take(d), to: 'day', actor: 'p1' });
    if (activePlayer(st).id === 'p1') apply(p, st, { type: 'endTurn', actor: 'p1' });
  };
  return { p, st, take, toP1, lay };
}
const daySets = (p, st) => {
  const r = zoneTricks(p, st, 'p1.day');
  return { sets: r.tricks.map((t) => t.label).sort(), lone: r.lone.length };
};

test('drag and drop: the Cannibal dropped onto a Dinner eats the two Dinners, not the Revenge and the Bloodlust', () => {
  const { p, st, take, toP1, lay } = hungerDay();
  for (const g of [['hunter', 'werewolf'], ['vampire', 'werewolf'], ['werewolf'], ['werewolf', 'villager'], ['werewolf', 'villager']]) lay(g);
  toP1();
  assert.deepEqual(daySets(p, st), { sets: ['Bloodlust', 'Dinner', 'Dinner', 'Revenge'], lone: 0 });
  const can = take('cannibal');
  const r = zoneTricks(p, st, 'p1.day');
  // Whichever Werewolf it is dropped on, nothing is left alone.
  for (const t of r.tricks) {
    const y = t.cards.find((u) => st.cards[u].defId === 'werewolf');
    const d = dropGroups(p, st, 'p1.day', can, y);
    assert.equal(d.m.label, 'Feast');
    assert.equal(d.o.lone, 0, `dropped on the ${t.label}`);
    assert.deepEqual(d.broken.filter((b) => b !== 'Dinner'), [], `dropped on the ${t.label}: only Dinners are used`);
  }
  const y = r.tricks.find((t) => t.label === 'Dinner').cards.find((u) => st.cards[u].defId === 'werewolf');
  const d = dropGroups(p, st, 'p1.day', can, y);
  assert.deepEqual(d.broken, ['Dinner'], 'the Dinner it was dropped on is used up whole; the other one is broken');
  apply(p, st, { type: 'move', card: can, to: 'day', groups: d.groups, actor: 'p1' });
  assert.deepEqual(daySets(p, st), { sets: ['Bloodlust', 'Feast', 'Revenge'], lone: 0 });
});

test('drag and drop: on any layout, a drop leaves exactly the cards alone that it said it would', () => {
  const pool = ['villager', 'villager', 'werewolf', 'werewolf', 'werewolf', 'hunter', 'witch', 'vampire', 'sister', 'seer'];
  for (let seed = 1; seed <= 30; seed++) {
    const { p, st, take, toP1, lay } = hungerDay(seed);
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 4; i++) lay([pool[Math.floor(rnd() * pool.length)], pool[Math.floor(rnd() * pool.length)]]);
    toP1();
    const x = take(['cannibal', 'werewolf', 'villager', 'alpha-wolf'][seed % 4]);
    for (const y of st.zones['p1.day'].cards) {
      const d = dropGroups(p, st, 'p1.day', x, y);
      if (!d) continue;
      const copy = structuredClone(st);
      apply(p, copy, { type: 'move', card: x, to: 'day', groups: d.groups, actor: 'p1' });
      assert.equal(daySets(p, copy).lone, d.o.lone, `seed ${seed}: the drop does what it said`);
    }
  }
});

// ------------------------------------------------------------------ spirit cards
import { spiritDef } from '../../static/js/engine.js';

test('Weirdwolves spirits: each has its own card art, named as on the cards', () => {
  const p = normalizeProject(werewolfProject());
  const list = p.automation.sets.powers.list;
  assert.deepEqual(list.map((x) => x.name).sort(), ['Courage Spirit', 'Foresight Spirit', 'Hunger Spirit', 'Panic Spirit', 'Power Spirit', 'Shield Spirit', 'Sun Spirit', 'Trust Spirit', 'Wolf Spirit']);
  assert.doesNotMatch(JSON.stringify([list, p.variants]), /Fortune|Moon Spirit/);
  for (const pw of list) {
    const d = spiritDef(p, pw);
    assert.match(d.image, /^img\/weirdwolves\/spirits\/[a-z]+\.webp$/, pw.name);
    assert.match(d.thumb, /-thumb\.webp$/);
    assert.equal(d.imageMode, 'card');
    assert.equal(d.name, pw.name);
    assert.equal(d.color, p.cards.find((c) => c.id === pw.card).color, 'in the colour of its game card');
  }
  // Without art of its own, a spirit is shown as its game card.
  assert.equal(spiritDef(p, { id: 'x', name: 'X', card: 'seer' }).id, 'seer');
  // Trust: every Sister in a set scores +1, played as Sisters worth 4, so a Defender guarding a Sister matches it.
  const st = createGame(p, { players: players4.slice(0, 3), seed: 2 });
  st.powers = { p1: 'trust' };
  const C = setsCompiled(p, st, 'p1.night');
  assert.equal(matchGroup(C, ['sister', 'sister']).points, 8);
  assert.equal(matchGroup(C, ['defender', 'sister']).points, 8);
});

test('Day sets leave out the card worth least to its owner, spirit bonuses included', () => {
  const p = applyVariants(normalizeProject(werewolfProject()), { spirits: 1 });
  const st = createGame(p, { players: players4, seed: 3 });
  st.powers = { p1: 'moon', p2: 'courage', p3: 'trust', p4: 'hunger' };
  const lone = (pid, ids) => bestTricks(setsCompiled(p, st, `${pid}.day`), ids, 'cover').loose;
  // Lovers takes 3 of the 4: the Wolf Spirit's Werewolves are worth 2 + 2, so its Hunter is left out.
  assert.deepEqual(lone('p1', ['werewolf', 'hunter', 'cannibal', 'cupid']), ['hunter']);
  assert.equal(setsCompiled(p, st, 'p1.day').worth('werewolf'), 4);
  assert.equal(setsCompiled(p, st, 'p2.day').worth('hunter'), 3, 'Courage: a Hunter 2 + 1');
  assert.equal(setsCompiled(p, st, 'p3.day').worth('sister'), 4, 'Trust: Sisters worth 4');
  assert.equal(setsCompiled(p, st, 'p4.day').worth('defender'), 0, 'a wild card is worth nothing alone');
});

test('set collection: hand-arranged sets that score nothing give way to a scoring set (Power Spirit Feast)', () => {
  for (const spirit of ['power', null]) {
    const base = normalizeProject(werewolfProject());
    const pick = spirit ? base.variants.find((v) => v.id === 'spirits').choices.findIndex((c) => /Power Spirit/.test(c.label)) : 0;
    const p = applyVariants(base, { spirits: pick });
    const st = createGame(p, { players: players4, seed: 5 });
    if (spirit) st.powers.p1 = spirit;
    const put = (d, zone) => {
      const c = Object.values(st.cards).find((x) => x.defId === d && x.zone === 'nightpile')
        || Object.values(st.cards).find((x) => x.defId === d && /^p[234]\.hand$/.test(x.zone));
      st.zones[c.zone].cards.splice(st.zones[c.zone].cards.indexOf(c.uid), 1);
      st.zones[zone].cards.push(c.uid);
      c.zone = zone;
      c.faceUp = true;
      return c.uid;
    };
    while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
    // Four Dinners, each made by dropping a Werewolf onto a Villager.
    const dinners = [0, 1, 2, 3].map(() => [put('werewolf', 'p1.day'), put('villager', 'p1.day')]);
    apply(p, st, { type: 'arrange', zone: 'p1.day', groups: dinners, actor: 'p1' });
    apply(p, st, { type: 'move', card: put('cannibal', 'p1.hand'), to: 'day', actor: 'p1' });
    apply(p, st, { type: 'move', card: put('villager', 'p1.hand'), to: 'day', actor: 'p1' });
    const t = zoneTricks(p, st, 'p1.day');
    const labels = t.tricks.map((x) => x.label).sort();
    // Power Spirit: the Dinners score nothing. Normally a Feast (13) beats four Dinners (12)
    // by more than the risk to the Werewolves. Either way the Feast is made.
    assert.deepEqual(labels, ['Feast'], `${spirit}`);
    assert.deepEqual(t.lone.map((u) => st.cards[u].defId), ['werewolf', 'werewolf', 'werewolf', 'werewolf']);
  }
});

test('set collection: hand-arranged sets stay when a regroup scores less', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 5 });
  const put = (d, zone) => {
    const c = Object.values(st.cards).find((x) => x.defId === d && x.zone === 'nightpile')
      || Object.values(st.cards).find((x) => x.defId === d && /^p[234]\.hand$/.test(x.zone));
    st.zones[c.zone].cards.splice(st.zones[c.zone].cards.indexOf(c.uid), 1);
    st.zones[zone].cards.push(c.uid);
    c.zone = zone;
    c.faceUp = true;
    return c.uid;
  };
  while (activePlayer(st).id !== 'p1') apply(p, st, { type: 'endTurn', actor: activePlayer(st).id });
  const dinners = [0, 1, 2, 3].map(() => [put('werewolf', 'p1.day'), put('villager', 'p1.day')]);
  apply(p, st, { type: 'arrange', zone: 'p1.day', groups: dinners, actor: 'p1' });
  // Four Villagers would make an Execution (4) by breaking all four Dinners (12): no.
  apply(p, st, { type: 'move', card: put('cannibal', 'p1.hand'), to: 'day', actor: 'p1' });
  const t = zoneTricks(p, st, 'p1.day');
  assert.deepEqual(t.tricks.map((x) => x.label), ['Dinner', 'Dinner', 'Dinner', 'Dinner']);
  assert.ok(t.tricks.every((x) => x.pinned));
});

test('sets: answers kept between calls are the same as working each zone out afresh; a huge zone is quick', () => {
  const p = normalizeProject(werewolfProject());
  const st = createGame(p, { players: players4, seed: 3 });
  const kinds = ['villager', 'villager', 'villager', 'werewolf', 'werewolf', 'seer', 'witch', 'vampire', 'alpha-wolf', 'cupid', 'defender', 'sister', 'sister', 'hunter', 'cannibal', 'wolfhound', 'robber', 'sheriff'];
  let s = 11;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const kept = setsCompiled(p, st, 'p1.day');
  for (let round = 0; round < 40; round++) {
    const cards = Array.from({ length: 4 + Math.floor(rnd() * 14) }, () => kinds[Math.floor(rnd() * kinds.length)]);
    for (const mode of ['points', 'cover']) {
      const a = bestTricks(kept, cards, mode);
      const b = bestTricks({ ...kept, cache: new Map(), sub: { points: new Map(), cover: new Map() } }, cards, mode);
      assert.equal(a.total, b.total, `${mode}: ${cards.join(' ')}`);
      assert.equal(a.loose.length, b.loose.length, `${mode}: ${cards.join(' ')}`);
    }
  }
  // 60 cards (simple test players can pile everything into one zone): worked through in chunks, quickly.
  const big = Array.from({ length: 60 }, (_, i) => kinds[i % kinds.length]);
  const t0 = Date.now();
  const r = bestTricks({ ...kept, cache: new Map(), sub: { points: new Map(), cover: new Map() } }, big);
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
  assert.equal(r.tricks.reduce((n, t) => n + t.defIds.length, 0) + r.loose.length, 60, 'every card is in a set or loose');
  assert.ok(r.total > 100, `scores ${r.total}`);
});
