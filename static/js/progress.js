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
    // A new character's page (and its first in-game tip) tells its story
    // first, then its power and any exceptions, then a tip.
    { id: 'defender', wins: 2, cards: ['defender'],
      story: N_('The Defender stands guard over the good folk of the village, watching through the night so they live to see another day.'),
      power: N_('Defend: a Defender with a Villager, Seer or Witch it guards. The Defender is worth as much as the card it guards, so the set scores twice that card. No Defender guards a Werewolf or any other creature of the night.'),
      tip: N_('A Witch is worth 3, so a Defender guarding her makes a 6-point set: 12 in your Day.') },
    { id: 'cannibal', wins: 4, cards: ['cannibal'],
      story: N_('The Cannibal is no werewolf, just a villager with a terrible appetite, who wants to collect a veritable feast of the villagers.'),
      power: N_('Feast: the Cannibal with 5 Villagers, worth 14 (28 in your Day). The Cannibal is worth 9, but only in a Feast.'),
      tip: N_('Five Villagers take a while to gather. Keep the Cannibal safe in your Night and add Villagers there as you pick them up.') },
    { id: 'sister', wins: 6, cards: ['sister'],
      story: N_('The Sisters know each other so well that nothing can divide them.'),
      power: N_('Sisters: a pair of Sisters, worth 6 (12 in your Day).'),
      tip: N_('A Defender can guard a Sister too, and a Sister is a good partner for Cupid in Lovers.') },
    { id: 'spirits1', wins: 8, spirits: ['moon', 'fortune', 'hunger', 'panic'] },
    { id: 'hunter', wins: 10, cards: ['hunter'],
      story: N_('When the Hunter falls, he takes his revenge, firing one last arrow at a Werewolf.'),
      power: N_('Revenge: a Hunter and a Werewolf, worth 4 (8 in your Day).'),
      tip: N_('Revenge is only two cards, so you can put it down in your Day in one turn, where it is never at risk.') },
    // The expansion: steps marked extra are skipped in a game that lacks their
    // cards or spirits (an older copy of the game keeps its unlocks).
    { id: 'wolfhound', wins: 12, extra: true, cards: ['wolfhound'],
      story: N_('The Wolfhound runs with the villagers by day and with the wolves by night: no one is quite sure whose side it is on.'),
      power: N_('It stands in for a Villager or a Werewolf in any set, and is worth 2 more: 3 as a Villager, 4 as a Werewolf. It has both a sun and a moon.'),
      tip: N_('Use it to finish a Wolfpack or an Execution a card sooner.') },
    { id: 'spirits2', wins: 14, spirits: ['courage', 'trust', 'power'] },
    { id: 'piper', wins: 18, extra: true, cards: ['piper'],
      story: N_('The Piper thrives on control. No one can resist his tune, and he will secretly charm those gathered at night.'),
      power: N_("Charmed: play the Piper into another player's Day or Night sets, and he leads one of their sets of 4 or more cards, with him, into your Night sets. In their Night a set is picked at random; if there is none, he comes back to your hand. They can give up a Defender instead, from their hand or their sets: then the Defender goes to your Night sets with the Piper. Once he has charmed, the Piper stays alone in your Night, in no set, where a Robber could take him. He is worth 0, and is only interested in charming others, so he is never a Lover. The Shield Spirit's sets are safe from him."),
      tip: N_("Big sets are not completely safe any more. Keep a Defender in your hand to give up to the Piper, and send him after the biggest set you can see in another player's Day.") },
    { id: 'robber', wins: 22, extra: true, cards: ['robber'],
      story: N_('Working at night, the Robber is a fiend who can steal a hidden role from another villager.'),
      power: N_("Robbed: play the Robber into another player's Night sets and he takes one of their lone cards, picked at random. The Robber and that card make a Robbed set in your Night sets, worth the Robber's 4 plus the card's value. They can give up a Defender instead, but then Robbed is worth 8. The Robber is only ever in a set by robbing, and the Shield Spirit's Night is safe from him."),
      tip: N_('Rob the player with the most cards in their Night: they are the most likely to have lone cards waiting for a set. Lone cards in your own Night are no longer completely safe, so finish your sets there.') },
    { id: 'sheriff', wins: 24, extra: true, cards: ['sheriff'],
      story: N_('The Sheriff is a trusted role in the village. But is the Sheriff on the side of the villagers, or is the trust misplaced and the Sheriff on the side of the werewolves?'),
      power: N_('Loyalty: the Sheriff with 2 Villagers (4) or with 2 Werewolves (6), never one of each.'),
      tip: N_('Werewolves are worth more, so Loyalty with 2 Werewolves scores 12 in your Day. The Sheriff can also be one of Cupid\'s Lovers, and the Trust Spirit scores +1 for each Sheriff.') },
    // The last ones whenever every other spirit has won a game (however many wins that took).
    { id: 'spirits3', wins: 0, extra: true, winAsEach: ['moon', 'fortune', 'hunger', 'panic', 'courage', 'trust', 'power'], spirits: ['sun', 'guardian'] },
    // The Tanner arrives with the Sun and Shield spirits (no set number of wins).
    { id: 'tanner', wins: 0, extra: true, winAsEach: ['moon', 'fortune', 'hunger', 'panic', 'courage', 'trust', 'power'], cards: ['tanner'],
      story: N_('The Tanner is sick of life and wants nothing more than to be executed. He is not interested in love, or in being defended.'),
      power: N_('Executed: the Tanner with 4 Villagers, where he is worth 4. But a Tanner in no set at the end of the game costs you 4 (8 if he is alone in your Day sets). He is never a Lover, and no Defender guards him.'),
      tip: N_("Pass him on into another player's Day sets before the end of the game.") },
  ],
  // Card art that names cards still to be earned has versions without them
  // (the first whose cards are all left out is used), by card or spirit id.
  art: {
    defender: [
      { without: ['sister', 'hunter'], image: 'img/weirdwolves/defender-early.webp' },
      { without: ['hunter'], image: 'img/weirdwolves/defender-sister.webp' },
    ],
    moon: [{ without: ['wolfhound'], image: 'img/weirdwolves/spirits/wolf-early.webp' }],
    trust: [{ without: ['sheriff'], image: 'img/weirdwolves/spirits/trust-early.webp' }],
    guardian: [{ without: ['piper'], image: 'img/weirdwolves/spirits/guardian-early.webp' }],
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
