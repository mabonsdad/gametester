// Online rooms (backend/rooms): a room is created from a share link, people
// join, the host starts, everyone plays through their own view, and bots and
// absent players' turns are played by the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeProject, werewolfProject } from '../../static/js/model.js';
import { FileStore, putJSON } from '../../backend/rooms/store.mjs';
import * as rooms from '../../backend/rooms/rooms.mjs';
import { handle } from '../../backend/rooms/http.mjs';

const TOKEN = 'testsharetoken12345678';

async function setup() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rooms-'));
  const store = new FileStore(dir);
  const project = { ...normalizeProject(werewolfProject()), id: 'p_test' };
  await putJSON(store, 'projects/p_test/project.json', project);
  await putJSON(store, `shares/${TOKEN}.json`, { token: TOKEN, projectId: 'p_test', label: 'Testers', revoked: false });
  let clock = 1_000_000;
  const ctx = { store, now: () => clock };
  return { dir, store, ctx, tick: (ms) => { clock += ms; } };
}

const seats = (...types) => types.map((type) => ({ type, spirit: 'none' }));

// The first sensible move from a view's legal options (or end the turn).
function pickMove(v) {
  const lm = v.legal;
  if (!lm?.options) return { type: 'endTurn' };
  const o = lm.options.find((x) => x.kind === (lm.discarding ? 'discard' : 'play'))
    || lm.options.find((x) => x.kind === 'take')
    || (lm.discarding ? lm.options[0] : null);
  return o ? o.action : { type: 'endTurn' };
}

test('rooms: create, join, start, and each person sees only their own hand', async () => {
  const { ctx } = await setup();
  const made = await rooms.createRoom(ctx, { shareToken: TOKEN, name: 'Robin', seats: seats('human', 'open', 'basic', 'none') });
  assert.match(made.code, /^[A-Z]{2,5}-\d{4}$/);
  assert.equal(made.lobby.seats[1].type, 'open');
  await assert.rejects(rooms.createRoom(ctx, { shareToken: 'nosuchtoken000000000', name: 'X', seats: seats('human', 'basic', 'basic') }), /not valid|not found/i);
  await assert.rejects(rooms.createRoom(ctx, { shareToken: TOKEN, name: 'X', seats: seats('human', 'none', 'none') }), /at least 2/);

  const ana = await rooms.join(ctx, made.code, { name: 'Ana' });
  assert.equal(ana.seat, 1);
  await assert.rejects(rooms.join(ctx, made.code, { name: 'Bo' }), /full/);
  await assert.rejects(rooms.start(ctx, made.code, { secret: ana.secret }), /Only the host/);
  await assert.rejects(rooms.start(ctx, made.code, { secret: made.secret }), /Waiting for Ana/);
  await rooms.setReady(ctx, made.code, { secret: ana.secret, ready: true });
  const first = await rooms.start(ctx, made.code, { secret: made.secret });
  assert.equal(first.status, 'playing');
  assert.ok(first.game, 'the host gets the game rules with the first view');

  const vr = await rooms.view(ctx, made.code, { secret: made.secret });
  const va = await rooms.view(ctx, made.code, { secret: ana.secret });
  assert.equal(vr.state.seed, undefined, 'no seed (it would give away the deck)');
  const handOf = (v, pid) => v.state.zones[`${pid}.hand`].cards.map((u) => v.state.cards[u].defId);
  assert.ok(handOf(vr, 'p1').every(Boolean), 'Robin sees their own hand');
  assert.ok(handOf(vr, 'p2').every((d) => d === null), 'but not Ana\'s');
  assert.ok(handOf(va, 'p2').every(Boolean), 'Ana sees her own hand');
  assert.ok(handOf(va, 'p1').every((d) => d === null), 'but not Robin\'s');
  assert.equal(handOf(vr, 'p2').length, handOf(va, 'p2').length, 'the number of cards still shows');
  const deck = (v) => v.state.zones.nightpile.cards;
  assert.notDeepEqual(deck(vr), deck(va), 'hidden cards get fresh ids in each view');
  // Nobody else's private log lines.
  assert.ok(vr.state.log.filter((e) => e.actor === 'p2').every((e) => e.data === undefined));
  // Unchanged since the version you have: a tiny answer.
  const again = await rooms.view(ctx, made.code, { secret: made.secret, since: vr.version });
  assert.deepEqual(Object.keys(again).sort(), ['unchanged', 'version']);
});

