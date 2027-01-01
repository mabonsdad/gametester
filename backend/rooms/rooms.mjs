// Online rooms: several people at one game, each on their own device.
//
// The room holds the one true game state and runs the same engine as the
// player view (static/js). People are identified by a seat secret they get
// when they create or join a room; every request that changes something
// carries it. Each person is sent only what their seat may see (seatView).
//
// A room is one JSON object, rooms/<CODE>.json, written with a version check
// (mutate) so simultaneous moves never overwrite each other.
//
// Lifecycle: waiting (seats fill up) -> playing -> ended, or closed.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import {
  activePlayer, apply, checkAction, clone, createGame, duelSeen, duelToDo, duelVoters, isDuel, isSets, isVisibleTo, legalMoves, setsBotTurn, setsCfg,
} from '../../static/js/engine.js';
import { applyVariants, normalizeProject } from '../../static/js/model.js';
import { withoutCards } from '../../static/js/progress.js';
import { randomBot } from '../../static/js/ai.js';
import { finishTurn } from '../../static/js/turns.js';
import { themeOf } from '../../static/js/themes.js';
import { mergeScores, scoreEntries } from '../../static/js/highscores.js';
import { ConflictError, getJSON, putJSON } from './store.mjs';

export class RoomError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const AWAY_MS = 2 * 60 * 1000; // away this long on your turn: a Basic AI plays it for you
export const ONLINE_MS = 45 * 1000; // seen this recently: shown as online
export const WARD_MS = 60 * 1000; // a raid's victim has this long to decide (then it is decided for them)
const SEEN_EVERY_MS = 15 * 1000; // how often a poll records "still here"
const IDLE_CLOSE_MS = 24 * 3600 * 1000; // a room nobody has touched for a day closes
const MAX_SEATS = 6;
// Seat types. 'random' is one of the bots, picked when the game starts.
const BOTS = { basic: 'ai-random', mean: 'ai-spoiler', bold: 'ai-bold' };
const RANDOM_POOL = ['basic', 'mean', 'bold'];
const SEAT_TYPES = ['human', 'open', 'basic', 'mean', 'bold', 'random', 'none'];
const WORDS = ['WOLF', 'MOON', 'FANG', 'OWL', 'FOX', 'OAK', 'ELM', 'HAWK', 'BEAR', 'LARK', 'PINE', 'MIST', 'ROOK', 'CROW', 'LYNX', 'MOTH'];
const CODE_RE = /^[A-Z]{2,5}-\d{4}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

const roomKey = (code) => `rooms/${code}.json`;
const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);
const playing = (s) => s.type !== 'none';

// ------------------------------------------------------------------ loading
async function loadShare(ctx, token) {
  if (!TOKEN_RE.test(token || '')) throw new RoomError('Link not found', 404);
  const r = await getJSON(ctx.store, `shares/${token}.json`);
  if (!r || r.value.revoked) throw new RoomError('This link is not valid (it may have been switched off).', 404);
  return r.value;
}

async function loadProject(ctx, pid) {
  const r = await getJSON(ctx.store, `projects/${pid}/project.json`);
  if (!r) throw new RoomError('Game not found', 404);
  return normalizeProject(r.value);
}

async function loadRoom(ctx, code) {
  if (!CODE_RE.test(code || '')) throw new RoomError('No room with that code', 404);
  const r = await getJSON(ctx.store, roomKey(code));
  if (!r) throw new RoomError('No room with that code', 404);
  return r;
}

