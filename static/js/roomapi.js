// The online-rooms API (backend/rooms) as the player view uses it, and the
// seat secrets this browser holds (one per room it has joined).
const KEY = (code) => `cgtb.room.${code}`;

export const roomSeat = {
  get(code) { try { return JSON.parse(localStorage.getItem(KEY(code)) || 'null'); } catch { return null; } },
  set(code, v) { try { localStorage.setItem(KEY(code), JSON.stringify(v)); } catch { /* private mode: this tab only */ } },
  clear(code) { try { localStorage.removeItem(KEY(code)); } catch { /* ignore */ } },
};

async function call(method, path, body, secret) {
  const r = await fetch(`api/rooms${path}`, {
    method,
    cache: 'no-store',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(secret ? { 'X-Seat-Secret': secret } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch { /* not JSON */ }
  if (!r.ok) {
    const e = new Error(data?.error || `The room service answered ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return data;
}

export const rooms = {
  // Whether this site has the rooms service (it answers { rooms: true }).
  available: () => call('GET', '').then((r) => r?.rooms === true, () => false),
  create: (body) => call('POST', '', body),
  lobby: (code) => call('GET', `/${code}/lobby`),
  join: (code, body) => call('POST', `/${code}/join`, body),
  ready: (code, secret, ready) => call('POST', `/${code}/ready`, { ready }, secret),
  leave: (code, secret) => call('POST', `/${code}/leave`, {}, secret),
  seat: (code, secret, body) => call('POST', `/${code}/seat`, body, secret),
  start: (code, secret) => call('POST', `/${code}/start`, {}, secret),
  view: (code, secret, since, withGame = false) => call('GET', `/${code}/view?since=${since ?? ''}${withGame ? '&game=1' : ''}`, null, secret),
  act: (code, secret, action) => call('POST', `/${code}/act`, { action }, secret),
};
