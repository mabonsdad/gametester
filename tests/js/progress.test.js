// Spirit unlocks (static/js/progress.js): common until two wins, then the
// first four spirits, then the rest once each of those has won.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.location = { hash: '' };
const { openSpirits, recordResult, pendingNews, markNewsShown, lockNote, readProgress } = await import('../../static/js/progress.js');
const { werewolfProject, normalizeProject } = await import('../../static/js/model.js');
const spirits = normalizeProject(werewolfProject()).automation.sets.powers.list;

test('spirit unlocks: common until two wins, then Wolf, Trust, Foresight and Hunger', () => {
  store.clear();
  assert.equal(openSpirits('g', spirits).size, 0);
  assert.deepEqual(recordResult('g', spirits, { won: true, spirit: undefined, gameKey: 'a' }), []);
  assert.deepEqual(recordResult('g', spirits, { won: true, spirit: undefined, gameKey: 'a' }), [], 'the same game counts once');
  assert.equal(readProgress('g').common, 1);
  recordResult('g', spirits, { won: false, spirit: undefined, gameKey: 'b' });
  assert.equal(openSpirits('g', spirits).size, 0, 'a loss does not count');
  assert.deepEqual(recordResult('g', spirits, { won: true, spirit: 'none', gameKey: 'c' }), [0]);
  assert.deepEqual([...openSpirits('g', spirits)].sort(), ['fortune', 'hunger', 'moon', 'trust']);
  assert.match(lockNote('g', spirits, 'panic'), /Wolf, Trust, Foresight and Hunger/);
  markNewsShown('g', 0);
  assert.deepEqual(pendingNews('g', spirits), []);
});

test('spirit unlocks: a win as each of the first four opens Power, Courage and Panic', () => {
  for (const [i, id] of ['moon', 'trust', 'fortune'].entries()) recordResult('g', spirits, { won: true, spirit: id, gameKey: `s${i}` });
  assert.equal(openSpirits('g', spirits).size, 4);
  assert.match(lockNote('g', spirits, 'power'), /Won as: Wolf, Trust, Foresight/);
  assert.deepEqual(recordResult('g', spirits, { won: true, spirit: 'hunger', gameKey: 's3' }), [1]);
  assert.equal(openSpirits('g', spirits).size, spirits.length);
  assert.equal(openSpirits('other game', spirits).size, 0, 'kept per game');
});

test('spirit unlocks: #spirits=all opens every spirit; games without these spirits are open', () => {
  store.clear();
  location.hash = '#s=x&spirits=all';
  assert.equal(openSpirits('g', spirits).size, spirits.length);
  location.hash = '';
  const others = [{ id: 'a' }, { id: 'b' }];
  assert.equal(openSpirits('g', others).size, 2);
  assert.deepEqual(recordResult('g', others, { won: true, gameKey: 'x' }), []);
});
