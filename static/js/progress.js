// What a player has earned in Werewolves: Spirits, by winning on this device:
// the characters in the deck, and the spirits they may play as. Everyone
// starts with a smaller deck as a common spirit (no power); wins add the
// other characters one by one, then the first spirits, then the rest. Kept
// per game in this browser.
//
// Only games with these cards and spirits use it; any other game has
// everything open. Add #spirits=all to the page address to open everything
// (for testing; not remembered).

export const UNLOCKS = {
  // The characters every game has.
  cards: ['werewolf', 'villager', 'vampire', 'alpha-wolf', 'seer', 'cupid', 'witch'],
  // Each step opens when its conditions are met (total wins; a win as each of
  // some spirits; more than some number of wins).
  steps: [
    { id: 'defender', wins: 2, cards: ['defender'], story: 'The Defender stands guard over the good folk of the village by day: lay one with a villager worth protecting.' },
    { id: 'cannibal', wins: 4, cards: ['cannibal'] },
    { id: 'spirits1', wins: 6, spirits: ['moon', 'fortune', 'hunger', 'panic'] },
    { id: 'sister', wins: 8, cards: ['sister'] },
    { id: 'hunter', wins: 10, cards: ['hunter'] },
    { id: 'spirits2', wins: 13, winAsEach: ['moon', 'fortune', 'hunger', 'panic'], spirits: ['courage', 'trust', 'power'] },
  ],
  // Card art that names cards still to be earned has versions without them
  // (the first whose cards are all left out is used).
  art: {
    defender: [
      { without: ['sister', 'hunter'], image: 'img/weirdwolves/defender-early.webp' },
      { without: ['hunter'], image: 'img/weirdwolves/defender-sister.webp' },
    ],
  },
};

const KEY = 'cgtb.progress';
// (`seen`: the steps whose news has been shown, by id.)
const blank = () => ({ common: 0, as: {}, seen: [], counted: [] });
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };

export function readProgress(gameId) {
  const p = readAll()[gameId || ''] || {};
  return { ...blank(), ...p, as: { ...(p.as || {}) }, seen: [...(p.seen || [])], counted: [...(p.counted || [])] };
}

function writeProgress(gameId, p) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [gameId || '']: p })); } catch { /* private window: not kept */ }
}

const allOpen = () => /(^|[#&])spirits=all(&|$)/.test(globalThis.location?.hash || '');
export const totalWins = (p) => p.common + Object.values(p.as).reduce((a, n) => a + (Number(n) || 0), 0);

// Does this game use the unlocks? (It has every card and spirit named above.)
export function usesUnlocks(project) {
  const cards = new Set((project?.cards || []).map((c) => c.id));
  const spirits = new Set((project?.automation?.sets?.powers?.list || []).map((s) => s.id));
  return UNLOCKS.cards.every((id) => cards.has(id))
    && UNLOCKS.steps.every((s) => (s.cards || []).every((id) => cards.has(id)) && (s.spirits || []).every((id) => spirits.has(id)));
}

const stepOpen = (p, s) => totalWins(p) >= s.wins && (s.winAsEach || []).every((id) => (p.as[id] || 0) > 0);

// The spirit ids this player may pick (all of them in a game without unlocks).
export function openSpirits(gameId, project) {
  const all = project?.automation?.sets?.powers?.list || [];
  if (!usesUnlocks(project) || allOpen()) return new Set(all.map((s) => s.id));
  const p = readProgress(gameId);
  return new Set(UNLOCKS.steps.filter((s) => stepOpen(p, s)).flatMap((s) => s.spirits || []));
}

// The characters left out of this player's deck (none in a game without unlocks).
export function heldBack(gameId, project) {
  if (!usesUnlocks(project) || allOpen()) return [];
  const p = readProgress(gameId);
  return UNLOCKS.steps.filter((s) => !stepOpen(p, s)).flatMap((s) => s.cards || []);
}

const nameOf = (project, id) => (project.cards.find((c) => c.id === id)?.name
  || project.automation?.sets?.powers?.list?.find((s) => s.id === id)?.name?.replace(/ Spirit$/, '') || id);
const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] || '');

// Why a spirit is still locked, and how far along the player is.
export function lockNote(gameId, project, id) {
  if (!usesUnlocks(project) || allOpen()) return '';
  const p = readProgress(gameId);
  const s = UNLOCKS.steps.find((x) => (x.spirits || []).includes(id));
  if (!s || stepOpen(p, s)) return '';
  const n = totalWins(p);
  if (!s.winAsEach) return `Unlocks after ${s.wins} wins (${n} so far).`;
  const done = s.winAsEach.filter((sid) => (p.as[sid] || 0) > 0);
  return `Unlocks once you have won as each of ${and(s.winAsEach.map((x) => nameOf(project, x)))}, and won more than ${s.wins - 1} games (${n} so far).${done.length ? ` Won as: ${done.map((x) => nameOf(project, x)).join(', ')}.` : ''}`;
}

// The next thing to earn, in a few words ("the Cannibal joins the deck after
// 4 wins"), or '' when everything is open.
export function nextUnlock(gameId, project) {
  if (!usesUnlocks(project) || allOpen()) return '';
  const p = readProgress(gameId);
  const s = UNLOCKS.steps.find((x) => !stepOpen(p, x));
  if (!s) return '';
  const what = s.cards ? `the ${and(s.cards.map((x) => nameOf(project, x)))} ${s.cards.length > 1 ? 'join' : 'joins'} the deck`
    : `you can play as the ${and(s.spirits.map((x) => nameOf(project, x)))} ${s.spirits.length > 1 ? 'Spirits' : 'Spirit'}`;
  if (s.winAsEach) return `${what} once you have won as each of the others and won more than ${s.wins - 1} games`;
  return `${what} after ${s.wins} wins`;
}

// A finished game: count a win (once per game). -> the steps it opened whose
// news has not been shown yet.
export function recordResult(gameId, project, { won, spirit, gameKey }) {
  if (!usesUnlocks(project)) return [];
  const p = readProgress(gameId);
  if (gameKey && p.counted.includes(gameKey)) return pendingNews(gameId, project);
  if (gameKey) p.counted = [...p.counted, gameKey].slice(-30);
  if (won) {
    if (!spirit || spirit === 'none') p.common += 1;
    else p.as[spirit] = (p.as[spirit] || 0) + 1;
  }
  writeProgress(gameId, p);
  return pendingNews(gameId, project);
}

// Steps opened whose news the player has not seen (oldest first).
export function pendingNews(gameId, project) {
  if (!usesUnlocks(project) || allOpen()) return [];
  const p = readProgress(gameId);
  return UNLOCKS.steps.filter((s) => stepOpen(p, s) && !p.seen.includes(s.id));
}

export function markNewsShown(gameId, stepId) {
  const p = readProgress(gameId);
  if (!p.seen.includes(stepId)) p.seen.push(stepId);
  writeProgress(gameId, p);
}

// A copy of the project with these cards left out of the deck (count 0).
export function withoutCards(project, ids) {
  if (!ids?.length) return project;
  // A card whose art names a left-out card swaps to art made without it.
  const art = (c) => UNLOCKS.art[c.id]?.find((a) => a.without.every((id) => ids.includes(id)));
  return {
    ...project,
    leftOut: [...ids],
    cards: project.cards.map((c) => (ids.includes(c.id) ? { ...c, count: 0 } : art(c) ? { ...c, image: art(c).image } : c)),
  };
}

// The number of wins before the first spirits (for the setup screen's note).
export const SPIRIT_WINS = UNLOCKS.steps.find((s) => s.spirits)?.wins || 0;
