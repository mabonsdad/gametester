// Duels: every player sends one card at a time to a situation, and the words on
// the cards decide who copes best (see "Super, Probably").
//
// Everything is read from the cards, so a designer can change a card in the
// editor and the judging follows:
//   * a situation needs one thing: "Needs GOOD 😇" (one end of a scale below);
//   * a power has a number for one end of each scale (1 to 4, negative for the low
//     end) and lists what it is made for and what it is bad at, one per line: "+ 🌋 Volcano: why it helps" or
//     "- 🐈 Cat up a tree: why it hinders" (the name is the situation's title);
//   * a character suits one end of a scale: "+1 when a situation needs CLEVER 🧠",
//     and has its own list of situations.
//
// Pure functions: the flow of the game (choosing, revealing, voting) is in engine.js.

export const SCALES = [
  { stat: 'morality', name: 'Morality', low: { id: 'evil', name: 'Evil', icon: '😈' }, high: { id: 'good', name: 'Good', icon: '😇' } },
  { stat: 'style', name: 'Style', low: { id: 'sensible', name: 'Sensible', icon: '🥾' }, high: { id: 'showy', name: 'Showy', icon: '✨' } },
  { stat: 'aptitude', name: 'Aptitude', low: { id: 'physical', name: 'Physical', icon: '💪' }, high: { id: 'clever', name: 'Clever', icon: '🧠' } },
];
// The six things a situation can need: id -> { id, name, icon, stat, sign }.
export const NEEDS = Object.fromEntries(SCALES.flatMap((s) => [{ ...s.low, stat: s.stat, sign: -1 }, { ...s.high, stat: s.stat, sign: 1 }]).map((n) => [n.id, n]));

// What a power is good for: [{ name, icon, value }], at most one for each scale.
export const traits = (stats) => SCALES.map((s) => { const v = Number(stats?.[s.stat]) || 0; return v ? { ...(v > 0 ? s.high : s.low), value: Math.abs(v) } : null; }).filter(Boolean);

export const BONUS = 2; // for a situation on the card's own lists
export const CHARACTER = 1; // for a character that suits the situation

export function prosCons(rules) {
  return String(rules || '').split('\n').map((l) => l.match(/^([+-])\s*(\S+)\s+([^:]+):\s*(.*)$/)).filter(Boolean)
    .map(([, mark, icon, name, why]) => ({ mark, icon, name: name.trim(), why }));
}

// What a situation needs, or what a character is good for.
export const needOf = (card) => NEEDS[(String(card?.rules || '').match(/\bneeds (\p{L}+)/iu)?.[1] || '').toLowerCase()] || null;

// The points on a card that are about this situation.
export const pointsFor = (card, sit) => prosCons(card?.rules).filter((p) => p.name.toLowerCase() === String(sit?.name || '').toLowerCase());

// How well these powers (one, or a whole hero) and this character cope.
// -> { total, parts: [{ kind: 'fit' | 'help' | 'hinder' | 'character', value, name, why }] }
export function scoreOf(sit, powers, character) {
  const need = needOf(sit);
  const parts = [];
  if (need) parts.push({ kind: 'fit', name: need.name, value: powers.reduce((n, p) => n + Math.max(0, need.sign * (Number(p?.stats?.[need.stat]) || 0)), 0) });
  for (const card of [...powers, character]) {
    for (const p of pointsFor(card, sit)) parts.push({ kind: p.mark === '+' ? 'help' : 'hinder', name: card.name, icon: card.icon, value: p.mark === '+' ? BONUS : -BONUS, why: p.why });
  }
  if (need && needOf(character) === need) parts.push({ kind: 'character', name: character.name, value: CHARACTER });
  return { total: parts.reduce((n, p) => n + p.value, 0), parts };
}

// Who has the best of a list of scores, as indexes.
export function placing(totals) {
  const hi = Math.max(...totals);
  return totals.map((x, i) => (x === hi ? i : -1)).filter((i) => i >= 0);
}

export function orders(list) {
  if (list.length < 2) return [list];
  return list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest]));
}

// How many situations each order of my cards should win, on average, if every rival is
// equally likely to send any of their cards. mine[card][situation] is a score;
// rivals is a list of the same tables. -> [{ order: [card index], value }]
export function rateOrders(mine, rivals) {
  const worth = mine.map((row) => row.map((x, q) => {
    let top = 1;
    for (const r of rivals) {
      top *= r.reduce((n, card) => n + (card[q] === x ? 0.5 : card[q] < x ? 1 : 0), 0) / r.length;
    }
    return top;
  }));
  return orders(mine.map((_, i) => i)).map((order) => ({ order, value: order.reduce((n, k, q) => n + worth[k][q], 0) }));
}

// Suggestions for anyone who cannot think of a name (and for the bots).
export const HERO_NAMES = ['Captain Maybe', 'Doctor Fine', 'The Moist Vigilante', 'Night Pigeon', 'The Adequate Shadow', 'Major Inconvenience', 'Professor Nearly',
  'The Beige Blur', 'Commander Biscuit', 'Lady Tuesday', 'The Reluctant Comet', 'Miss Direction', 'Kid Paperwork', 'The Damp Phantom', 'Agent Cardigan', 'Sir Prise',
  'The Mild Menace', 'Colonel Oops', 'The Unpaid Intern', 'Dame Probably'];
