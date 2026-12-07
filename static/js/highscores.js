// High scores for a share link: every person's final score in the games
// played through that link (bots are not listed). The player view sends its
// entries with the finished game's session (backend/app.py records them);
// online rooms record theirs when the game ends (backend/rooms/rooms.mjs).
// Stored as scores/<share token>.json: { entries: [...] }, best first.
import { isSets, playerPower, setsBreakdown } from './engine.js';

export const MAX_SCORES = 100;

// Each player's final score and place (1 = won; equal scores share a place).
export function gameScores(project, st) {
  const score = (p) => {
    if (isSets(project) && st.hand) return setsBreakdown(project, st, p.id).total;
    const c = p.counters || {};
    if (typeof c.score === 'number') return c.score;
    const first = Object.values(c).find((v) => typeof v === 'number');
    return first ?? 0;
  };
  const rows = st.players.map((p) => ({ p, score: score(p) }));
  const winners = st.result?.winners || [];
  return rows.map(({ p, score: s }) => ({
    pid: p.id,
    name: p.name,
    human: p.controller === 'human',
    score: s,
    place: 1 + rows.filter((r) => r.score > s).length,
    won: winners.length ? winners.includes(p.id) : rows.every((r) => r.score <= s),
    spirit: playerPower(project, st, p.id)?.name || '',
  }));
}

// The high score entries for the people in a finished game.
// via: 'solo' (the player view against bots) or 'room' (an online room).
export function scoreEntries(project, st, { sid, via = 'solo', when = Date.now() } = {}) {
  if (st?.status !== 'ended') return [];
  const all = gameScores(project, st);
  return all.filter((x) => x.human).map((x) => {
    const others = all.filter((y) => y.pid !== x.pid);
    const people = others.filter((y) => y.human).length;
    const bots = others.length - people;
    const vs = [people ? `${people} ${people === 1 ? 'person' : 'people'}` : '', bots ? `${bots} AI` : ''].filter(Boolean).join(', ');
    return {
      id: `${sid}:${x.pid}`,
      name: String(x.name || 'Player').slice(0, 24),
      score: x.score,
      place: x.place,
      of: all.length,
      won: x.won,
      spirit: x.spirit,
      vs,
      via,
      when,
    };
  });
}

// Add entries to a list (each game once), best score first, then the earlier one.
export function mergeScores(list, entries) {
  const byId = new Map((list || []).map((e) => [e.id, e]));
  for (const e of entries || []) if (!byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()].sort((a, b) => b.score - a.score || a.when - b.when).slice(0, MAX_SCORES);
}

// "1st", "2nd", "3rd", "4th".
export const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
