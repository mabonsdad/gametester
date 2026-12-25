// The first game (Werewolves: Spirits): a guided game.
//
// A new player learns the rules as they need them (the tips in player.js say
// what to do next, from the cards they have). For the first game the cards
// are quietly arranged so that the main rules come up early and in a sensible
// order, as cards no one has seen yet are swapped for others no one has seen:
//
// - Your first hand (Villager, Villager, Seer) makes no set: start by taking.
// - The first face-down card you take is a Werewolf: now you hold Dinner, but
//   with one action left it is best to take another card.
// - The next is a Witch (blind, or the face-up card that replaced the first):
//   next turn, Dinner goes down in your Day, and later the Witch turns it into
//   Magic (adding to a set).
// - Before your third turn, the player before you leaves a lone Werewolf in
//   their Day: your Villager can steal it.
//
// Everything else plays as normal. Only what is hidden from everyone changes
// (cards in the deck, face-down cards, a bot's hand), so nothing seen changes.
import { apply, clone, legalMoves, zoneTricks } from './engine.js';

const defOf = (st, u) => st.cards[u]?.defId;
const S_ = (game) => game.automation.sets;
const has = (game, id) => game.cards.some((c) => c.id === id && Number(c.count) > 0);

// A card in the deck that is `def` (none of `avoid`).
function fromDeck(game, st, def, avoid = []) {
  return (st.zones[S_(game).drawZone]?.cards || []).find((u) => defOf(st, u) === def && !avoid.includes(u));
}
// Make the hidden card u a `def`, by swapping it with one in the deck.
export function makeCard(game, st, u, def, avoid = []) {
  if (defOf(st, u) === def) return true;
  const x = fromDeck(game, st, def, [u, ...avoid]);
  if (!x) return false;
  const d = st.cards[u].defId;
  st.cards[u].defId = st.cards[x].defId;
  st.cards[x].defId = d;
  return true;
}

export const GUIDE_HAND = ['villager', 'villager', 'seer'];
// Can this game be guided? (It has the cards the script uses.)
export const canGuide = (game) => ['villager', 'seer', 'werewolf', 'witch'].every((id) => has(game, id)) && S_(game)?.marketZone && S_(game)?.drawZone;

// At the start: the first hand, and a Witch to refill the first face-up card.
export function rigDeal(game, st, pid) {
  if (!canGuide(game)) return false;
  const hand = st.zones[`${pid}.hand`]?.cards || [];
  hand.slice(0, GUIDE_HAND.length).forEach((u, i) => makeCard(game, st, u, GUIDE_HAND[i]));
  const deck = st.zones[S_(game).drawZone].cards;
  if (deck.length) makeCard(game, st, deck[deck.length - 1], 'witch');
  return true;
}

// Before you take a card in your first turn (k: 1 or 2): a face-down card is a
// Werewolf the first time, then a Witch (unless you have one).
export function rigTake(game, st, pid, action, k) {
  if (action?.type !== 'take' || !action.with || st.cards[action.with]?.faceUp !== false) return false;
  const mine = (st.zones[`${pid}.hand`]?.cards || []).map((u) => defOf(st, u));
  const want = k === 1 ? 'werewolf' : !mine.includes('witch') ? 'witch' : null;
  return want ? makeCard(game, st, action.with, want) : false;
}

// The card that makes a two-card set with one in your hand (Dinner).
const PAIRS = { villager: 'werewolf', werewolf: 'villager' };

// Before your third turn, the bot before you: a turn that ends with a lone card
// in its Day that a card in your hand completes. -> its actions, or null.
export function stealSetup(game, st, bot, human) {
  const S = S_(game);
  const mine = (st.zones[`${human}.hand`]?.cards || []).map((u) => defOf(st, u));
  const want = mine.map((d) => PAIRS[d]).find(Boolean);
  if (!want) return null;
  const dayZ = `${bot}.${S.giveZone}`;
  if (zoneTricks(game, st, dayZ).lone.length) return null; // (it would take a set)
  const hand = st.zones[`${bot}.hand`]?.cards || [];
  let card = hand.find((u) => defOf(st, u) === want);
  if (!card) {
    if (!hand.length || !makeCard(game, st, hand[0], want)) return null;
    card = hand[0];
  }
  // First a card from the face-up cards into its Night (one with nothing under it), then the lone card.
  const lm = legalMoves(game, st, bot);
  const take = lm.options?.find((o) => o.kind === 'take' && o.to === `${bot}.night` && !(st.hand?.piles?.[o.with] || []).length);
  const acts = [take?.action, { type: 'move', card, to: dayZ }].filter(Boolean);
  // (Check it works out: the card is lone at the end.)
  const sim = clone(st);
  try { for (const a of acts) apply(game, sim, { ...a, actor: bot }); } catch { return null; }
  return zoneTricks(game, sim, dayZ).lone.includes(card) ? acts : null;
}

// ---------------------------------------------------------------- what your cards can do
// The sets in your hand: [{ label, cards, points }].
export function handSets(game, st, pid) {
  return zoneTricks(game, st, `${pid}.hand`).tricks.map((t) => ({ label: t.label, cards: t.cards.slice(), points: t.points }));
}

// The best set made of at most n of these cards (a start on a bigger set).
export function smallerSet(game, st, pid, cards, n) {
  const hz = `${pid}.hand`;
  let best = null;
  const pick = (from, k, got) => {
    if (got.length === k) {
      const sim = { ...st, zones: { ...st.zones, [hz]: { ...st.zones[hz], cards: got } } };
      const t = zoneTricks(game, sim, hz).tricks[0];
      if (t && (!best || t.points > best.points)) best = { label: t.label, cards: t.cards.slice(), points: t.points };
      return;
    }
    from.forEach((u, i) => pick(from.slice(i + 1), k, [...got, u]));
  };
  for (let k = Math.min(n, cards.length - 1); k >= 2 && !best; k--) pick(cards, k, []);
  return best;
}

// Cards from your hand that make a set in your Day bigger, with no lone card
// left: [{ card, was, now, before, after }] (set labels; points before the
// zone's multiplier).
export function addOptions(game, st, pid, lm) {
  const dayZ = `${pid}.${S_(game).giveZone}`;
  const before = zoneTricks(game, st, dayZ);
  if (!before.tricks.length) return [];
  const out = [];
  for (const o of lm?.options || []) {
    if (o.kind !== 'play' || o.to !== dayZ || out.some((x) => x.card === o.card)) continue;
    const sim = clone(st);
    try { apply(game, sim, { ...o.action, actor: pid }); } catch { continue; }
    const after = zoneTricks(game, sim, dayZ);
    const now = after.tricks.find((t) => t.cards.includes(o.card));
    const was = now && before.tricks.find((t) => t.cards.some((u) => now.cards.includes(u)));
    if (!now || !was || after.total <= before.total || after.loose.length > before.loose.length) continue;
    out.push({ card: o.card, was: was.label, now: now.label, before: was.points, after: now.points });
  }
  return out;
}