// Read, change, write back - again if someone else wrote in between.
// fn(room) returns { write: boolean, result }.
async function mutate(ctx, code, fn) {
  for (let i = 0; i < 8; i++) {
    const { value: room, etag } = await loadRoom(ctx, code);
    const { write, result } = await fn(room);
    if (!write) return result;
    room.version = (room.version || 0) + 1;
    room.updated = ctx.now();
    try {
      await putJSON(ctx.store, roomKey(code), room, { ifMatch: etag });
      return typeof result === 'function' ? result(room) : result;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
  throw new RoomError('The room is busy: please try again', 503);
}

function seatOf(room, secret) {
  const h = secret ? hash(secret) : '';
  const i = room.seats.findIndex((s) => s.secretHash && s.secretHash === h);
  if (i < 0) throw new RoomError('You are not seated in this room', 403);
  return i;
}

function checkSeats(project, seats) {
  if (!Array.isArray(seats) || !seats.length || seats.length > MAX_SEATS) throw new RoomError('Choose the seats');
  const minP = Math.max(2, project.players?.min || 2);
  const maxP = Math.min(MAX_SEATS, project.players?.max || MAX_SEATS);
  const spirits = (isSets(project) && setsCfg(project).powers?.list) || [];
  for (const s of seats) {
    if (!SEAT_TYPES.includes(s.type)) throw new RoomError(`Unknown seat type ${s.type}`);
    if (s.spirit && !['none', 'random'].includes(s.spirit) && !spirits.some((x) => x.id === s.spirit)) throw new RoomError(`Unknown spirit ${s.spirit}`);
  }
  const n = seats.filter(playing).length;
  if (n < minP) throw new RoomError(`This game needs at least ${minP} players.`);
  if (n > maxP) throw new RoomError(`This game takes at most ${maxP} players.`);
}

// ------------------------------------------------------------------ what everyone may see
export function lobbyOf(room, now) {
  return {
    code: room.code,
    status: room.status,
    version: room.version,
    gameName: room.gameName,
    shareToken: room.shareToken, // the code is enough to play this game: it opens its rules and pictures too
    minPlayers: room.minPlayers,
    maxPlayers: room.maxPlayers,
    seats: room.seats.map((s, i) => ({
      seat: i,
      type: s.type,
      plays: room.status === 'ended' ? s.plays : undefined, // which bot a Random AI was, after the game
      name: s.name || null,
      host: !!s.host,
      ready: !!s.ready,
      online: s.type === 'human' && !s.left && now - (s.lastSeen || 0) < ONLINE_MS,
      left: !!s.left,
      spirit: s.spirit || 'none',
    })),
  };
}

// The game as one seat may see it: cards they may not see keep their place
// (so backs and counts still show) but lose their identity, under new random
// ids so nobody can follow them; the seed is removed (it would give away the
// deck order); other players' private log lines are reduced to their public text.
export function seatView(project, st, pid) {
  const v = clone(st);
  delete v.seed;
  delete v.rng;
  if (st.status === 'ended') return v; // everything is revealed at the end
  const alias = new Map();
  for (const u of Object.keys(st.cards)) {
    if (!isVisibleTo(project, st, u, pid)) alias.set(u, `x${randomBytes(5).toString('hex')}`);
  }
  const swap = (x) => {
    if (typeof x === 'string') return alias.get(x) ?? x;
    if (Array.isArray(x)) return x.map(swap);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, swap(y)]));
    return x;
  };
  v.cards = {};
  for (const [u, c] of Object.entries(st.cards)) {
    const a = alias.get(u);
    v.cards[a || u] = a ? { uid: a, defId: null, zone: c.zone, faceUp: false } : clone(c);
  }
  for (const k of ['zones', 'stacks', 'autoSets', 'made', 'spent', 'hand', 'lastTrick', 'lastHand', 'pending', 'catchable', 'announce']) if (k in v) v[k] = swap(v[k]);
  // What the others have decided in secret stays secret (but not that they have).
  if (v.duel) v.duel.plans = Object.fromEntries(Object.entries(v.duel.plans).map(([p, x]) => [p, p === pid ? x : []]));
  // (Others are told the public message only: msg holds the full one, card names and all.)
  v.log = st.log.map((e) => (e.actor === pid ? swap(e) : { ...e, text: e.publicText ?? e.text, msg: e.publicMsg, publicMsg: undefined, data: undefined }));
  return v;
}

function viewFor(room, i, { withGame = false, now = Date.now() } = {}) {
  const seat = room.seats[i];
  const pid = room.pidOf?.[i];
  const out = { code: room.code, version: room.version, status: room.status, seat: i, pid: pid || null, name: seat.name, lobby: lobbyOf(room, now) };
  if (withGame || room.status !== 'waiting') out.shareToken = room.shareToken;
  if (room.seatOf) out.seatOf = room.seatOf;
  if (room.state && pid) {
    const game = room.game;
    out.state = seatView(game, room.state, pid);
    const ward = room.state.hand?.ward;
    // While a raid waits for its victim's answer, only the victim has moves.
    const mine = room.state.status === 'playing' && (ward ? ward.victim === pid : isDuel(game) ? duelToDo(game, room.state, pid) : activePlayer(room.state).id === pid);
    out.legal = mine ? legalMoves(game, room.state, pid) : null;
    if (ward && room.wardSince) out.wardEnds = room.wardSince + WARD_MS;
    if (withGame) out.game = game;
  }
  return out;
}

