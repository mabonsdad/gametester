// Duels: two players each send one card at a time against a situation, and the
// words on the cards decide who copes better (see "Super, Probably").
//
// Everything is read from the cards, so a designer can change a card in the
// editor and the judging follows:
//   * a player's card lists points, one per line: "+ 🌋 Volcano: why it helps"
//     or "- 🐈 Cat up a tree: why it hinders" (the name is the situation's title);
//   * a situation says what it wants: "Showy (most Style)", "Service (least Evil)".
//
// Pure functions: the flow of the game (choosing, revealing, voting) is in engine.js.

export function prosCons(rules) {
  return String(rules || '').split('\n').map((l) => l.match(/^([+-])\s*(\S+)\s+([^:]+):\s*(.*)$/)).filter(Boolean)
    .map(([, mark, icon, name, why]) => ({ mark, icon, name: name.trim(), why }));
}

// -> [{ sign: 1 | -1, stat, label }]
export function wantsOf(sit) {
  return [...String(sit?.rules || '').matchAll(/(\p{L}+) \((most|least) (\w+)\)/gu)]
    .map(([, label, end, stat]) => ({ label, sign: end === 'most' ? 1 : -1, stat: stat.toLowerCase() }));
}

// The points on a card that are about this situation.
export const pointsFor = (card, sit) => prosCons(card?.rules).filter((p) => p.name.toLowerCase() === String(sit?.name || '').toLowerCase());

// One round: card a against card b in a situation.
// -> { a, b (scores), winner: 'a' | 'b' | null, why: { a: [text], b: [text] } }
export function judge(sit, a, b) {
  const score = { a: 0, b: 0 };
  const why = { a: [], b: [] };
  for (const [side, card] of [['a', a], ['b', b]]) {
    for (const p of pointsFor(card, sit)) {
      score[side] += p.mark === '+' ? 1 : -1;
      why[side].push(`${p.mark === '+' ? '+1' : '−1'} ${p.why}`);
    }
  }
  for (const w of wantsOf(sit)) {
    const d = w.sign * ((Number(a?.stats?.[w.stat]) || 0) - (Number(b?.stats?.[w.stat]) || 0));
    if (!d) continue;
    const side = d > 0 ? 'a' : 'b';
    score[side]++;
    why[side].push(`+1 ${w.label}`);
  }
  return { ...score, winner: score.a > score.b ? 'a' : score.b > score.a ? 'b' : null, why };
}

// A whole hero as one card: every point its powers have, and the total of each number.
export function combine(cards) {
  const stats = {};
  for (const c of cards) for (const [k, v] of Object.entries(c?.stats || {})) stats[k] = (stats[k] || 0) + (Number(v) || 0);
  return { rules: cards.map((c) => c?.rules || '').join('\n'), stats };
}

// Rounds won by each side, and who wins the battle (null = level).
export function tally(rounds) {
  const a = rounds.filter((r) => r.winner === 'a').length;
  const b = rounds.filter((r) => r.winner === 'b').length;
  return { a, b, winner: a > b ? 'a' : b > a ? 'b' : null };
}

export function orders(list) {
  if (list.length < 2) return [list];
  return list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest]));
}

// How good each order of `mine` is against every order of `theirs` (-1 to 1).
export function rateOrders(sits, mine, theirs) {
  const replies = orders(theirs);
  return orders(mine).map((order) => ({
    order,
    value: replies.reduce((n, r) => {
      const { winner } = tally(sits.map((s, i) => judge(s, order[i], r[i])));
      return n + (winner === 'a' ? 1 : winner === 'b' ? -1 : 0);
    }, 0) / replies.length,
  }));
}

// Who fights whom in each battle (seat numbers). Everyone meets everyone once;
// two players meet three times. One player always meets the Understudy (null).
export function schedule(n) {
  return {
    1: [[[0, null]], [[0, null]], [[0, null]]],
    2: [[[0, 1]], [[0, 1]], [[0, 1]]],
    3: [[[0, 1]], [[1, 2]], [[2, 0]]],
    4: [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]],
  }[n] || [];
}
