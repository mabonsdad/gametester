// What a player has earned in Werewolves: Spirits, by winning on this device:
// the characters in the deck, and the spirits they may play as. Everyone
// starts with a smaller deck as a common spirit (no power); wins add the
// other characters one by one, then the first spirits, then the rest. Kept
// per game in this browser.
//
// Only games with these cards and spirits use it; any other game has
// everything open. Add #spirits=all to the page address to open everything
// (for testing; not remembered).

import { N_, list, localArt, t, tn } from './i18n.js';

export const UNLOCKS = {
  // The characters every game has.
  cards: ['werewolf', 'villager', 'vampire', 'alpha-wolf', 'seer', 'cupid', 'witch'],
  // Each step opens when its conditions are met (total wins; a win as each of
  // some spirits; more than some number of wins).
  steps: [
    { id: 'defender', wins: 2, cards: ['defender'], story: N_('The Defender stands guard over the good folk of the village by day: lay one with a villager worth protecting.') },
    { id: 'cannibal', wins: 4, cards: ['cannibal'] },
    { id: 'sister', wins: 6, cards: ['sister'] },
    { id: 'spirits1', wins: 8, spirits: ['moon', 'fortune', 'hunger', 'panic'] },
    { id: 'hunter', wins: 10, cards: ['hunter'] },
    // The expansion: steps marked extra are skipped in a game that lacks their
    // cards or spirits (an older copy of the game keeps its unlocks).
    { id: 'wolfhound', wins: 12, extra: true, cards: ['wolfhound'], story: N_('The Wolfhound runs with the villagers by day and the wolves by night: it can stand in for a Villager or a Werewolf in any set, and is worth 2 more.') },
    { id: 'spirits2', wins: 14, spirits: ['courage', 'trust', 'power'] },
    { id: 'piper', wins: 18, extra: true, cards: ['piper'], story: N_('The Piper plays a tune no one can resist: gather 8 different characters behind the Piper to make a Charmed set. The Piper is a moon card, and never a Lover.') },
    // The last ones whenever every other spirit has won a game (however many wins that took).
    { id: 'spirits3', wins: 0, extra: true, winAsEach: ['moon', 'fortune', 'hunger', 'panic', 'courage', 'trust', 'power'], spirits: ['sun', 'guardian'] },
    // The Tanner arrives with the Sun and Shield spirits (no set number of wins).
    { id: 'tanner', wins: 0, extra: true, winAsEach: ['moon', 'fortune', 'hunger', 'panic', 'courage', 'trust', 'power'], cards: ['tanner'], story: N_('The Tanner is sick of life and wants nothing more than to be executed: with 4 Villagers he makes an Executed set and is worth 4. But a Tanner in no set at the end of the game costs you 4 (8 if he is alone in your Day sets), so pass him on into another player\'s Day sets before the end. He is never a Lover.') },
  ],
  // Card art that names cards still to be earned has versions without them
  // (the first whose cards are all left out is used), by card or spirit id.
  art: {
    defender: [
      { without: ['sister', 'hunter'], image: 'img/weirdwolves/defender-early.webp' },
      { without: ['hunter'], image: 'img/weirdwolves/defender-sister.webp' },
    ],
    moon: [{ without: ['wolfhound'], image: 'img/weirdwolves/spirits/wolf-early.webp' }],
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

// Does this game have every card and spirit the step names?
function stepFits(project, s) {
  const cards = new Set((project?.cards || []).map((c) => c.id));
  const spirits = new Set((project?.automation?.sets?.powers?.list || []).map((x) => x.id));
  return (s.cards || []).every((id) => cards.has(id)) && (s.spirits || []).every((id) => spirits.has(id)) && (s.winAsEach || []).every((id) => spirits.has(id));
}
// The steps this game uses (the extra ones only where it has their cards and spirits).
const stepsOf = (project) => UNLOCKS.steps.filter((s) => !s.extra || stepFits(project, s));

// Does this game use the unlocks? (It has every card and spirit named above,
// the expansion's aside.)
export function usesUnlocks(project) {
  const cards = new Set((project?.cards || []).map((c) => c.id));
  return UNLOCKS.cards.every((id) => cards.has(id)) && UNLOCKS.steps.every((s) => s.extra || stepFits(project, s));
}

const stepOpen = (p, s) => totalWins(p) >= s.wins && (s.winAsEach || []).every((id) => (p.as[id] || 0) > 0);

// The spirit ids this player may pick (all of them in a game without unlocks).
export function openSpirits(gameId, project) {
  const all = project?.automation?.sets?.powers?.list || [];
  if (!usesUnlocks(project) || allOpen()) return new Set(all.map((s) => s.id));
  const p = readProgress(gameId);
  return new Set(stepsOf(project).filter((s) => stepOpen(p, s)).flatMap((s) => s.spirits || []));
}

// The characters left out of this player's deck (none in a game without unlocks).
export function heldBack(gameId, project) {
  if (!usesUnlocks(project) || allOpen()) return [];
  const p = readProgress(gameId);
  return stepsOf(project).filter((s) => !stepOpen(p, s)).flatMap((s) => s.cards || []);
}

const nameOf = (project, id) => (project.cards.find((c) => c.id === id)?.name
  || project.automation?.sets?.powers?.list?.find((s) => s.id === id)?.name?.replace(/ Spirit$/, '') || id);
const and = (xs) => list(xs);

// Why a spirit is still locked, and how far along the player is.
export function lockNote(gameId, project, id) {
  if (!usesUnlocks(project) || allOpen()) return '';
  const p = readProgress(gameId);
  const s = stepsOf(project).find((x) => (x.spirits || []).includes(id));
  if (!s || stepOpen(p, s)) return '';
  const n = totalWins(p);
  if (!s.winAsEach) return tn(s.wins, 'Unlocks after {n} win ({so} so far).', 'Unlocks after {n} wins ({so} so far).', { so: n });
  const done = s.winAsEach.filter((sid) => (p.as[sid] || 0) > 0);
  const each = and(s.winAsEach.map((x) => nameOf(project, x)));
  const main = !s.wins ? t('Unlocks once you have won as each of {spirits}.', { spirits: each }) : tn(s.wins - 1, 'Unlocks once you have won as each of {spirits}, and won more than {n} game ({so} so far).', 'Unlocks once you have won as each of {spirits}, and won more than {n} games ({so} so far).', { spirits: each, so: n });
  return done.length ? `${main} ${t('Won as: {spirits}.', { spirits: done.map((x) => nameOf(project, x)).join(', ') })}` : main;
}

// The next thing to earn, in a few words ("the Cannibal joins the deck after
// 4 wins"), or '' when everything is open.
export function nextUnlock(gameId, project) {
  if (!usesUnlocks(project) || allOpen()) return '';
  const p = readProgress(gameId);
  const s = stepsOf(project).find((x) => !stepOpen(p, x));
  if (!s) return '';
  const names = and((s.cards || s.spirits).map((x) => nameOf(project, x)));
  const many = (s.cards || s.spirits).length;
  const params = { names, n: s.wins, more: s.wins - 1 };
  if (s.winAsEach && !s.wins) {
    return s.cards ? tn(many, 'the {names} joins the deck once you have won as each of the other spirits', 'the {names} join the deck once you have won as each of the other spirits', params)
      : tn(many, 'you can play as the {names} Spirit once you have won as each of the other spirits', 'you can play as the {names} Spirits once you have won as each of the other spirits', params);
  }
  if (s.cards) {
    if (s.winAsEach) return tn(many, 'the {names} joins the deck once you have won as each of the others and won more than {more} games', 'the {names} join the deck once you have won as each of the others and won more than {more} games', params);
    return tn(many, 'the {names} joins the deck after {n} wins', 'the {names} join the deck after {n} wins', params);
  }
  if (s.winAsEach) return tn(many, 'you can play as the {names} Spirit once you have won as each of the others and won more than {more} games', 'you can play as the {names} Spirits once you have won as each of the others and won more than {more} games', params);
  return tn(many, 'you can play as the {names} Spirit after {n} wins', 'you can play as the {names} Spirits after {n} wins', params);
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
  return stepsOf(project).filter((s) => stepOpen(p, s) && !p.seen.includes(s.id));
}

export function markNewsShown(gameId, stepId) {
  const p = readProgress(gameId);
  if (!p.seen.includes(stepId)) p.seen.push(stepId);
  writeProgress(gameId, p);
}

// A copy of the project with these cards left out of the deck (count 0).
export function withoutCards(project, ids) {
  if (!ids?.length) return project;
  // A card or spirit whose art names a left-out card swaps to art made
  // without it (in the player's language, where there is a translated copy).
  const art = (x) => UNLOCKS.art[x.id]?.find((a) => a.without.every((id) => ids.includes(id)));
  const swap = (x) => (art(x) ? { ...x, image: localArt(art(x).image) } : x);
  const S = project.automation?.sets;
  return {
    ...project,
    leftOut: [...ids],
    cards: project.cards.map((c) => (ids.includes(c.id) ? { ...c, count: 0 } : swap(c))),
    ...(S?.powers?.list ? { automation: { ...project.automation, sets: { ...S, powers: { ...S.powers, list: S.powers.list.map(swap) } } } } : {}),
  };
}

// The number of wins before the first spirits (for the setup screen's note).
export const SPIRIT_WINS = UNLOCKS.steps.find((s) => s.spirits)?.wins || 0;