// ------------------------------------------------------------------ bots and absent players
// Play every turn that is not a present human's: bots, and people who have
// been away for AWAY_MS on their own turn (or have left).
// ctx.botGapMs (set by the live and dev servers): a bot waits that long after
// the last turn ended, and one bot turn is played per request, so the people
// in the room see each bot's turn in turn (their pages poll every 1.5 s).
function runBots(ctx, room) {
  const game = room.game;
  const st = room.state;
  const gap = Number(ctx.botGapMs) || 0;
  for (let guard = 0; guard < 400 && st.status === 'playing'; guard++) {
    // A raid waiting for its victim: a person present has WARD_MS to answer.
    const W = st.hand?.ward;
    if (W) {
      const vp = st.players.find((x) => x.id === W.victim);
      const vs = room.seats[room.seatOf[W.victim]];
      room.wardSince ||= ctx.now();
      if (vp.controller === 'human' && !vs.left && ctx.now() - room.wardSince < WARD_MS) return;
      if (vp.controller === 'human') apply(game, st, { type: 'note', actor: 'system', text: `${vp.name} did not answer in time: the choice was made for them.` });
      const [a] = setsBotTurn(game, st, W.victim);
      apply(game, st, { ...a, actor: W.victim });
      room.wardSince = null;
      continue;
    }
    room.wardSince = null;
    // A duel's result waits for somebody to press Next (or to vote). If everyone
    // who could is away, the game goes on without them.
    if (isDuel(game) && st.pending) {
      if (duelDeciders(st).some((p) => { const s = room.seats[room.seatOf[p.id]]; return !s.left && ctx.now() - (s.lastSeen || 0) <= AWAY_MS; })) return;
      apply(game, st, { type: 'continue', actor: 'system' });
      room.turnStarted = ctx.now();
      continue;
    }
    const p = activePlayer(st);
    const seat = room.seats[room.seatOf[p.id]];
    const human = p.controller === 'human';
    const away = human && (seat.left || ctx.now() - Math.max(seat.lastSeen || 0, room.turnStarted || 0) > AWAY_MS);
    if (human && !away) return;
    if (gap && (guard > 0 || ctx.now() - (room.turnStarted || 0) < gap)) return;
    const turn = st.turn.number;
    if (away) apply(game, st, { type: 'note', actor: 'system', text: `${p.name} is away: a Basic AI plays this turn for them.` });
    // As in the browser (ai.js botStyle); a player who is away gets the full quick bot.
    const style = ({ 'ai-random': 'standard+nobank', 'ai-spoiler': 'spoiler', 'ai-bold': 'bold' })[p.controller] || 'standard';
    const acts = isSets(game) ? setsBotTurn(game, st, p.id, style) : randomBot(game, st, p.id).actions;
    for (const a of acts) {
      try { apply(game, st, { ...a, actor: p.id }); } catch { break; }
      if (st.status !== 'playing' || activePlayer(st).id !== p.id || st.turn.number !== turn) break;
    }
    if (st.hand?.ward) continue; // (answered above, or waited for)
    if (isDuel(game) && st.pending) { room.turnStarted = ctx.now(); continue; } // (everyone has decided: the result is shown)
    if (st.status === 'playing' && activePlayer(st).id === p.id && st.turn.number === turn) finishTurn(game, st, p);
    if (st.turn.number !== turn) room.turnStarted = ctx.now();
    if (st.status === 'playing' && activePlayer(st).id === p.id && st.turn.number === turn) return; // stuck: leave it for the next request
  }
}

// Who may move a duel game on from its result: the people who can vote on a tie, or anyone.
function duelDeciders(st) {
  const res = st.duel.results.at(-1);
  const voters = res.winner ? [] : duelVoters(st, res);
  return voters.length ? voters : st.players.filter((p) => p.controller === 'human');
}

// The game as a session, like the player view's, for review in the test bench.
async function saveSession(ctx, room) {
  if (!room.state) return;
  const names = room.state.players.map((p) => p.name).join(', ');
  const label = (s) => ({ human: 'Person', basic: 'Basic AI', mean: 'Mean AI', bold: 'Bold AI' }[s] || s);
  const session = {
    id: room.sessionId,
    name: `Online room ${room.code}: ${names}`,
    projectId: room.projectId,
    created: room.created,
    source: { kind: 'room', via: room.shareLabel, code: room.code },
    options: {
      seats: room.seats.map((s, i) => `${i + 1}: ${s.type === 'random' ? `Random AI = ${label(s.plays)}` : label(s.type)}${s.name ? ` ${s.name}` : ''}${s.spirit && s.spirit !== 'none' ? ` (${s.spirit})` : ''}`).filter((t) => !/: none/.test(t)).join(', '),
      picks: room.picks,
    },
    telemetry: [],
    state: room.state,
  };
  await putJSON(ctx.store, `projects/${room.projectId}/sessions/${room.sessionId}.json`, session);
  if (room.state.status === 'ended') {
    try { await recordScores(ctx, room); } catch (e) { console.error('high scores not recorded', e); } // never in the way of play
  }
}

