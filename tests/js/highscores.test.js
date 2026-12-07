// High scores per share link (static/js/highscores.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProject, werewolfProject } from '../../static/js/model.js';
import { activePlayer, apply, createGame, setsBotTurn, setsBreakdown } from '../../static/js/engine.js';
import { MAX_SCORES, gameScores, mergeScores, ordinal, scoreEntries } from '../../static/js/highscores.js';

function playOut(p, st) {
  for (let guard = 0; st.status === 'playing' && guard < 3000; guard++) {
    const pid = activePlayer(st).id;
    for (const a of setsBotTurn(p, st, pid)) {
      apply(p, st, { ...a, actor: pid });
      if (st.status !== 'playing' || activePlayer(st).id !== pid) break;
    }
  }
}

test('high scores: a finished Weirdwolves game gives each person their points and place; bots are not listed', () => {
  const p = normalizeProject(werewolfProject());
  const players = [
    { name: 'Robin', controller: 'human' },
    { name: 'Ana', controller: 'human' },
    { name: 'Bot', controller: 'ai-random' },
  ];
  const st = createGame(p, { players, seed: 3 });
  assert.deepEqual(scoreEntries(p, st, { sid: 'v_x' }), [], 'nothing until the game ends');
  playOut(p, st);
  assert.equal(st.status, 'ended');
  const all = gameScores(p, st);
  for (const x of all) assert.equal(x.score, setsBreakdown(p, st, x.pid).total);
  const best = Math.max(...all.map((x) => x.score));
  for (const x of all) assert.equal(x.place === 1, x.score === best);
  const entries = scoreEntries(p, st, { sid: 'v_x', when: 5 });
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((e) => e.name), ['Robin', 'Ana']);
  assert.equal(entries[0].id, `v_x:${st.players[0].id}`);
  assert.equal(entries[0].vs, '1 person, 1 AI');
  assert.equal(entries[0].of, 3);
  assert.equal(entries[0].when, 5);
  assert.equal(entries[0].via, 'solo');
});

test('high scores: merging keeps each game once, best first, earlier first on a tie, and at most 100', () => {
  const e = (id, score, when) => ({ id, score, when });
  let list = mergeScores([], [e('a:1', 5, 2), e('a:2', 9, 2)]);
  list = mergeScores(list, [e('a:1', 50, 3), e('b:1', 5, 1)]);
  assert.deepEqual(list.map((x) => x.id), ['a:2', 'b:1', 'a:1']);
  const many = Array.from({ length: 150 }, (_, i) => e(`g${i}:1`, i, i));
  assert.equal(mergeScores(list, many).length, MAX_SCORES);
  assert.equal(mergeScores(list, many)[0].score, 149);
});

test('high scores: ordinals', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
});