test('rooms: two people and a bot play a whole game through their views', async () => {
  const { ctx, store, tick } = await setup();
  const made = await rooms.createRoom(ctx, { shareToken: TOKEN, name: 'Robin', seats: seats('human', 'open', 'random') });
  const ana = await rooms.join(ctx, made.code, { name: 'Ana' });
  await rooms.setReady(ctx, made.code, { secret: ana.secret });
  await rooms.start(ctx, made.code, { secret: made.secret });
  const secrets = [made.secret, ana.secret];
  let moves = 0;
  for (let guard = 0; guard < 3000; guard++) {
    tick(1000);
    const views = await Promise.all(secrets.map((secret) => rooms.view(ctx, made.code, { secret })));
    if (views[0].status === 'ended') break;
    const me = views.findIndex((v) => v.legal);
    if (me < 0) continue;
    await rooms.act(ctx, made.code, { secret: secrets[me], action: pickMove(views[me]) });
    moves++;
  }
  const end = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.equal(end.status, 'ended');
  assert.ok(moves > 20, `people made ${moves} moves`);
  assert.ok(['basic', 'mean', 'bold'].includes(end.lobby.seats[2].plays), 'the Random AI was a real bot');
  assert.ok(Object.values(end.state.cards).every((c) => c.defId), 'everything is revealed at the end');
  const session = JSON.parse(await readFile(path.join(store.root, 'projects/p_test/sessions', `v_room_${made.code}.json`), 'utf8'));
  assert.equal(session.source.kind, 'room');
  assert.equal(session.state.status, 'ended');
  // Both people's scores go on the share link's high score table, once each
  const scores = JSON.parse(await readFile(path.join(store.root, `rooms/scores/${TOKEN}.json`), 'utf8')).entries;
  assert.deepEqual(scores.map((e) => e.id).sort(), [`v_room_${made.code}:${end.state.players[0].id}`, `v_room_${made.code}:${end.state.players[1].id}`].sort());
  assert.ok(scores.every((e) => e.via === 'room' && e.vs === '1 person, 1 AI'));
});

test('rooms: someone away for two minutes on their turn is played for; two moves at once do not clash', async () => {
  const { ctx, tick } = await setup();
  const made = await rooms.createRoom(ctx, { shareToken: TOKEN, name: 'Robin', seats: seats('open', 'human', 'basic') });
  const ana = await rooms.join(ctx, made.code, { name: 'Ana' });
  assert.equal(ana.seat, 0, 'Ana sits first, so it is her turn first');
  await rooms.setReady(ctx, made.code, { secret: ana.secret });
  await rooms.start(ctx, made.code, { secret: made.secret });
  let va = await rooms.view(ctx, made.code, { secret: ana.secret });
  assert.ok(va.legal, 'Ana to play');
  // Two copies of the same move at the same moment: exactly one is applied.
  const move = pickMove(va);
  const res = await Promise.allSettled([1, 2].map(() => rooms.act(ctx, made.code, { secret: ana.secret, action: move })));
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1, res.map((r) => r.reason?.message).join(' | '));
  // Ana finishes her turn, then goes quiet; after two minutes Robin's polling lets a bot play Ana's next turn.
  va = await rooms.view(ctx, made.code, { secret: ana.secret });
  while (va.legal) { await rooms.act(ctx, made.code, { secret: ana.secret, action: va.legal.actionsLeft ? pickMove(va) : { type: 'endTurn' } }); va = await rooms.view(ctx, made.code, { secret: ana.secret }); }
  let vr = await rooms.view(ctx, made.code, { secret: made.secret });
  while (vr.legal) { await rooms.act(ctx, made.code, { secret: made.secret, action: vr.legal.actionsLeft ? pickMove(vr) : { type: 'endTurn' } }); vr = await rooms.view(ctx, made.code, { secret: made.secret }); }
  const turnBefore = vr.state.turn.number;
  tick(rooms.AWAY_MS + 1000);
  vr = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.ok(vr.state.log.some((e) => /Ana is away/.test(e.text)), 'a Basic AI played Ana\'s turn');
  assert.ok(vr.state.turn.number > turnBefore);
  assert.equal(vr.lobby.seats[0].online, false, 'Ana shows as offline');
});