// A finished game: each person's score goes on the share link's high score
// table (each game once). Kept under rooms/ (where this service may write);
// the API merges it with the player view's scores/<token>.json.
async function recordScores(ctx, room) {
  if (!room.shareToken || !TOKEN_RE.test(room.shareToken)) return;
  const entries = scoreEntries(room.game, room.state, { sid: room.sessionId, via: 'room', when: room.updated || ctx.now() });
  if (!entries.length) return;
  const key = `rooms/scores/${room.shareToken}.json`;
  for (let i = 0; i < 5; i++) {
    const cur = await getJSON(ctx.store, key);
    const list = cur?.value?.entries || [];
    if (entries.every((e) => list.some((x) => x.id === e.id))) return;
    try {
      await putJSON(ctx.store, key, { entries: mergeScores(list, entries) }, cur ? { ifMatch: cur.etag } : { ifNoneMatch: '*' });
      return;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
}

// ------------------------------------------------------------------ API
const newSecret = () => randomBytes(18).toString('base64url');

// The host creates a room from a share link: seats like the player view's
// (one 'human' = the host; 'open' = for a person to join; bots; 'none').
export async function createRoom(ctx, { shareToken, name, seats, picks, leaveOut } = {}) {
  const share = await loadShare(ctx, shareToken);
  const project = await loadProject(ctx, share.projectId);
  checkSeats(project, seats);
  if (seats.filter((s) => s.type === 'human').length !== 1) throw new RoomError('Choose one seat for yourself');
  const secret = newSecret();
  const now = ctx.now();
  const room = {
    code: '',
    version: 1,
    status: 'waiting',
    created: now,
    updated: now,
    projectId: share.projectId,
    shareToken,
    shareLabel: share.label,
    gameName: project.name,
    minPlayers: Math.max(2, project.players?.min || 2),
    maxPlayers: Math.min(MAX_SEATS, project.players?.max || MAX_SEATS),
    picks: picks && typeof picks === 'object' ? picks : {},
    // Cards the host has not earned yet (static/js/progress.js): left out of the deck.
    leaveOut: Array.isArray(leaveOut) ? [...new Set(leaveOut.filter((id) => typeof id === 'string' && project.cards.some((c) => c.id === id)))] : [],
    seats: seats.map((s) => ({ type: s.type, spirit: s.spirit || 'none' })),
    state: null,
  };
  const host = room.seats.findIndex((s) => s.type === 'human');
  Object.assign(room.seats[host], { name: cleanName(name) || 'Host', secretHash: hash(secret), host: true, ready: true, lastSeen: now });
  for (let tries = 0; tries < 20; tries++) {
    room.code = `${WORDS[randomInt(WORDS.length)]}-${randomInt(1000, 10000)}`;
    room.sessionId = `v_room_${room.code}`;
    try {
      await putJSON(ctx.store, roomKey(room.code), room, { ifNoneMatch: '*' });
      return { code: room.code, seat: host, secret, shareToken, lobby: lobbyOf(room, now) };
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
  throw new RoomError('Could not make a room code: please try again', 503);
}

export async function lobby(ctx, code) {
  const { value: room } = await loadRoom(ctx, code);
  if (room.status === 'waiting' && ctx.now() - (room.updated || room.created) > IDLE_CLOSE_MS) room.status = 'closed';
  return lobbyOf(room, ctx.now());
}

// A person takes an open seat (the one they asked for, or the first free).
export async function join(ctx, code, { name, seat } = {}) {
  const secret = newSecret();
  const who = cleanName(name);
  if (!who) throw new RoomError('Type your name');
  return mutate(ctx, code, (room) => {
    if (room.status !== 'waiting') throw new RoomError(room.status === 'playing' ? 'This game has already started' : 'This room is closed', 409);
    const want = Number.isInteger(seat) ? seat : room.seats.findIndex((s) => s.type === 'open');
    if (want < 0 || room.seats[want]?.type !== 'open') throw new RoomError(want < 0 ? 'The room is full' : 'That seat has been taken', 409);
    if (room.seats.some((s) => s.type === 'human' && s.name?.toLowerCase() === who.toLowerCase())) throw new RoomError('Someone here already has that name');
    Object.assign(room.seats[want], { type: 'human', name: who, secretHash: hash(secret), ready: false, lastSeen: ctx.now() });
    return { write: true, result: (r) => ({ code, seat: want, secret, shareToken: r.shareToken, lobby: lobbyOf(r, ctx.now()) }) };
  });
}

export async function setReady(ctx, code, { secret, ready } = {}) {
  return mutate(ctx, code, (room) => {
    const i = seatOf(room, secret);
    if (room.status !== 'waiting') throw new RoomError('The game has started', 409);
    Object.assign(room.seats[i], { ready: ready !== false, lastSeen: ctx.now() });
    return { write: true, result: (r) => lobbyOf(r, ctx.now()) };
  });
}

// Leave: before the game the seat opens again (if the host leaves, the room
// closes); during the game a Basic AI plays the seat from now on.
export async function leave(ctx, code, { secret } = {}) {
  return mutate(ctx, code, (room) => {
    const i = seatOf(room, secret);
    const s = room.seats[i];
    if (room.status === 'waiting') {
      if (s.host) room.status = 'closed';
      else room.seats[i] = { type: 'open', spirit: s.spirit };
    } else if (room.status === 'playing') {
      s.left = true;
      s.secretHash = null;
      runBots(ctx, room);
    }
    return { write: true, result: (r) => lobbyOf(r, ctx.now()) };
  });
}

// The host changes a seat before the game: open / a bot / empty, and its spirit.
export async function setSeat(ctx, code, { secret, seat, type, spirit } = {}) {
  const project = await loadProject(ctx, (await loadRoom(ctx, code)).value.projectId);
  return mutate(ctx, code, async (room) => {
    const i = seatOf(room, secret);
    if (!room.seats[i].host) throw new RoomError('Only the host can change the seats', 403);
    if (room.status !== 'waiting') throw new RoomError('The game has started', 409);
    const s = room.seats[seat];
    if (!s) throw new RoomError('No such seat');
    if (s.host && type && type !== 'human') throw new RoomError('That is your own seat');
    const next = room.seats.map((x) => ({ ...x }));
    if (type) {
      if (!['open', 'basic', 'mean', 'bold', 'random', 'none'].includes(type)) throw new RoomError(`Unknown seat type ${type}`);
      next[seat] = { type, spirit: s.spirit || 'none' }; // a person in that seat is removed
    }
    if (spirit) next[seat].spirit = spirit;
    checkSeats(project, next);
    room.seats = next;
    return { write: true, result: (r) => lobbyOf(r, ctx.now()) };
  });
}

// The host starts the game once every open seat is filled (or made a bot).
export async function start(ctx, code, { secret } = {}) {
  const pre = (await loadRoom(ctx, code)).value;
  const project = await loadProject(ctx, pre.projectId);
  return mutate(ctx, code, (room) => {
    const i = seatOf(room, secret);
    if (!room.seats[i].host) throw new RoomError('Only the host can start the game', 403);
    if (room.status !== 'waiting') throw new RoomError('The game has already started', 409);
    if (room.seats.some((s) => s.type === 'open')) throw new RoomError('Some seats are still open: wait for players, or give the seats to bots');
    const notReady = room.seats.filter((s) => s.type === 'human' && !s.ready).map((s) => s.name);
    if (notReady.length) throw new RoomError(`Waiting for ${notReady.join(' and ')} to be ready`);
    const game = withoutCards(applyVariants(project, room.picks || {}), room.leaveOut || []);
    checkSeats(game, room.seats);
    const names = themeOf(game).opponents;
    const live = room.seats.map((s, seat) => ({ s, seat })).filter((x) => playing(x.s));
    let k = 0;
    const players = live.map(({ s }) => {
      s.plays = s.type === 'random' ? RANDOM_POOL[randomInt(RANDOM_POOL.length)] : s.type;
      if (s.type === 'human') return { name: s.name, controller: 'human' };
      const [botName] = names[k++ % names.length];
      s.name = botName;
      return { name: botName, controller: BOTS[s.plays] };
    });
    if (isSets(game) && setsCfg(game).powers?.list?.length) {
      const fixed = {};
      live.forEach(({ s }, j) => { if (s.spirit !== 'random') fixed[`p${j + 1}`] = s.spirit || 'none'; });
      game.automation.sets.powers = { ...game.automation.sets.powers, mode: live.some(({ s }) => s.spirit && s.spirit !== 'none') ? 'random' : 'off', fixed };
    }
    room.game = game;
    // (askWards: a person whose sets are raided is asked whether to give up a Defender.)
    room.state = createGame(game, { players, seed: randomInt(2 ** 31), options: { pauseTricks: false, pauseHands: false, askWards: true } });
    room.pidOf = Object.fromEntries(live.map(({ seat }, j) => [seat, `p${j + 1}`]));
    room.seatOf = Object.fromEntries(live.map(({ seat }, j) => [`p${j + 1}`, seat]));
    room.status = 'playing';
    room.turnStarted = ctx.now();
    runBots(ctx, room);
    if (room.state.status === 'ended') room.status = 'ended';
    return { write: true, result: (r) => viewFor(r, i, { withGame: true, now: ctx.now() }) };
  }).then(async (out) => { await saveSession(ctx, (await loadRoom(ctx, code)).value); return out; });
}

// A seated person's view. `since`: the version they already have (then only
// { unchanged: true } comes back if nothing changed). Polling also records that
// they are still here, and lets absent players' turns be played.
export async function view(ctx, code, { secret, since, withGame } = {}) {
  let changedGame = false;
  const out = await mutate(ctx, code, (room) => {
    const i = seatOf(room, secret);
    const s = room.seats[i];
    const now = ctx.now();
    let write = false;
    if (now - (s.lastSeen || 0) > SEEN_EVERY_MS) { s.lastSeen = now; write = true; }
    if (room.status === 'playing') {
      const before = room.state.log.length;
      runBots(ctx, room);
      if (room.state.log.length !== before) { write = true; changedGame = true; }
      if (room.state.status === 'ended') room.status = 'ended';
    }
    const result = (r) => (Number(since) === r.version && !withGame ? { unchanged: true, version: r.version } : viewFor(r, i, { withGame, now }));
    return { write, result: write ? result : result(room) };
  });
  if (changedGame) await saveSession(ctx, (await loadRoom(ctx, code)).value);
  return out;
}

// A move by the person whose turn it is; bots' turns that follow are played too.
export async function act(ctx, code, { secret, action } = {}) {
  const out = await mutate(ctx, code, (room) => {
    const i = seatOf(room, secret);
    if (room.status === 'ended' && ['continue', 'vote'].includes(action?.type) && isDuel(room.game)) return { write: false, result: viewFor(room, i, { now: ctx.now() }) }; // (someone else pressed Next first)
    if (room.status !== 'playing') throw new RoomError('The game is not being played', 409);
    const pid = room.pidOf[i];
    const st = room.state;
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') throw new RoomError('Send a move');
    // (A raid's victim answers out of turn: whether to give up a Defender.)
    const answering = action.type === 'ward' && st.hand?.ward?.victim === pid;
    // (In a duel game everyone builds and plans at the same time, and votes.)
    const duel = isDuel(room.game);
    if (duel && !['build', 'swap', 'plan', 'vote', 'continue'].includes(action.type)) throw new RoomError('That is not a move in this game', 422);
    if (duel && ['continue', 'vote'].includes(action.type)) {
      // The others have settled it already (this was sent for an older result): show where the game is now.
      if (!st.pending || action.seen !== duelSeen(st)) return { write: false, result: viewFor(room, i, { now: ctx.now() }) };
      if (action.type === 'continue' && !duelDeciders(st).some((p) => p.id === pid)) throw new RoomError('The others are voting', 409);
    }
    if (!duel && activePlayer(st).id !== pid && !answering) throw new RoomError(st.hand?.ward ? 'Waiting for another player to decide' : 'It is not your turn', 409);
    const full = { ...action, actor: pid, ...(duel && action.type === 'vote' ? { ballot: true } : {}) };
    const why = checkAction(room.game, st, full);
    if (why) throw new RoomError(why, 422);
    const turn = st.turn.number;
    apply(room.game, st, full);
    room.seats[i].lastSeen = ctx.now();
    if (st.turn.number !== turn || duel) room.turnStarted = ctx.now();
    runBots(ctx, room);
    if (st.status === 'ended') room.status = 'ended';
    return { write: true, result: (r) => viewFor(r, i, { now: ctx.now() }) };
  });
  await saveSession(ctx, (await loadRoom(ctx, code)).value);
  return out;
}
