// HTTP routes for online rooms, shared by the AWS Lambda handler (lambda.mjs)
// and the local development server (dev.mjs).
//
//   POST /api/rooms                      create a room (share link, seats, options)
//   GET  /api/rooms/<CODE>/lobby         the waiting area (public to anyone with the code)
//   POST /api/rooms/<CODE>/join          take an open seat
//   POST /api/rooms/<CODE>/ready         ready / not ready
//   POST /api/rooms/<CODE>/leave         leave the room
//   POST /api/rooms/<CODE>/seat          (host) change a seat before the game
//   POST /api/rooms/<CODE>/start         (host) start the game
//   GET  /api/rooms/<CODE>/view?since=N  your view of the game (or { unchanged })
//   POST /api/rooms/<CODE>/act           your move
//
// The seat secret travels in the X-Seat-Secret header.
import * as rooms from './rooms.mjs';

const json = (status, body) => ({
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

export async function handle(ctx, { method, path, query = {}, headers = {}, body = '' }) {
  const m = path.match(/\/api\/rooms(?:\/([A-Z]{2,5}-\d{4})(?:\/([a-z]+))?)?\/?$/);
  if (!m) return json(404, { error: 'Not found' });
  const [, code, verb] = m;
  let data = {};
  if (method === 'POST') {
    try { data = body ? JSON.parse(body) : {}; } catch { return json(400, { error: 'Bad JSON' }); }
    if (!data || typeof data !== 'object') return json(400, { error: 'Bad JSON' });
  }
  const secret = headers['x-seat-secret'] || data.secret;
  try {
    if (!code && method === 'POST') return json(200, await rooms.createRoom(ctx, data));
    if (!code && method === 'GET') return json(200, { rooms: true }); // the page checks rooms are switched on
    if (code && !verb && method === 'GET') return json(200, await rooms.lobby(ctx, code));
    if (code && verb === 'lobby' && method === 'GET') return json(200, await rooms.lobby(ctx, code));
    if (code && verb === 'view' && method === 'GET') return json(200, await rooms.view(ctx, code, { secret, since: query.since, withGame: query.game === '1' }));
    if (code && method === 'POST') {
      const args = { ...data, secret };
      if (verb === 'join') return json(200, await rooms.join(ctx, code, data));
      if (verb === 'ready') return json(200, await rooms.setReady(ctx, code, args));
      if (verb === 'leave') return json(200, await rooms.leave(ctx, code, args));
      if (verb === 'seat') return json(200, await rooms.setSeat(ctx, code, args));
      if (verb === 'start') return json(200, await rooms.start(ctx, code, args));
      if (verb === 'act') return json(200, await rooms.act(ctx, code, args));
    }
    return json(405, { error: 'Not allowed' });
  } catch (e) {
    if (e instanceof rooms.RoomError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: 'Something went wrong in the room service' });
  }
}