test('rooms: the HTTP routes', async () => {
  const { ctx } = await setup();
  const call = async (method, p, body, secret) => {
    const r = await handle(ctx, { method, path: `/experiments/gametester${p}`, headers: secret ? { 'x-seat-secret': secret } : {}, body: body ? JSON.stringify(body) : '', query: {} });
    return { status: r.status, body: JSON.parse(r.body) };
  };
  assert.deepEqual((await call('GET', '/api/rooms')).body, { rooms: true }, 'the page checks rooms are on');
  const made = await call('POST', '/api/rooms', { shareToken: TOKEN, name: 'Robin', seats: seats('human', 'basic', 'mean') });
  assert.equal(made.status, 200);
  const lob = await call('GET', `/api/rooms/${made.body.code}/lobby`);
  assert.equal(lob.body.seats[0].name, 'Robin');
  assert.equal((await call('POST', `/api/rooms/${made.body.code}/start`, {}, 'wrong-secret')).status, 403);
  const st = await call('POST', `/api/rooms/${made.body.code}/start`, {}, made.body.secret);
  assert.equal(st.status, 200);
  assert.equal(st.body.status, 'playing');
  assert.equal((await call('GET', '/api/rooms/NOPE-0000/lobby')).status, 404);
});

test('rooms: with botGapMs, bots take their turns one at a time, a gap apart', async () => {
  const { ctx, tick } = await setup();
  ctx.botGapMs = 2500;
  const made = await rooms.createRoom(ctx, { shareToken: TOKEN, name: 'Robin', seats: seats('human', 'basic', 'basic') });
  let v = await rooms.start(ctx, made.code, { secret: made.secret });
  assert.equal(v.state.turn.number, 1, 'Robin plays first');
  // Robin's turn: play moves until it passes to the first bot.
  for (let guard = 0; guard < 20 && v.state.turn.number === 1; guard++) v = await rooms.act(ctx, made.code, { secret: made.secret, action: pickMove(v) });
  assert.equal(v.state.turn.number, 2, 'the bot has not moved straight away');
  v = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.equal(v.state.turn.number, 2, 'nor before the gap');
  tick(2600);
  v = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.equal(v.state.turn.number, 3, 'after the gap: one bot turn');
  tick(1000);
  v = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.equal(v.state.turn.number, 3, 'the next bot waits its own gap');
  tick(2000);
  v = await rooms.view(ctx, made.code, { secret: made.secret });
  assert.equal(v.state.turn.number, 4, 'then it is Robin\'s turn again');
});

test('rooms: cards the host has not earned yet are left out of the deck', async () => {
  const { ctx } = await setup();
  const made = await rooms.createRoom(ctx, { shareToken: TOKEN, name: 'Robin', seats: seats('human', 'basic', 'basic'), leaveOut: ['sister', 'hunter', 'nosuchcard', 7] });
  const first = await rooms.start(ctx, made.code, { secret: made.secret });
  assert.deepEqual(first.game.leftOut, ['sister', 'hunter'], 'only real card ids are kept');
  assert.equal(first.game.cards.find((c) => c.id === 'sister').count, 0);
  const v = await rooms.view(ctx, made.code, { secret: made.secret });
  const all = Object.values(v.state.cards).map((c) => c.defId).filter(Boolean);
  // (The host sees their hand: the four middle cards start face down.)
  assert.ok(all.length >= 3 && !all.some((d) => d === 'sister' || d === 'hunter'), 'none in the cards the host can see');
});
